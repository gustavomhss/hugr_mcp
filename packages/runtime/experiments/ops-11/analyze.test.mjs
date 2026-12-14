import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { analyzeFrontier } from "./analyze.mjs";
const suite=JSON.parse(readFileSync(new URL("../../../../docs/smart-queries/04-incidents/casos.json",import.meta.url),"utf8"));
const cases=suite.cases.filter(c=>c.candidate==="OPS-11");
assert.equal(cases.length,15);
for(const c of cases)test("frozen: "+c.scenario,()=>{
  const got=analyzeFrontier(c.input);
  for(const k of ["state","reason","action"])assert.deepEqual(got[k],c.expected[k],k);
  for(const [k,v] of Object.entries(c.expected.metrics??{}))assert.deepEqual(got.metrics[k],v,k);
  assert.equal(got.causality,"not_established");
  assert.ok(Buffer.byteLength(JSON.stringify(got))<=20000);
});
const seed=name=>structuredClone(cases.find(c=>c.scenario===name).input);
test("permutation preserves decision, shortest witnesses and distinct origins",()=>{
  const x=seed("fronteira_ja_verificada"),want=analyzeFrontier(x);
  x.origins.reverse();x.graph.nodes.reverse();x.graph.edges.reverse();x.checks.reverse();x.logBindings.reverse();
  assert.deepEqual(analyzeFrontier(x),want);
  assert.equal(want.metrics.next,"D");assert.equal(want.metrics.distinctOrigins,2);
  assert.deepEqual(want.witnesses.find(w=>w.origin==="B").path,["B","C","A","D"]);
  assert.equal(want.witnesses.find(w=>w.origin==="B").verifiedCheckIds.length,3);
});
test("parallel duplicate edge is rejected rather than counted twice",()=>{
  const x=seed("fronteira_compartilhada");x.graph.edges.push({...x.graph.edges[0],id:"duplicate"});
  assert.equal(analyzeFrontier(x).state,"invalid");
});
test("no hidden traversal through unchecked intermediates",()=>{
  const x=seed("fronteira_compartilhada");x.graph.edges=x.graph.edges.filter(e=>!(e.from==="A"&&e.to==="D"));
  x.graph.edges.push({id:"edge5",from:"C",to:"D",bilateral:true});
  assert.deepEqual(analyzeFrontier(x).metrics.rank,["C"]);
});
test("scope or coverage mismatches never produce a recommendation",()=>{
  for(const change of [
    x=>x.checks[0].account="foreign",
    x=>x.graph.collectionFinishedAt=x.asOf+1,
    x=>x.graph.nodes.push("Z"),
    x=>x.checks[0].emissionAttested=false,
    x=>x.logBindings[0].emissionAttested=false,
    x=>x.checks[0].after=41,
    x=>x.checks[0].state="no_match",
  ]){
    const x=seed("fronteira_compartilhada");change(x);
    assert.notEqual(analyzeFrontier(x).action,"inspect_next");
  }
});
test("lexical tie and observed-zero origins are deterministic",()=>{
  const x=seed("fronteira_compartilhada");x.graph.edges=[{id:"E1",from:"A",to:"D",bilateral:true},{id:"E2",from:"B",to:"C",bilateral:true}];
  assert.deepEqual(analyzeFrontier(x).metrics.rank,["C","D"]);
  x.checks[0].after=0;x.checks[0].state="no_match";
  assert.equal(analyzeFrontier(x).metrics.next,"C");
  assert.equal(analyzeFrontier(x).metrics.distinctOrigins,1);
});
