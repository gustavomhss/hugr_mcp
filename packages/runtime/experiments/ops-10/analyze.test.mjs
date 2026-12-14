import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { analyzeHandoff } from "./analyze.mjs";

const suite=JSON.parse(readFileSync(new URL("../../../../docs/smart-queries/04-incidents/casos.json",import.meta.url),"utf8"));
const cases=suite.cases.filter(c=>c.candidate==="OPS-10");
assert.equal(cases.length,19);
for(const c of cases)test("frozen: "+c.scenario,()=>{
 const got=analyzeHandoff(c.input);
 for(const k of ["state","reason","action"])assert.deepEqual(got[k],c.expected[k],k);
 for(const [k,v] of Object.entries(c.expected.metrics??{}))assert.deepEqual(got.metrics[k],v,k);
 assert.equal(got.causality,"not_established");
 assert.ok(Buffer.byteLength(JSON.stringify(got))<=20000);
});
const seed=name=>structuredClone(cases.find(c=>c.scenario===name).input);
test("ordering independent of input order and identical record copies",()=>{
 const x=seed("handoff_e_publicacao_completos"),want=analyzeHandoff(x);
 x.handoff.events.reverse();x.communications.records.reverse();x.communications.schedule.reverse();
 x.communications.records.push({...x.communications.records[0]});x.handoff.events.push({...x.handoff.events[0]});
 assert.deepEqual(analyzeHandoff(x),want);
});
test("same commitment across two channels has two exact keys and a deterministic first",()=>{
 const x=seed("handoff_e_publicacao_completos");
 x.communications.schedule.push({id:"c1",channel:"internal",due:x.asOf-30});
 const got=analyzeHandoff(x);
 assert.equal(got.state,"supported");
 assert.equal(got.metrics.first,"c1/internal");
 assert.equal(got.metrics.firstKey,"c1/internal");
 assert.equal(got.metrics.openDueCount,1);
});
test("future acknowledgements and publication records cannot satisfy cutoff",()=>{
 const x=seed("handoff_e_publicacao_completos");
 x.handoff.events[1].at=x.asOf+1;x.communications.records[0].at=x.asOf+1;
 const got=analyzeHandoff(x);
 assert.equal(got.metrics.openDueCount,2);
 assert.equal(got.metrics.firstKind,"transfer");
});
test("untrusted or conflicting evidence cannot release a ranking",()=>{
 for(const change of [
  x=>x.handoff.shift.account="foreign",
  x=>x.communications.cutoff--,
  x=>x.communications.records.push({...x.communications.records[0],at:x.asOf}),
  x=>x.handoff.events.push({...x.handoff.events[0],id:"second-request"}),
  x=>x.transferBinding.incidentId="other",
  x=>x.sourceStatus.publications="timeout",
 ]){
  const x=seed("handoff_e_publicacao_completos");change(x);
  const got=analyzeHandoff(x);
  assert.equal(got.state,"inconclusive");assert.equal(got.metrics.first,undefined);
 }
});
test("partial positive delivery is admissible only for the exact chain",()=>{
 const x=seed("entrega_comprovada_por_recibo_exato");x.delivery.receiptCoverage="partial";
 assert.equal(analyzeHandoff(x).metrics.confirmedDeliveryCount,1);
 x.delivery.receipts.push({...x.delivery.receipts[0],destination:"other"});
 assert.equal(analyzeHandoff(x).reason,"required_delivery_unconfirmed");
});
test("one receipt cannot satisfy two different obligations",()=>{
 const x=seed("entrega_comprovada_por_recibo_exato");
 x.deliveryRequired.push("c2");x.deliveryBindings.push({...x.deliveryBindings[0],commitment:"c2",channel:"internal"});
 assert.equal(analyzeHandoff(x).reason,"required_delivery_unconfirmed");
});
test("failed mandatory publication source preserves verified transfer without a global ranking",()=>{
 const got=analyzeHandoff(seed("publicacoes_timeout"));
 assert.equal(got.state,"inconclusive");
 assert.equal(got.obligations.length,1);assert.equal(got.obligations[0].state,"overdue");
 assert.equal(got.metrics.first,undefined);
});
