import test from "node:test";
import assert from "node:assert/strict";
import { bucketize, pearson, safeDiv } from "../dist/incident/stats.js";
import { detectOnset } from "../dist/incident/protocol/onset.js";
import { InMemoryMemoryStore, recallAndRemember } from "../dist/incident/memory.js";
import { DegradedTracker } from "../dist/protocol/degraded.js";

test("window buckets exclude out-of-window samples", () => {
  assert.deepEqual(bucketize([-1,0,5,10,19,20], x=>x, {start:0,end:20},10),[2,2]);
});
test("correlation distinguishes aligned and opposite signals", () => {
  assert.ok(Math.abs(pearson([1,2,3],[2,4,6])-1)<1e-9);
  assert.ok(Math.abs(pearson([1,2,3],[6,4,2])+1)<1e-9);
  assert.equal(safeDiv(10,0),0);
});
test("onset uses the first sustained breach", () => {
  const t=Date.parse("2026-01-01T00:00:00Z"), step=60000;
  const series=[2,3,2,3,2,3,2,40,45,50].map((v,i)=>({t:t+i*step,v}));
  const result=detectOnset(series,{splitAt:t+6*step});
  assert.equal(result.detected,true);
  assert.equal(result.onset_at,new Date(t+7*step).toISOString());
});
test("empty onset does not invent an incident", () => {
  const result=detectOnset([],{splitAt:0});
  assert.equal(result.detected,false);
  assert.equal(result.onset_at,null);
});
test("recurrence memory distinguishes first and repeated observations",async()=>{
  const store=new InMemoryMemoryStore(), now=Date.parse("2026-01-01T00:00:00Z");
  const a=await recallAndRemember(store,"demo","one","first",now);
  const b=await recallAndRemember(store,"demo","one","second",now+1000);
  const c=await recallAndRemember(store,"demo","two","other",now+2000);
  assert.equal(a.seen_before,false);assert.equal(b.seen_before,true);assert.equal(b.occurrences,2);
  assert.equal(c.seen_before,false);
});
test("unavailable memory is not presented as persisted",async()=>{
  const result=await recallAndRemember(undefined,"demo","one","summary",0);
  assert.equal(result.persisted,false);assert.equal(result.occurrences,0);
});
test("a new degraded tracker has no invented evidence",()=>{
  const tracker=new DegradedTracker();
  assert.deepEqual(tracker.entries,[]);
  assert.deepEqual(tracker.sources,[]);
});
