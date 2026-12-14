import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {gzipSync,deflateRawSync,crc32} from "node:zlib";
import {amplitudeArchive,intercomMetadata} from "./exports.mjs";
import {runCommerceRecipe} from "./composition.mjs";
import {evaluate} from "../01-data/composer.mjs";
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

function zipFixture(entries){
 const locals=[],central=[];let off=0;
 for(const [name,raw] of entries){
   const n=Buffer.from(name),gz=gzipSync(Buffer.from(raw)),data=deflateRawSync(gz),crc=crc32(gz);
   const l=Buffer.alloc(30),c=Buffer.alloc(46);
   l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt16LE(8,8);
   l.writeUInt32LE(crc,14);l.writeUInt32LE(data.length,18);l.writeUInt32LE(gz.length,22);l.writeUInt16LE(n.length,26);
   c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(8,10);
   c.writeUInt32LE(crc,16);c.writeUInt32LE(data.length,20);c.writeUInt32LE(gz.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(off,42);
   locals.push(l,n,data);central.push(c,n);off+=l.length+n.length+data.length;
 }
 const cd=Buffer.concat(central),e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50);
 e.writeUInt16LE(entries.length,8);e.writeUInt16LE(entries.length,10);e.writeUInt32LE(cd.length,12);e.writeUInt32LE(off,16);
 return Buffer.concat([...locals,cd,e]);
}
test("Amplitude bounded ZIP/gzip, upload window, fixed host, API auth and actual binder",async()=>{
 const entry=collectors[key("amplitude")],{o,rows}=analyticsFixture("amplitude");
 const a=Math.floor(o.start/3600)*3600,z=Math.ceil(o.asOf/3600)*3600,now=z+7200;
 const opts={...o,source:"api",project:"123",amplitudeProjectWideAttested:true,amplitudeLateArrivalAttested:true,amplitudeUploadWindow:{start:a,end:z}};
 const raw=rows.map(x=>JSON.stringify({...x,app:123,server_upload_time:new Date((a+1)*1000).toISOString(),user_id:"never-return"}));
 const archive=zipFixture([["events/a.json.gz",raw.slice(0,2).join("\n")+"\n"],["events/b.json.gz",raw.slice(2).join("\n")+"\n"]]);
 let calls=0;
 const io=prepareCommerceIO("amplitude",{host:"analytics.eu.amplitude.com",token:"fixture",scope:o.scope,now,fetchImpl:async(url,req)=>{
   calls++;assert.equal(url.hostname,"analytics.eu.amplitude.com");assert.equal(url.pathname,"/api/2/export");
   const hour=t=>new Date(t*1000).toISOString().slice(0,13).replaceAll("-","");
   assert.equal(url.searchParams.get("start"),hour(a));assert.equal(url.searchParams.get("end"),hour(z-3600));
   assert.equal(req.headers.authorization,"Basic fixture");assert.equal(req.method,"GET");
   return new Response(archive);
 }});
 const data=await collectTask({id:key("amplitude"),entry,kind:"hybrid",options:opts,connection:{}},io);
 assert.equal(calls,1);assert.equal(data.answer.coverage,"complete");assert.equal(data.answer.decision,"check_instrumentation");
 assert(!JSON.stringify(data).includes("never-return"));assert(bindTask(key("amplitude"),entry,data).descriptor);
 await assert.rejects(entry.collect({...opts,amplitudeProjectWideAttested:false},io),/invalid_config/);
 await assert.rejects(entry.collect({...opts,amplitudeUploadWindow:{start:a,end:z+3600}},io),/invalid_config/);
 assert.equal(calls,1);
 const partial=await entry.collect({...opts,amplitudeLateArrivalAttested:false},io);
 assert.equal(partial.coverage,"partial");assert.equal(partial.paidDelta,null);
});
test("Amplitude archives refuse truncation, traversal, duplicate entries, CRC mismatch and expansion",()=>{
 const good=zipFixture([["a.json.gz","{}\n"]]);
 assert.equal(amplitudeArchive(good),"{}");
 for(const bad of [good.subarray(0,-1),zipFixture([["../a.json.gz","{}"]]),
   zipFixture([["a.json.gz","{}"],["a.json.gz","{}"]]),zipFixture([["a.json.gz","x".repeat(2*1024*1024+1)]])]){
   assert.throws(()=>amplitudeArchive(bad),/invalid_response|response_too_large/);
 }
 const bad=Buffer.from(good);bad[30+"a.json.gz".length+3]^=0xff;
 assert.throws(()=>amplitudeArchive(bad),/invalid_response/);
});
test("Amplitude 404 and wrong project cannot establish zero or completeness",async()=>{
 const entry=collectors[key("amplitude")],{o,rows}=analyticsFixture("amplitude");
 const a=Math.floor(o.start/3600)*3600,z=Math.ceil(o.asOf/3600)*3600,now=z+7200;
 const opts={...o,source:"api",project:"123",amplitudeProjectWideAttested:true,amplitudeLateArrivalAttested:true,amplitudeUploadWindow:{start:a,end:z}};
 const io={provider:"amplitude",scope:o.scope,now,getBinary:async()=>{throw Error("not_found");}};
 const report=await entry.collect(opts,io);assert.equal(report.coverage,"partial");assert.equal(report.paidDelta,null);
 io.getBinary=async()=>zipFixture([["a.json.gz",JSON.stringify({...rows[0],app:999,server_upload_time:new Date((a+1)*1000).toISOString()})]]);
 await assert.rejects(entry.collect(opts,io),/scope_mismatch/);
});
test("Intercom completed reporting export uses only two metadata columns and fixed download path",async()=>{
 const entry=collectors[key("intercom")],{o,rows}=relationshipFixture("intercom");
 const now=o.asOf+20,opts={...o,source:"api",intercomExport:{job:"selected-job",snapshotAt:o.asOf,metadataOnlyAttested:true}};
 let calls=[];
 const io=prepareCommerceIO("intercom",{host:"api.eu.intercom.io",token:"fixture",scope:o.scope,now,fetchImpl:async(url,req)=>{
   calls.push(url.pathname);assert.equal(req.method,"GET");assert.equal(req.headers["Intercom-Version"],"2.18");
   if(url.pathname==="/export/reporting_data/selected-job")return Response.json({job_identifier:"selected-job",status:"complete",download_expires_at:now+100,download_url:"https://untrusted.example/ignored"});
   assert.equal(url.pathname,"/download/reporting_data/selected-job");assert.equal(req.headers.accept,"application/octet-stream");
   return new Response("Conversation ID,Conversation State\n"+rows.map(r=>r.id+","+r.state).join("\n"));
 }});
 const data=await collectTask({id:key("intercom"),entry,kind:"hybrid",options:opts,connection:{}},io);
 assert.equal(data.answer.coverage,"complete");assert.equal(data.answer.paidOpen,1);assert.equal(calls.length,2);
 assert(bindTask(key("intercom"),entry,data).descriptor);
 await assert.rejects(entry.collect({...opts,intercomExport:{...opts.intercomExport,metadataOnlyAttested:false}},io),/invalid_config/);
 assert.equal(calls.length,2);
 assert.throws(()=>intercomMetadata("Conversation ID,Conversation State,Body\n1,open,private"),/invalid_response/);
});
test("Intercom pending, expired, wrong job and incomplete metadata never become zero",async()=>{
 const entry=collectors[key("intercom")],{o}=relationshipFixture("intercom");
 const opts={...o,source:"api",intercomExport:{job:"selected-job",snapshotAt:o.asOf,metadataOnlyAttested:true}};
 const io={provider:"intercom",scope:o.scope,now:o.asOf+20,get:async()=>({job_identifier:"selected-job",status:"pending"})};
 assert.equal((await entry.collect(opts,io)).coverage,"partial");
 io.get=async()=>({job_identifier:"another-job",status:"complete",download_expires_at:io.now+1});
 await assert.rejects(entry.collect(opts,io),/scope_mismatch/);
 io.get=async()=>({job_identifier:"selected-job",status:"complete",download_expires_at:io.now});
 await assert.rejects(entry.collect(opts,io),/incomplete_evidence/);
 io.get=async()=>({job_identifier:"selected-job",status:"complete",download_expires_at:io.now+100});
 io.getText=async()=>"Conversation ID,Conversation State\n1,open\n";
 assert.equal((await entry.collect(opts,io)).coverage,"partial");
});
test("Zendesk selected metrics and partitioned counts obtain metadata, never ticket body",async()=>{
 const entry=collectors[key("zendesk")],{o,rows}=relationshipFixture("zendesk");
 const opts={...o,source:"api",zendeskIndexAttested:true};
 const io=prepareCommerceIO("zendesk",{host:"synthetic.zendesk.com",token:"fixture",scope:o.scope,now:o.asOf,fetchImpl:async(url,req)=>{
   assert.equal(req.method,"GET");
   if(url.pathname.endsWith("/metrics")){
     const id=url.pathname.split("/").at(-2);
     return Response.json({ticket_metric:{ticket_id:Number(id),status_updated_at:new Date((o.asOf-600)*1000).toISOString()}});
   }
   assert.equal(url.pathname,"/api/v2/search/count");
   const q=url.searchParams.get("query"),m=/^type:ticket (\d+)( status(?:<|>=)solved)?$/.exec(q);assert(m);
   const row=rows.find(r=>String(r.id)===m[1]);assert(row);
   const open=row.status==="pending";
   return Response.json({count:m[2]===undefined?1:m[2]===" status<solved"?Number(open):Number(!open)});
 }});
 const data=await collectTask({id:key("zendesk"),entry,kind:"hybrid",options:opts,connection:{}},io);
 assert.equal(data.answer.coverage,"complete");assert.equal(data.answer.paidOpen,1);assert(bindTask(key("zendesk"),entry,data).descriptor);
 assert.equal((await entry.collect({...opts,zendeskIndexAttested:false},io)).coverage,"partial");
});
test("Zendesk stale index, missing count, conflicting counts and wrong metrics ID fail closed",async()=>{
 const entry=collectors[key("zendesk")],{o}=relationshipFixture("zendesk");
 const opts={...o,source:"api",zendeskIndexAttested:true};
 const io={provider:"zendesk",scope:o.scope,now:o.asOf,get:async(path,q)=>{
   if(path.endsWith("/metrics"))return {ticket_metric:{ticket_id:Number(path.split("/").at(-2)),status_updated_at:new Date((o.asOf-100)*1000).toISOString()}};
   return {count:q.query.endsWith("status<solved")?0:1};
 }};
 assert.equal((await entry.collect(opts,io)).coverage,"partial");
 io.get=async(path,q)=>path.endsWith("/metrics")?{ticket_metric:{ticket_id:Number(path.split("/").at(-2)),status_updated_at:new Date((o.asOf-600)*1000).toISOString()}}:{count:1};
 assert.equal((await entry.collect(opts,io)).coverage,"partial");
 io.get=async(path,q)=>path.endsWith("/metrics")?{ticket_metric:{ticket_id:999,status_updated_at:new Date((o.asOf-600)*1000).toISOString()}}:{count:0};
 await assert.rejects(entry.collect(opts,io),/scope_mismatch/);
});

const recipesFile=()=>readFile(new URL("./recipes.json",import.meta.url),"utf8").then(JSON.parse);
const syntheticBudget={requests:64,bytes:4194304,millis:120000,chargeMinor:0};
function commerceSources(){
 return ["stripe","abacatepay"].map(provider=>{
   const {o,rows}=portableFixture(provider);
   return {id:key(provider+"_fully_paid"),options:o,io:local(provider,o,rows)};
 });
}
test("all persisted recipe examples execute in actual shared composer, including explicit semantic refusal",async()=>{
 const recipes=await recipesFile();
 const {examples,budget}=JSON.parse(await readFile(new URL("./bindings.synthetic.json",import.meta.url),"utf8"));
 for(const e of examples){
   const recipe=recipes.find(r=>r.id===e.recipe);assert(recipe);
   if(e.expected.error){
     assert.throws(()=>evaluate(recipe,e.bindings,e.catalog,budget,e.observations),{code:e.expected.error});
   }else{
     const {result}=evaluate(recipe,e.bindings,e.catalog,budget,e.observations);
     assert.equal(result.status,e.expected.status);assert.equal(result.delta,e.expected.delta);
   }
 }
});
test("actual shared composer runs collected Stripe and AbacatePay bindings both ways, plus consecutive windows",async()=>{
 const [reconcile,compare]=await recipesFile(),sources=commerceSources();
 const [s,a]=sources.map(x=>x.id);
 for(const [left,right] of [[s,a],[a,s],[s,s],[a,a]]){
   const selected=sources.filter(v=>[left,right].includes(v.id));
   const {result}=await runCommerceRecipe({recipe:reconcile,bindings:{left,right},sources:selected,
     parts:{left:"whole",right:"whole"},budget:syntheticBudget});
   assert.equal(result.status,"equal");assert.equal(result.delta,0);
   assert.deepEqual(result.origins.map(x=>x.id),[left,right]);
   assert(result.origins.every(x=>x.evidence.length===1&&/^[a-f0-9]{64}$/.test(x.evidence[0])));
   assert.match(result.semantic.population,/^[a-f0-9]{64}$/);
 }
 for(const [before,after] of [[s,a],[a,s]]){
   const {result}=await runCommerceRecipe({recipe:compare,bindings:{before,after},sources,
     parts:{before:"before",after:"after"},budget:syntheticBudget});
   assert.equal(result.status,"different");assert.equal(result.delta,1100);
 }
});
test("composition refuses different order universe, as-of or budget before provider collection",async()=>{
 const [recipe]=await recipesFile();
 const sources=commerceSources();
 const args={recipe,bindings:{left:sources[0].id,right:sources[1].id},sources,parts:{left:"whole",right:"whole"},budget:syntheticBudget};
 sources[1].options.units[0].expectedMinor+=1;
 let reads=0;
 for(const s of sources)Object.defineProperty(s.io,"snapshot",{get(){reads++;throw Error("unexpected collection");}});
 await assert.rejects(runCommerceRecipe(args),{code:"semantic_mismatch"});assert.equal(reads,0);
 sources[1].options.units[0].expectedMinor-=1;
 sources[1].options.asOf-=1;
 await assert.rejects(runCommerceRecipe(args),{code:"semantic_mismatch"});assert.equal(reads,0);
 sources[1].options.asOf+=1;
 await assert.rejects(runCommerceRecipe({...args,budget:{...syntheticBudget,requests:1}}),{code:"budget_exceeded"});assert.equal(reads,0);
});
test("actual composer remains inconclusive for partial Stripe capture and pending AbacatePay",async()=>{
 const [recipe]=await recipesFile(),sources=commerceSources();
 const args={recipe,bindings:{left:sources[0].id,right:sources[1].id},sources,parts:{left:"whole",right:"whole"},budget:syntheticBudget};
 sources[0].io.snapshot.rows[0].amount_captured=600;
 let {result}=await runCommerceRecipe(args);
 assert.equal(result.status,"inconclusive");assert.equal(result.delta,null);
 assert.equal(result.origins[0].value,null);
 sources[0].io.snapshot.rows[0].amount_captured=1200;
 sources[1].io.snapshot.rows[0].status="PENDING";sources[1].io.snapshot.rows[0].paidAmount=null;
 ({result}=await runCommerceRecipe(args));
 assert.equal(result.status,"inconclusive");assert.equal(result.origins[1].value,null);
});
