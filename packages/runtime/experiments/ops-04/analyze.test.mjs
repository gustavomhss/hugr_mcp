import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { analyzeCadence } from "./analyze.mjs";
const suite=JSON.parse(readFileSync(new URL("../../../../docs/smart-queries/04-incidents/casos.json",import.meta.url),"utf8"));
const cases=suite.cases.filter(c=>c.candidate==="OPS-04");
assert.equal(cases.length,19);
for(const c of cases)test("frozen: "+c.scenario,()=>{
 const got=analyzeCadence(c.input);
 for(const k of ["state","reason","action"])assert.deepEqual(got[k],c.expected[k],k);
 for(const [k,v] of Object.entries(c.expected.metrics??{}))assert.deepEqual(got.metrics[k],v,k);
 assert.equal(got.causality,"not_established");
 assert.ok(Buffer.byteLength(JSON.stringify(got))<=20000);
});
const seed=name=>structuredClone(cases.find(c=>c.scenario===name).input);
test("record and ledger order preserve the verdict and witnesses",()=>{
 const x=seed("versao_alterada"),want=analyzeCadence(x);
 x.sends.reverse();x.groups.reverse();x.incidentBindings.reverse();x.policyLedger.reverse();
 assert.deepEqual(analyzeCadence(x),want);
});
test("duplicate provider send is counted only once",()=>{
 const x=seed("dois_grupos_homogeneos"),want=analyzeCadence(x);
 x.sends.push({...x.sends[0]},{...x.sends[2]});
 assert.deepEqual(analyzeCadence(x),want);
});
test("nanosecond arithmetic preserves a strict whole-second cadence threshold",()=>{
 const x=seed("precisao_subsegundo"),got=analyzeCadence(x);
 assert.equal(got.metrics.earlySendCount,2);
 for(const w of got.witnesses){assert.equal(w.elapsedSeconds,119);assert.equal(w.elapsedNanos,999999999);}
 x.sends[0].subsecondNanos=0;x.sends[2].subsecondNanos=0;
 assert.equal(analyzeCadence(x).metrics.earlySendCount,0);
});
test("same label on distinct groups does not pool group identities",()=>{
 const x=seed("dois_grupos_homogeneos");
 x.groups[0].incident="I2";
 assert.equal(analyzeCadence(x).reason,"review_coverage_incomplete");
});
test("scope mismatch and untrusted review time withhold recommendation",()=>{
 for(const edit of [
  x=>x.senderAccount="foreign",
  x=>x.incidentBindings[0].groupingAccount="foreign",
  x=>x.groups[0].parentageAt=x.asOf+1,
  x=>x.groups[0].parentageAt=x.asOf-1,
  x=>x.sends[0].stage=100,
  x=>x.sends[0].subsecondNanos=1000000000,
 ]){
  const x=seed("dois_grupos_homogeneos");edit(x);
  const got=analyzeCadence(x);assert.equal(got.state,"inconclusive");assert.equal(got.metrics.earlySendCount,undefined);
 }
});
test("effective rule ledger gaps or repeated revision identifiers fail closed",()=>{
 const x=seed("versao_alterada");x.policyLedger[1].start++;
 assert.equal(analyzeCadence(x).reason,"policy_version_unverified");
 const y=seed("versao_alterada");y.policyLedger[1].version="v1";y.ruleKey.version="v1";
 assert.equal(analyzeCadence(y).reason,"policy_version_unverified");
});
test("unknown predecessor outside the window and another stage do not create pairs",()=>{
 const x=seed("somente_um_envio_dentro_da_janela");
 x.sends.push({...x.sends[0],id:"previous",at:x.scope.start-1},{...x.sends[0],id:"otherstage",stage:2,at:x.scope.start+1});
 const r=analyzeCadence(x);assert.equal(r.metrics.earlySendCount,0);assert.equal(r.metrics.selectedSendCount,1);
});
test("more than twelve early witnesses are bounded, without losing counts",()=>{
 const x=seed("dois_grupos_homogeneos"),row=x.sends[0];
 x.sends=Array.from({length:48},(_,i)=>({...row,id:"send"+i,at:row.at+i}));
 const got=analyzeCadence(x);
 assert.equal(got.metrics.earlySendCount,47);assert.equal(got.witnesses.length,12);assert.equal(got.metrics.omittedWitnesses,35);
});
