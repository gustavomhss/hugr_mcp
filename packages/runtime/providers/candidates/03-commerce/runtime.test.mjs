import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {Client} from "@modelcontextprotocol/sdk/client/index.js";
import {InMemoryTransport} from "@modelcontextprotocol/sdk/inMemory.js";
import {collectTask,bindTask} from "../../tasks/bind.mjs";
import {createLocalServer} from "../../../src/server.ts";
import {billingObservation} from "../../investigation-billing.mjs";
import {collectors} from "./index.mjs";
import {prepareCommerceIO} from "./reads.mjs";
import {portable,analyze} from "./core.mjs";
import {analyticsFixture,relationshipFixture,paymentFixture,gaFixture,portableFixture,local,start,split,end,asOf} from "./fixtures.mjs";
const key=p=>"03-commerce/"+p;
function fixture(p){
 if(["posthog","mixpanel","amplitude"].includes(p))return analyticsFixture(p);
 if(p==="google_analytics")return gaFixture();
 if(["hubspot","salesforce","intercom","zendesk"].includes(p))return relationshipFixture(p);
 if(p==="stripe"||p.endsWith("_fully_paid"))return portableFixture(p.replace("_fully_paid",""));
 return paymentFixture(p);
}
test("all 15 candidate configs/answers through actual binder; no registration in stable catalog",async()=>{
 assert.equal(Object.keys(collectors).length,15);
 for(const [id,entry] of Object.entries(collectors)){
  const p=id.split("/")[1],provider=p.replace("_fully_paid","");
  const {o,rows}=fixture(p);
  const options=entry.config.parse(Object.fromEntries(Object.entries(o).filter(([k])=>Object.hasOwn(entry.config.shape,k))));
  const io=local(provider,options,rows);
  const data=await collectTask({id,entry,kind:"local",options,connection:{}},io);
  assert.equal(entry.answer.safeParse(data.answer).success,true,id);
  const tool=bindTask(id,entry,data);
  assert.equal(typeof tool.descriptor.name,"string");
  assert.throws(()=>entry.config.parse({...options,token:"must-not-bind"}));
 }
});
test("actual MCP server via SDK in-memory transport exposes only explicit candidate",async()=>{
 const id=key("posthog"),entry=collectors[id],{o,rows}=fixture("posthog");
 const data=await collectTask({id,entry,kind:"local",options:o,connection:{}},local("posthog",o,rows));
 const tool=bindTask(id,entry,data);
 const server=createLocalServer(new Map([[tool.descriptor.name,tool]]));
 const client=new Client({name:"commerce-test",version:"1"});
 const [ct,st]=InMemoryTransport.createLinkedPair();
 try{
  await server.connect(st);await client.connect(ct);
  const list=await client.listTools();
  assert.deepEqual(list.tools.map(x=>x.name),[tool.descriptor.name]);
  const result=await client.callTool({name:tool.descriptor.name,arguments:{}});
  assert.notEqual(result.isError,true);
  assert.ok(JSON.stringify(result).includes("check_instrumentation"));
  const rejected=await client.callTool({name:tool.descriptor.name,arguments:{scope:"other"}});
  assert.equal(rejected.isError,true);
 }finally{await client.close();await server.close();}
});
test("bounded host HTTP status/body failures and abort; never contacts provider",async()=>{
 const mk=(fetchImpl,signal)=>prepareCommerceIO("posthog",{host:"us.posthog.com",token:"synthetic-fixture",scope:"synthetic-shop",now:asOf,fetchImpl,signal});
 for(const [status,error] of [[401,/access_denied/],[403,/access_denied/],[429,/rate_limited/],[500,/upstream_failed/]]){
  await assert.rejects(mk(async()=>new Response("private fixture",{status})).get("/api/projects/123/query/",{}),error);
 }
 await assert.rejects(mk(async()=>new Response("{")).get("/api/projects/123/query/",{}),/invalid_response/);
 await assert.rejects(mk(async()=>new Response("x",{headers:{"content-length":"2097153"}})).get("/api/projects/123/query/",{}),/response_too_large/);
 const controller=new AbortController();controller.abort();let contacted=false;
 await assert.rejects(mk(async()=>{contacted=true;throw Error("unexpected");},controller.signal).get("/api/projects/123/query/",{}),/timeout/);
 assert.equal(contacted,false);
 assert.throws(()=>prepareCommerceIO("posthog",{host:"wrong.example",token:"fixture",scope:"synthetic-shop",now:asOf}),/invalid_config/);
});
test("existing billing observation retains partial capture; narrower contract refuses it",async()=>{
 const {o,rows}=portableFixture("stripe");
 rows[0].amount_captured=600;
 const entry={name:"stripe",id:"stripe/charges",options:{currency:"brl",live:false,accountWide:true},baseline:start,start:split,end};
 const fetchImpl=async()=>new Response(JSON.stringify({object:"list",url:"/v1/charges",has_more:false,data:rows.slice().reverse().map(r=>({...r,customer:null}))}));
 const result=await billingObservation(entry,{env:{STRIPE_SECRET_KEY:"fixture-only"},fetchImpl,clock:()=>asOf*1000},new AbortController().signal);
 assert.equal(result.metrics.beforeMinor,600);
 assert.equal(result.metrics.afterMinor,2300);
 assert.equal(portable("stripe",o,rows,"complete").value,null);
});
test("portable recipes are declarative metadata, match fixture and refuse incompatible basis",async()=>{
 const recipes=JSON.parse(await readFile(new URL("./recipes.json",import.meta.url),"utf8"));
 const {examples}=JSON.parse(await readFile(new URL("./bindings.synthetic.json",import.meta.url),"utf8"));
 assert.equal(recipes.length,2);assert.equal(examples.length,5);
 for(const provider of ["stripe","abacatepay"]){
  const {o,rows}=portableFixture(provider);
  assert.equal(portable(provider,o,rows,"complete").value,examples[0].observations.left.value);
 }
 assert.notEqual(examples[2].catalog[0].timeBasis,examples[2].catalog[1].timeBasis);
 assert.equal(examples[3].observations.right.value,null);
});
