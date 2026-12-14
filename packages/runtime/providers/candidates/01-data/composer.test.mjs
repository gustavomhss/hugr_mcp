import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compile,evaluate,projectCatalog} from "./composer.mjs";
import {collectProvider,declaration} from "./adapters.mjs";
import {fixture,rows,semantic} from "./fixtures.mjs";
const recipes=JSON.parse(readFileSync(new URL("./recipes.json",import.meta.url),"utf8"));
const [compare,reconcile,billing,cloud]=recipes;
const cost={requests:1,bytes:1048576,millis:10000,chargeMinor:0};
const budget={requests:16,bytes:8388608,millis:80000,chargeMinor:10};
const desc=name=>({name,inputSchema:{type:"object",properties:{},additionalProperties:false},
  outputSchema:{type:"object"},annotations:{readOnlyHint:true}});
const catalogOf=(...d)=>projectCatalog([...d.map(x=>desc(x.name)),desc("metadata_free")],d);
const entry=(id,sem=semantic)=>({id,...sem,cost:{...cost}});
const evidence=["a".repeat(64)];
const observation=(window,value,coverage="complete",e=evidence)=>({window,value,coverage,evidence:e});
const b={before:"example/one",after:"example/two"};
const cat=[entry(b.before),entry(b.after)];
const obs={before:observation([0,60],100),after:observation([60,120],66)};
test("same recipe: PostgreSQL, CSV and mixed binding; origin retained",async()=>{
  const pg=fixture("postgresql"),csv=fixture("csv");
  const catalog=catalogOf(declaration("postgresql",pg.o,pg.io),declaration("csv",csv.o,csv.io));
  assert.equal(catalog.length,2);
  const ids=catalog.map(e=>e.id),windows={before:[0,60],after:[60,120]};
  for(const [i,j] of [[0,0],[1,1],[0,1]]){
    const bindings={before:ids[i],after:ids[j]};compile(compare,bindings,catalog,budget,windows);
    const before=await collectProvider(i?"csv":"postgresql",i?csv.o:pg.o,i?csv.io:pg.io);
    const after=await collectProvider(j?"csv":"postgresql",j?csv.o:pg.o,j?csv.io:pg.io);
    const result=evaluate(compare,bindings,catalog,budget,{before:before.observations.before,after:after.observations.after}).result;
    assert.equal(result.delta,-34);assert.equal(result.status,"different");
    assert.equal(result.origins[0].id,ids[i]);assert.equal(result.origins[1].id,ids[j]);
    assert.deepEqual(result.semantic,{...semantic,population:catalog[0].population});
  }
});
test("reconcile equivalent and conflicting PostgreSQL / CSV evidence",async()=>{
  const pg=fixture("postgresql"),csv=fixture("csv");
  const catalog=catalogOf(declaration("postgresql",pg.o,pg.io),declaration("csv",csv.o,csv.io));
  const bindings={left:catalog[0].id,right:catalog[1].id};
  compile(reconcile,bindings,catalog,budget,{left:[60,120],right:[60,120]});
  const a=await collectProvider("postgresql",pg.o,pg.io),c=await collectProvider("csv",csv.o,csv.io);
  const run=right=>evaluate(reconcile,bindings,catalog,budget,{left:a.observations.after,right}).result;
  assert.equal(run(c.observations.after).delta,0);
  const data=structuredClone(rows);data[3].numerator=57;
  const f=fixture("csv",data),conflict=await collectProvider("csv",f.o,f.io);
  assert.equal(run(conflict.observations.after).delta,-1);
  assert.notEqual(a.evidence,c.evidence);
});
test("synthetic billing/cloud alternative bindings and explicit mismatch",()=>{
  const sem={capability:"billing.gross_capture.v1",unit:"minor",grain:"charge",timeBasis:"created_at_utc",
    aggregation:"sum_captured_minor",scope:"shop-usd",currency:"USD"};
  const bill=[entry("billing/api_fixture",sem),entry("billing/export_fixture",sem)];
  for(const id of bill.map(e=>e.id)){
    const bindings={before:id,after:id};
    assert.equal(evaluate(billing,bindings,bill,budget,{before:observation([0,60],1000),
      after:observation([60,120],500)}).result.delta,-500);
  }
  const sem2={capability:"cloud.unblended_cost.v1",unit:"minor",grain:"account_day",timeBasis:"utc_billing_day",
    aggregation:"sum_unblended_minor",scope:"account-a",currency:"USD"};
  const sources=[entry("cloud/api_fixture",sem2),entry("cloud/statement_fixture",sem2)];
  const binding={left:sources[0].id,right:sources[1].id};
  assert.equal(evaluate(cloud,binding,sources,budget,{left:observation([0,86400],320),
    right:observation([0,86400],320)}).result.delta,0);
  assert.throws(()=>compile(cloud,{...binding,right:bill[0].id},[...sources,...bill],budget),{code:"capability_mismatch"});
});
test("metadata-free descriptors excluded; ambiguous names and IDs rejected",()=>{
  assert.deepEqual(projectCatalog([desc("unknown")],[]),[]);
  assert.throws(()=>projectCatalog([desc("same"),desc("same")],[]),{code:"ambiguous_id"});
  assert.throws(()=>compile(compare,b,[...cat,cat[0]],budget),{code:"ambiguous_id"});
  assert.throws(()=>projectCatalog([desc("a")],[{name:"b",...cat[0]}]),{code:"unbound_descriptor"});
});
for(const [key,value] of [["unit","minor"],["grain","job"],["timeBasis","created_at_utc"],
  ["aggregation","distinct"],["scope","other"],["currency","EUR"]]){
  test("reject semantic mismatch: "+key,()=>{
    const changed={...cat[1],[key]:value};
    if(key==="unit")changed.currency="USD";
    assert.throws(()=>compile(compare,b,[cat[0],changed],budget),{code:"semantic_mismatch"});
  });
}
test("version mismatch and missing binding are rejected, never auto selected",()=>{
  assert.throws(()=>compile(compare,b,[cat[0],{...cat[1],capability:"work.completed.v2"}],budget),{code:"capability_mismatch"});
  assert.throws(()=>compile(compare,{before:b.before,after:"missing"},cat,budget),{code:"capability_mismatch"});
  assert.throws(()=>compile({...compare,version:2},b,cat,budget),{code:"unsupported_recipe"});
});
test("no cycles, step-as-scalar, arbitrary operator or fields",()=>{
  assert.throws(()=>compile({...compare,steps:[{op:"compare",left:"delta",right:"after",as:"delta"}]},b,cat,budget),{code:"invalid_reference"});
  assert.throws(()=>compile({...compare,steps:[{op:"execute",left:"before",right:"after",as:"delta"}]},b,cat,budget),{code:"invalid_step"});
  assert.throws(()=>compile({...compare,url:"https://fixture.invalid"},b,cat,budget),{code:"invalid_contract"});
  assert.throws(()=>compile(compare,{...b,extra:"example/one"},cat,budget),{code:"invalid_contract"});
});
test("static budget and window validation before collection",()=>{
  assert.throws(()=>compile(compare,b,cat,{...budget,requests:1}),{code:"budget_exceeded"});
  assert.throws(()=>compile(compare,b,[cat[0],{...cat[1],cost:{...cost,bytes:Infinity}}],budget),{code:"unbounded_cost"});
  assert.throws(()=>compile(compare,b,cat,budget,{before:[0,60],after:[61,121]}),{code:"window_mismatch"});
  assert.throws(()=>evaluate(compare,b,cat,budget,{...obs,after:observation([60,121],66)}),{code:"window_mismatch"});
});
test("missing evidence, coverage or denominator cannot be coerced into zero",()=>{
  for(const after of [observation([60,120],null,"absent"),observation([60,120],66,"partial"),
    observation([60,120],66,"complete",[])]){
    const r=evaluate(compare,b,cat,budget,{...obs,after}).result;
    assert.equal(r.delta,null);assert.equal(r.status,"inconclusive");
  }
  const r=evaluate(compare,b,cat,budget,{before:observation([0,60],0),after:observation([60,120],0)}).result;
  assert.equal(r.delta,0);assert.equal(r.status,"equal");
  assert.throws(()=>evaluate(compare,b,cat,budget,{...obs,after:observation([60,120],-1)}),{code:"invalid_observation"});
});
test("same scope does not authorize different cohort populations",()=>{
  const pg=fixture("postgresql"),csv=fixture("csv");
  const first=declaration("postgresql",pg.o,pg.io);
  const reversed={...csv.o,cohorts:[...csv.o.cohorts].reverse()};
  const equal=declaration("csv",reversed,csv.io);
  assert.equal(first.population,equal.population);
  const restricted={...csv.o,cohorts:[csv.o.cohorts[0]]};
  const other=declaration("csv",restricted,{...csv.io,source:{...csv.io.source,selection:restricted}});
  const binding={before:first.id,after:other.id};
  assert.throws(()=>compile(compare,binding,catalogOf(first,other),budget),{code:"semantic_mismatch"});
  const {population,...unknown}=equal;
  assert.throws(()=>compile(compare,binding,catalogOf(first,unknown),budget),{code:"semantic_mismatch"});
});
