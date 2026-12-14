import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { operations } from "./core.mjs";
import { focusCost } from "./focus.mjs";
import { cases,mockIO,costOptions } from "./fixtures.mjs";
for(const c of cases)test(c.provider+" "+c.name,async()=>{
 const io=mockIO(c);
 if(c.error)await assert.rejects(()=>operations[c.provider](c.options,io),{message:c.error});
 else{
  const a=await operations[c.provider](c.options,io);
  assert.equal(a.decision,c.expected);
  assert.equal(a.scope,c.options.scope);
  assert.ok(Buffer.byteLength(JSON.stringify(a))<=17500);
  assert.ok(a.evidence.length<=48);
 }
 assert.ok(io.calls.length>0&&io.calls.length<=32);
});
test("14 provider targets present",()=>assert.equal(new Set(cases.map(c=>c.provider)).size,14));
test("FOCUS exact decimal signed arithmetic",()=>{
 assert.equal(focusCost(costOptions("aws",0,"0.123456")).observation.value,123456);
 assert.equal(focusCost(costOptions("azure",60,"-0.12")).observation.value,-120000);
});
test("FOCUS explicit zero and missing evidence differ",()=>{
 assert.equal(focusCost(costOptions("aws",0,"0",{records:[],confirmedZero:true})).observation.value,0);
 assert.equal(focusCost(costOptions("aws",0,"0",{records:[]})).observation.value,null);
 assert.equal(focusCost(costOptions("azure",0,"0",{coverage:"partial"})).observation.value,null);
});
for(const [name,mutate,code] of [
 ["basis",o=>({...o,basis:"EffectiveCost"}),"incompatible_basis"],
 ["resource",o=>({...o,records:[{...o.records[0],ResourceId:"other"}]}),"scope_mismatch"],
 ["currency",o=>({...o,records:[{...o.records[0],BillingCurrency:"EUR"}]}),"incompatible_currency"],
 ["window",o=>({...o,records:[{...o.records[0],ChargePeriodEnd:61}]}),"incompatible_window"],
 ["duplicate",o=>({...o,records:[o.records[0],o.records[0]]}),"conflicting_evidence"],
 ["correction",o=>({...o,records:[{...o.records[0],ChargeClass:"Correction"}]}),"incompatible_basis"],
 ["precision",o=>({...o,records:[{...o.records[0],BilledCost:"1.1234567"}]}),"invalid_amount"],
])test("FOCUS rejects "+name,()=>assert.throws(()=>focusCost(mutate(costOptions("aws",0,"1"))),{message:code}));
// Narrow fixture oracle only: front 01 owns the actual composition interpreter.
function exampleOracle(recipe,example){
 const roles=Object.keys(recipe.inputs),catalogs=roles.map(role=>example.catalog.find(c=>c.id===example.bindings[role])),fields=["capability","unit","grain","timeBasis","aggregation","scope","currency"],observations=roles.map(role=>example.observations[role]);
 if(catalogs.some((c,i)=>!c||c.capability!==recipe.inputs[roles[i]])||fields.some(k=>catalogs[0][k]!==catalogs[1][k]))return {status:"refused",reason:"incompatible_contract"};
 const [a,b]=observations,op=recipe.steps[0].op;
 const aligned=op==="compare"?a.window[1]===b.window[0]&&a.window[1]-a.window[0]===b.window[1]-b.window[0]:a.window[0]===b.window[0]&&a.window[1]===b.window[1];
 if(!aligned)return {status:"refused",reason:"incompatible_window"};
 if(observations.some(o=>o.coverage!=="complete"||!Number.isSafeInteger(o.value)))return {status:"inconclusive",reason:"incomplete_evidence"};
 return {status:"comparable",delta:b.value-a.value};
}
const recipes=JSON.parse(readFileSync(new URL("./recipes.json",import.meta.url),"utf8"));
for(const {recipe,examples} of recipes.recipes)for(const example of examples)test("recipe "+example.name,()=>assert.deepEqual(exampleOracle(recipe,example),example.expected));
