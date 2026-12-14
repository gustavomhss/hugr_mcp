import test from "node:test";
import assert from "node:assert/strict";
import { collectors } from "./index.mjs";
import { cases, costOptions } from "./fixtures.mjs";
import { createIO } from "./transport.mjs";
import { fixtureFetch, demoInputs } from "./demo.mjs";
import { buildDeliveryRegistry, prepareSelection } from "./host.mjs";
import { runFocusRecipe, prepareFocusRecipe } from "./composition.mjs";
import { withStdio } from "./stdio-harness.mjs";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

for(const c of cases)test("actual HTTP/GraphQL transport: "+c.provider+" "+c.name,async()=>{
 const {fetchImpl,seen}=fixtureFetch(c);
 const io=createIO(c.provider,{token:"synthetic-only",...(c.provider==="kubernetes"?{kubernetesOrigin:"https://fixture.invalid"}:{})},{fetchImpl,now:200});
 const entry=collectors["02-delivery/"+c.provider];
 if(c.error)await assert.rejects(()=>entry.collect(c.options,io),{message:c.error});
 else assert.equal((await entry.collect(c.options,io)).decision,c.expected);
 assert.ok(seen.length>0&&seen.length<=32);
});
test("demo collects all 16 actual adapters and exposes only their tools over stdio", {timeout:15000},async()=>{
 const demo=demoInputs(),registry=await buildDeliveryRegistry(demo.selection,demo);
 assert.equal(registry.size,16);
 await withStdio(new URL("./cli.mjs",import.meta.url),["--demo"],async client=>{
  const {tools}=await client.call("tools/list",{});
  assert.deepEqual(tools.map(t=>t.name).sort(),[...registry.keys()].sort());
  for(const d of tools){
   assert.match(d.description,/SYNTHETIC DATA/);
   const response=await client.call("tools/call",{name:d.name,arguments:{}});
   assert.equal(response.structuredContent.protocol,"hugr/observation/1");
   assert.ok(Buffer.byteLength(JSON.stringify(response.structuredContent))<=20000);
   assert.equal((await client.call("tools/call",{name:d.name,arguments:{scope:"override"}})).isError,true);
  }
  assert.equal((await client.call("tools/call",{name:"unregistered",arguments:{}})).isError,true);
 });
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

test("CLI schemas, preflight, local serve and compose run without provider access",{timeout:15000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),"delivery-cli-"));
 const path=join(dir,"selection.json"),cli=fileURLToPath(new URL("./cli.mjs",import.meta.url));
 const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^HUGR_DELIVERY_.*_TOKEN$/.test(k)));
 const run=async args=>JSON.parse((await promisify(execFile)(process.execPath,[...process.execArgv,cli,...args],{env,timeout:10000,maxBuffer:1024*1024})).stdout);
 try{
  await writeFile(path,JSON.stringify({version:1,sources:[{id:"02-delivery/aws_focus",options:costOptions("aws",0,"10")}]}));
  const schemas=await run(["--schemas"]);assert.equal(schemas.length,16);
  const p=await run(["--preflight",path]);assert.deepEqual(p,{providerAccess:"not_checked",sources:[{id:"02-delivery/aws_focus",tokenVariable:null}]});
  await withStdio(new URL("./cli.mjs",import.meta.url),["--serve",path],async c=>{
   assert.deepEqual((await c.call("tools/list",{})).tools.map(t=>t.name),["delivery_aws_focus"]);
   assert.equal((await c.call("tools/call",{name:"delivery_aws_focus",arguments:{}})).structuredContent.findings.answer.observation.value,10000000);
  });
  const result=await run(["--compose",fileURLToPath(new URL("./focus-recipe.demo.json",import.meta.url))]);
  assert.equal(result.result.delta,1000000);assert.equal(result.result.semantic.currency,"USD");
 }finally{await rm(dir,{recursive:true,force:true})}
});
