import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { evaluatePerformance } from "./performance-decisions.mjs";

const packet=JSON.parse(await readFile(new URL("../../../docs/smart-queries/02-performance/casos.json",import.meta.url),"utf8"));
test("all frozen independent PERF expectations match the implementation",()=>{
  assert.equal(packet.cases.length,76);
  const keys=new Set();
  for(const c of packet.cases){
    const key=c.candidate+"/"+c.scenario;
    assert(!keys.has(key),key);keys.add(key);
    assert.deepEqual(evaluatePerformance(c.candidate,c.input),c.expected,key);
  }
});
test("unknown and inherited candidate names cannot select a handler",()=>{
  for(const id of ["PERF-99","toString","constructor","__proto__"])
    assert.equal(evaluatePerformance(id,{scope:{service:"a",environment:"b",accountAlias:"c"}}).reason,"unknown_candidate");
});
test("fractional mean comparisons retain exact decimal arithmetic",()=>{
 const original=packet.cases.find(c=>c.scenario==="peak_is_not_largest_robust_exposure");
 const i=structuredClone(original.input);
 for(const p of i.current)p.meanMs=0.300001;
 for(const r of i.references)for(const p of r.points)p.meanMs=0.300000;
 i.policy.minExcessSampleMs=0.000001;
 const r=evaluatePerformance(original.candidate,i);
 assert.equal(r.state,"prioritize");
 assert.deepEqual(r.metrics.boundsSampleMs,[[i.currentStart,0.0001,0.0001],[i.currentStart+60,0.001,0.001]]);
 i.current[0].meanMs=0.3000001;
 assert.equal(evaluatePerformance(original.candidate,i).reason,"unsupported_numeric_precision");
});
