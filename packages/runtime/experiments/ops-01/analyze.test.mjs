import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { analyzeClosure } from "./analyze.mjs";

const suite=JSON.parse(readFileSync(new URL("../../../../docs/smart-queries/04-incidents/casos.json",import.meta.url),"utf8"));
const cases=suite.cases.filter(c=>c.candidate==="OPS-01");
assert.equal(cases.length,24);
for(const c of cases)test("frozen: "+c.scenario,()=>{
  const got=analyzeClosure(c.input);
  for(const k of ["state","reason","action"])assert.deepEqual(got[k],c.expected[k],k);
  for(const [k,v] of Object.entries(c.expected.metrics??{}))assert.deepEqual(got.metrics[k],v,k);
  assert.equal(got.causality,"not_established");
  assert.ok(Buffer.byteLength(JSON.stringify(got))<=20000);
});
const seed=name=>structuredClone(cases.find(c=>c.scenario===name).input);
test("permutation and duplicate coverage cannot inflate a continuous suffix",()=>{
  const x=seed("gate_multisservico_minimo"),want=analyzeClosure(x);
  x.requiredServices.reverse();x.point.rows.reverse();x.history.billing.reverse();
  assert.deepEqual(analyzeClosure(x),want);
  const v=seed("controle_continuo_com_ack");
  v.history.checkout.push({...v.history.checkout[0],id:"duplicate"});
  assert.equal(analyzeClosure(v).metrics.provenSuffixSeconds,1200);
});
test("two adjacent operational intervals are continuous; one-second gap is not",()=>{
  const x=seed("controle_continuo_com_ack"),T=x.asOf;
  x.history.checkout=[{id:"early",start:x.openedAt,end:T-480,state:"operational"},
    {id:"late",start:T-480,end:T,state:"operational"}];
  assert.equal(analyzeClosure(x).action,"eligible_for_human_review");
  x.history.checkout[0].end--;
  assert.equal(analyzeClosure(x).metrics.provenSuffixSeconds,480);
  assert.equal(analyzeClosure(x).action,"hold_and_verify");
});
test("collection interval crossing cutoff cannot qualify",()=>{
  const x=seed("controle_continuo_com_ack");
  x.point.collectionFinishedAt=x.asOf+1;
  assert.equal(analyzeClosure(x).reason,"as_of_not_aligned");
});
test("a positive blocker is not preserved from an invalid or untrusted point",()=>{
  const x=seed("ponto_impactado_historia_negada");
  x.point.account="foreign";
  assert.equal(analyzeClosure(x).metrics.confirmedBlocker,undefined);
  x.point.account="pd-a";x.point.count=2;
  assert.equal(analyzeClosure(x).metrics.confirmedBlocker,undefined);
});
test("malformed ledger and failed required evidence cannot qualify",()=>{
  for(const edit of [
    x=>x.history.checkout=null,
    x=>x.history.checkout[0].end=x.asOf+1,
    x=>x.historyComplete=false,
    x=>x.point.coverage="partial",
    x=>x.point.rows[0].service="other",
    x=>x.sourceStatus.history="unavailable",
    x=>x.historyBasis="polled_points",
  ]){
    const x=seed("controle_continuo_com_ack");edit(x);
    assert.notEqual(analyzeClosure(x).action,"eligible_for_human_review");
  }
});
test("independent handoff failure does not change technical eligibility",()=>{
  const x=seed("controle_continuo_com_ack");
  x.handoff.binding.incidentId="unrelated";
  const got=analyzeClosure(x);
  assert.equal(got.action,"eligible_for_human_review");
  assert.equal(got.metrics.handoff,"unknown");
});
test("deadline equality is pending, not overdue",()=>{
  const x=seed("controle_continuo_sem_ack");
  x.handoff.events[0].at=x.asOf-900;
  assert.equal(analyzeClosure(x).metrics.handoff,"pending");
  assert.equal(analyzeClosure(x).metrics.overdueBySeconds,0);
});
