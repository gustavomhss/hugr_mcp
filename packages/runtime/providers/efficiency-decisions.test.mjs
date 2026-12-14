import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { capacity, rds } from "./efficiency-decisions.mjs";
const fixtures = JSON.parse(readFileSync(new URL("../../../docs/smart-queries/05-efficiency/casos.json", import.meta.url), "utf8"));
function verifyFixture(c,actual,assert){
 const e=c.expected;
 for(const k of ["state","decision","maxAdditionalWorkers","recommendedAdditionalWorkers","baseFits","blockers","limiting","deficits","alternatives","monetaryRank","savingsMinor","costImpactMinor","queues","observedBlockers"]){if(Object.hasOwn(e,k))assert(actual[k],e[k],c.scenario+"."+k)}
 if(e.state!=="supported")assert(actual.reason,e.reason,c.scenario+".reason");
 for(const v of e.rows??[]){const row=actual.rows?.find(r=>r.key===v.key);for(const k of Object.keys(v))assert(row?.[k],v[k],c.scenario+"."+v.key+"."+k)}
}
const cases=fixtures.cases.filter(c=>["EFF-02","EFF-03"].includes(c.candidate));
test("frozen EFF candidate coverage",()=>{assert.equal(cases.length,60);assert.equal(new Set(cases.map(c=>c.candidate+"/"+c.scenario)).size,60);});
for (const c of cases) test(c.candidate+" "+c.scenario,()=>{
 const input=structuredClone(c.input);
 const actual=c.candidate==="EFF-03"?capacity(input):rds(input);
 verifyFixture(c,actual,(a,b,k)=>assert.deepEqual(a,b,k));
 assert.deepEqual(input,c.input,"analysis must not mutate evidence");
});
test("capacity ordering and monotonicity",()=>{
 const c=cases.find(c=>c.scenario==="multiple_pools_minimum_not_sum");
 const before=capacity(c.input); const x=structuredClone(c.input);
 x.pools.reverse(); assert.deepEqual(capacity(x),before);
 x.pools[0].usedLatest=x.pools[0].peakUsed=x.pools[0].capacity;
 const after=capacity(x); assert.equal(after.state,"supported"); assert.ok(after.maxAdditionalWorkers===null || after.maxAdditionalWorkers<=before.maxAdditionalWorkers);
});
test("RDS order invariant",()=>{
 const c=cases.find(c=>c.scenario==="storage_guard_overrides_low_cpu");
 const x=structuredClone(c.input);x.dbs.reverse();x.dbs.forEach(d=>d.storage.samples.reverse());
 assert.deepEqual(rds(x),rds(c.input));
});
