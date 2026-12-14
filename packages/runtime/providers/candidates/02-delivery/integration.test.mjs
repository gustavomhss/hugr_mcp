import test from "node:test";
import assert from "node:assert/strict";
import { collectors } from "./index.mjs";
import { cases, costOptions } from "./fixtures.mjs";
import { createIO } from "./transport.mjs";
import { fixtureFetch, demoInputs } from "./demo.mjs";
import { buildDeliveryRegistry, prepareSelection } from "./host.mjs";
import { runFocusRecipe, prepareFocusRecipe } from "./composition.mjs";
import { createLocalServer } from "../../../src/server.ts";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

for(const c of cases)test("actual HTTP/GraphQL transport: "+c.provider+" "+c.name,async()=>{
 const {fetchImpl,seen}=fixtureFetch(c);
 const io=createIO(c.provider,{token:"synthetic-only",...(c.provider==="kubernetes"?{kubernetesOrigin:"https://fixture.invalid"}:{})},{fetchImpl,now:200});
 const entry=collectors["02-delivery/"+c.provider];
 if(c.error)await assert.rejects(()=>entry.collect(c.options,io),{message:c.error});
 else assert.equal((await entry.collect(c.options,io)).decision,c.expected);
 assert.ok(seen.length>0&&seen.length<=32);
});
test("demo collects all 16 actual adapters and exposes only their tools",async()=>{
 const demo=demoInputs(),registry=await buildDeliveryRegistry(demo.selection,demo);
 assert.equal(registry.size,16);
 const server=createLocalServer(registry);
 const [ct,st]=InMemoryTransport.createLinkedPair();
 const client=new Client({name:"delivery-integration-test",version:"1.0.0"});
 try{
  await server.connect(st);await client.connect(ct);
  const {tools}=await client.listTools();
  assert.deepEqual(tools.map(t=>t.name).sort(),[...registry.keys()].sort());
  for(const d of tools){
   assert.match(d.description,/SYNTHETIC DATA/);
   const response=await client.callTool({name:d.name,arguments:{}});
   assert.equal(response.structuredContent.protocol,"hugr/observation/1");
   assert.ok(Buffer.byteLength(JSON.stringify(response.structuredContent))<=20000);
   assert.equal((await client.callTool({name:d.name,arguments:{scope:"override"}})).isError,true);
  }
  assert.equal((await client.callTool({name:"unregistered",arguments:{}})).isError,true);
 }finally{await client.close();await server.close()}
});
test("invalid selection or missing credential never sends a request",async()=>{
 const demo=demoInputs();let calls=0;
 const fetchImpl=()=>{calls++;throw Error("must_not_call")};
 assert.throws(()=>prepareSelection({...demo.selection,sources:[demo.selection.sources[0],demo.selection.sources[0]]}),{message:"duplicate_source"});
 assert.throws(()=>prepareSelection({...demo.selection,sources:[{...demo.selection.sources[0],kubernetesOrigin:"https://example.invalid"}]}),{message:"invalid_connection"});
 await assert.rejects(()=>buildDeliveryRegistry(demo.selection,{env:{},fetchImpl}),{message:"not_configured"});
 assert.equal(calls,0);
});
const budget={requests:2,bytes:40000,millis:2000,chargeMinor:0};
const population="a".repeat(64);
const binding=(provider,start,value,extra={})=>({provider,population,options:costOptions(provider,start,value,extra)});
const recipe=(before,after)=>({version:1,recipe:"compare_delivery_billed_cost",bindings:{before,after},budget});
test("real composer: AWS->AWS and AWS->Azure with the same recipe",async()=>{
 for(const [provider,value,delta] of [["aws","12",2000000],["azure","11",1000000]]){
  const r=await runFocusRecipe(recipe(binding("aws",0,"10"),binding(provider,60,value)),{now:200});
  assert.equal(r.result.status,"different");assert.equal(r.result.delta,delta);
  assert.equal(r.result.semantic.population,population);
  assert.equal(r.result.origins.length,2);
  for(const o of r.result.origins)assert.match(o.evidence[0],/^[a-f0-9]{64}$/);
 }
});
test("real composer: reconcile same selected population, same window",async()=>{
 const r=await runFocusRecipe({version:1,recipe:"reconcile_delivery_billed_cost",bindings:{left:binding("aws",0,"10"),right:binding("aws",0,"10")},budget},{now:200});
 assert.equal(r.result.status,"equal");assert.equal(r.result.delta,0);
});
test("real composer refuses differing population and currency before collection",()=>{
 assert.throws(()=>prepareFocusRecipe(recipe(binding("aws",0,"10"),{...binding("azure",60,"11"),population:"b".repeat(64)})),{message:"semantic_mismatch"});
 assert.throws(()=>prepareFocusRecipe(recipe(binding("aws",0,"10"),binding("azure",60,"11",{currency:"EUR"}))),{message:"semantic_mismatch"});
});
test("real composer refuses nonadjacent windows and insufficient budget",()=>{
 assert.throws(()=>prepareFocusRecipe(recipe(binding("aws",0,"10"),binding("azure",61,"11"))),{message:"window_mismatch"});
 assert.throws(()=>prepareFocusRecipe({...recipe(binding("aws",0,"10"),binding("azure",60,"11")),budget:{...budget,requests:1}}),{message:"budget_exceeded"});
});
test("incompatible cost basis rejected and incomplete evidence remains inconclusive",async()=>{
 assert.throws(()=>prepareFocusRecipe(recipe(binding("aws",0,"10"),binding("azure",60,"11",{basis:"EffectiveCost"}))));
 const r=await runFocusRecipe(recipe(binding("aws",0,"10"),binding("azure",60,"11",{coverage:"partial"})),{now:200});
 assert.equal(r.result.status,"inconclusive");assert.equal(r.result.delta,null);
});
