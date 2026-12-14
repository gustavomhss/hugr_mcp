import test from "node:test";
import assert from "node:assert/strict";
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
