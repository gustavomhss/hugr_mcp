import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { analyzeRecurrence, canonicalEpisodes } from "./analyze.mjs";

const suite=JSON.parse(readFileSync(new URL("../../../../docs/smart-queries/04-incidents/casos.json",import.meta.url),"utf8"));
const cases=suite.cases.filter(c=>c.candidate==="OPS-12");
assert.equal(cases.length,17);
for(const c of cases)test("frozen: "+c.scenario,()=>{
 const got=analyzeRecurrence(c.input);
 for(const k of ["state","reason","action"])assert.deepEqual(got[k],c.expected[k],k);
 for(const [k,v] of Object.entries(c.expected.metrics??{}))assert.deepEqual(got.metrics[k],v,k);
 assert.equal(got.causality,"not_established");
 assert.ok(Buffer.byteLength(JSON.stringify(got))<=20000);
});
const seed=name=>structuredClone(cases.find(c=>c.scenario===name).input);
test("permutation preserves the ranking and episode witnesses",()=>{
 const x=seed("recorrencia_certificada"),expected=analyzeRecurrence(x);
 x.episodes.reverse();x.operational.reverse();x.logPairs.reverse();x.observations.reverse();
 x.logBinding.codes.reverse();
 assert.deepEqual(analyzeRecurrence(x),expected);
});
test("overlapping and touching impact intervals form one episode, not additional recurrence",()=>{
 const x=seed("recorrencia_certificada"),e=x.episodes[0];
 x.episodes.push({id:"overlap",start:e.start+10,end:e.end-10,impactCertified:true});
 const r=analyzeRecurrence(x);
 assert.equal(r.metrics.associatedImpactSeconds,1800);
 assert.equal(r.episodes.length,3);assert.deepEqual(r.episodes[0].sourceIds,["E1","overlap"]);
 assert.equal(canonicalEpisodes([{id:"A",start:1,end:5},{id:"B",start:5,end:9}]).length,1);
});
test("identical signature aggregates do not duplicate episode counts",()=>{
 const x=seed("recorrencia_certificada");
 x.observations.push({...x.observations[0],id:"Zduplicate"});
 const got=analyzeRecurrence(x);
 assert.equal(got.metrics.episodes,2);assert.equal(got.metrics.associatedImpactSeconds,1800);
});
test("different signatures can share an episode without additive impact",()=>{
 const r=analyzeRecurrence(seed("recorrencia_certificada"));
 assert.equal(r.ranked[0].associatedImpactSeconds,1800);
 assert.equal(r.ranked[1].associatedImpactSeconds,720);
 assert.ok(r.ranked[0].hits.some(h=>h.episode==="E1"));
 assert.ok(r.ranked[1].hits.some(h=>h.episode==="E1"));
 assert.equal(Object.hasOwn(r.metrics,"totalAssociatedImpactSeconds"),false);
});
test("cross-account, future observation and unauthorized label do not permit ranking",()=>{
 for(const edit of [
   x=>x.logPairs[0].account="other",
   x=>{x.evaluatedAt=x.asOf;x.logPairs[0].observedAt=x.asOf+1;},
   x=>x.observations[0].code="new-code",
   x=>x.observations[0].episode="absent",
   x=>x.logPairs[0].end++,
   x=>x.logBinding.emissionAttested=false,
   x=>x.episodes[0].impactCertified=false,
 ]){
   const x=seed("recorrencia_certificada");edit(x);
   const got=analyzeRecurrence(x);
   assert.equal(got.state,"inconclusive");assert.equal(got.metrics.rank,undefined);
 }
});
test("unknown interval interrupts certified operational separation",()=>{
 const x=seed("recorrencia_certificada");
 const r=x.operational.find(r=>r.id==="S2");
 x.operational.push({id:"unknown",state:"unknown",start:r.start+200,end:r.start+280});
 assert.equal(analyzeRecurrence(x).reason,"episode_separation_unproven");
});
test("total ERROR population over 40 fails closed, even with complete pair flags",()=>{
 const x=seed("recorrencia_certificada");
 x.observations[0].after=35;
 x.observations.find(o=>o.id==="L-E1-busy").after=8;
 assert.equal(analyzeRecurrence(x).reason,"control_window_incomplete");
});
test("fully certified empty episode cohort does not invent a candidate",()=>{
 const x=seed("recorrencia_certificada");x.episodes=[];x.observations=[];x.logPairs=[];
 const r=analyzeRecurrence(x);
 assert.equal(r.state,"supported");assert.deepEqual(r.metrics.rank,[]);
 assert.equal(r.metrics.selectedEpisodeCount,0);
});
