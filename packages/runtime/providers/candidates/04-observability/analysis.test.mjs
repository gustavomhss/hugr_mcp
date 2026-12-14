import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {series,checkWindow,counterDelta,histogram,compareWitness,reconcileAI,costChange,priceEstimate} from "./analysis.mjs";
const o={scope:"checkout",start:0,end:180,step:60,threshold:0.3};
const seriesOf=(rows,opts={})=>series(o,rows,{unit:"s",aggregation:"fresh_gauge",...opts});
test("sustained gauge; zero is not absent",()=>{
  assert.equal(seriesOf([[0,0.4],[60,0.5],[120,0.6]]).decision,"observed_sustained");
  assert.equal(seriesOf([[0,0],[60,0],[120,0]]).coverage,"complete");
  assert.equal(seriesOf([[0,0],[60,0],[120,0]]).decision,"not_sustained");
});
test("absent, partial and sampled evidence",()=>{
  assert.equal(seriesOf([]).decision,"no_data");
  assert.equal(seriesOf([[0,0.4],[120,0.5]]).decision,"inconclusive");
  assert.equal(seriesOf([[0,0],[60,0],[120,0]],{sampled:true}).coverage,"partial");
  assert.equal(seriesOf([[0,0],[60,null],[120,0]]).bins[1].value,null);
});
test("scope, duplicates, invalid window and invalid values",()=>{
  assert.throws(()=>seriesOf([[180,0.4]]),/scope_mismatch/);
  assert.throws(()=>seriesOf([[0,0.4],[0,0.5]]),/duplicate_point/);
  assert.throws(()=>seriesOf([[0,-1]]),/invalid_response/);
  assert.throws(()=>checkWindow(o,179),/invalid_config/);
  assert.throws(()=>checkWindow({...o,end:181},500),/invalid_config/);
});
test("counter reset and missing scrape are not work",()=>{
  assert.deepEqual(counterDelta([[0,10],[60,15],[120,2],[240,20],[300,23]],60),{observed:8,resets:1,gaps:1,coverage:"partial"});
  assert.equal(counterDelta([[0,10]],60).coverage,"absent");
});
test("histogram exposes interval, including open upper bound",()=>{
  assert.deepEqual(histogram([0.1,0.2],[1,2,97]),{count:100,lower:0.2,upper:null});
  assert.deepEqual(histogram([0.1,0.2],[0,0,0]),{count:0,lower:null,upper:null});
  assert.throws(()=>histogram([0.2,0.1],[1,2,3]),/invalid_response/);
});
test("declared recipes: portability, unit, time and coverage witnesses",()=>{
  const data=JSON.parse(readFileSync(new URL("./recipes.json",import.meta.url),"utf8"));
  for(const e of data.examples){
    const recipe=data.recipes.find(r=>r.id===e.recipeId);
    const get=k=>e.catalog.find(c=>c.id===e.bindings[k]);
    assert.deepEqual(compareWitness(get("before"),get("after"),e.observations.before,e.observations.after,recipe.steps[0].op),e.expected);
  }
});
const period={scope:"checkout",start:0,end:180,work:10,workComplete:true,costComplete:true,ledgerId:"invoice"};
const row=(layer,kind,id,value,billed=false,extra={})=>({scope:"checkout",start:0,end:180,layer,kind,id,unit:kind==="cost"?"USD":"token",value,billed,...extra});
const invoice=row("provider","cost","invoice",20,true);
const gateway=row("gateway","usage","req-1",100);
const trace=row("trace","usage","req-1",100);
test("invoice authority: gateway, trace and estimate are not additive",()=>{
  const r=reconcileAI(period,[invoice,gateway,gateway,trace,row("gateway","cost","gw",20),row("trace","cost","trace",19),row("estimate","cost","price",18)]);
  assert.equal(r.billedUSD,20);assert.equal(r.costPerWork,2);
  assert.equal(r.duplicates,1);assert.equal(r.matched,1);assert.equal(r.tokenMismatch,0);
});
test("conflicting copies, multiple invoices and incomplete ledgers",()=>{
  assert.equal(reconcileAI(period,[invoice,{...invoice,value:21}]).decision,"conflict");
  assert.equal(reconcileAI(period,[invoice,row("provider","cost","overlap",10,true,{end:60})]).billedUSD,null);
  assert.equal(reconcileAI({...period,costComplete:false},[invoice]).billedUSD,null);
  assert.equal(reconcileAI({...period,work:0},[invoice]).costPerWork,null);
  assert.equal(reconcileAI(period,[row("provider","cost","report",20)]).billedUSD,null);
  assert.throws(()=>reconcileAI(period,[row("trace","cost","fake",20,true)]),/invalid_response/);
});
test("joins require matching alias and window, mismatches retained",()=>{
  let r=reconcileAI(period,[gateway,{...trace,value:90}]);
  assert.equal(r.tokenMismatch,1);
  r=reconcileAI(period,[gateway,{...trace,end:60}]);
  assert.equal(r.windowMismatch,1);assert.equal(r.unmatchedGateway,1);assert.equal(r.unmatchedTrace,1);
  assert.throws(()=>reconcileAI(period,[{...gateway,scope:"other"}]),/scope_mismatch/);
});
test("cost per work distinguishes volume from higher unit cost",()=>{
  const before=reconcileAI(period,[invoice]);
  const after=reconcileAI({...period,start:180,end:360,work:20},[{...invoice,start:180,end:360,value:60}]);
  assert.deepEqual(costChange(before,after),{decision:"unit_cost_increased",delta:1,volumeOnly:20});
  assert.equal(costChange(before,{...after,costPerWork:null}).decision,"inconclusive");
  assert.equal(costChange(before,{...after,window:[181,361]}).decision,"refused");
});
test("versioned price estimate, separate cache categories",()=>{
  const usage={model:"synthetic-model",start:0,end:60,uncached:1000000,cacheRead:1000000,cacheWrite:1000000,output:1000000};
  const price={model:usage.model,validFrom:0,validUntil:60,currency:"USD",uncached:2,cacheRead:0.5,cacheWrite:3,output:4,version:"fixture-v1"};
  assert.deepEqual(priceEstimate(usage,price),{kind:"estimate",currency:"USD",value:9.5,model:usage.model,priceVersion:"fixture-v1"});
  assert.throws(()=>priceEstimate({...usage,cacheRead:null},price),/incomplete_pricing/);
  assert.throws(()=>priceEstimate(usage,{...price,validUntil:59}),/incompatible_contract/);
});
