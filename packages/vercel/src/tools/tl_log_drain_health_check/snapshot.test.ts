import { describe,it,expect } from "vitest";
import { assessLogDrainEvidenceSnapshot,LogDrainEvidenceInput,LogDrainEvidenceFindings,LOG_DRAIN_SNAPSHOT_TOOL } from "./snapshot.js";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
const now=()=>new Date("2026-01-01T00:00:00Z");
type Config="complete"|"partial"|"unavailable";
type Enabled="enabled"|"disabled"|"unknown";
type Source="present"|"none"|"unknown";
type Probe="observed_success"|"observed_failure"|"not_tested"|"unknown";
const row=(alias:string,configState:Config,enabledState:Enabled,sourceState:Source,probeState:Probe)=>({alias,configState,enabledState,sourceState,probeState});
const base=()=>({scopeAlias:"sample",capturedAt:500,selectionState:"complete",drains:[
  row("b","complete","enabled","present","observed_failure"),row("a","complete","enabled","present","observed_success"),row("c","partial","unknown","unknown","not_tested"),
]});
const assess=(raw:unknown=base())=>{
  const r=assessLogDrainEvidenceSnapshot(raw,now);
  if(r.kind!=="validated_candidate")throw Error("expected validated report");
  expect(prepareQualifiedEnvelope(LOG_DRAIN_SNAPSHOT_TOOL,r.envelope,LogDrainEvidenceFindings).ok).toBe(true);
  return r.envelope;
};
describe("offline Vercel selected log drain evidence",()=>{
  it("keeps observed positive and failed probes distinct from not tested",()=>{
    const e=assess();
    expect(e.findings.drains.map(r=>[r.alias,r.review])).toEqual([["a","observed_positive_probe"],["b","observed_probe_failure"],["c","incomplete_evidence"]]);
    expect(e.findings.counts).toMatchObject({selected:3,comparable:2,reviewFlags:1,positiveProbes:1,unresolved:1});
    expect(e.decision).toMatchObject({score:50,verdict:"partial_drain_evidence"});
    expect(e.decision.confidence).toBeCloseTo(2/3);
  });
  it("retains disabled and no-source configurations as explicit review findings",()=>{
    const e=assess({...base(),drains:[row("a","complete","disabled","present","not_tested"),row("b","complete","enabled","none","not_tested")]});
    expect(e.findings.drains.map(r=>r.review)).toEqual(["observed_disabled","observed_no_sources"]);
    expect(e.decision).toMatchObject({score:100,confidence:1,verdict:"observed_drain_review_flags"});
  });
  it("does not call an enabled config without observed probe a positive observation",()=>{
    const e=assess({...base(),drains:[row("a","complete","enabled","present","not_tested"),row("b","complete","enabled","present","observed_failure")]});
    expect(e.findings.counts).toMatchObject({comparable:1,positiveProbes:0,unresolved:1,probeFailures:1});
    expect(e.decision.score).toBe(100);
  });
  it("preserves a failed probe even if config evidence is partial",()=>{
    const e=assess({...base(),drains:[row("a","partial","unknown","unknown","observed_failure")]});
    expect(e.findings.drains[0]?.review).toBe("observed_probe_failure");
    expect(e.decision.score).toBe(100);
    expect(e.impact.affected_resources).toEqual(["a"]);
  });
  it("does not present all positive probes as ongoing health certification",()=>{
    const e=assess({...base(),drains:[row("a","complete","enabled","present","observed_success")]});
    expect(e.decision).toMatchObject({score:0,confidence:1,verdict:"observed_positive_probe_evidence"});
    expect(e.decision.score_semantics).toContain("not delivery reliability");
    expect(e.impact.summary).toContain("continuous delivery");
  });
  it("returns not-scored for unknown-only and untested-only observations",()=>{
    for(const drains of [[row("a","unavailable","unknown","unknown","unknown")],[row("a","complete","enabled","present","not_tested")]]){
      expect(assessLogDrainEvidenceSnapshot({...base(),drains},now)).toMatchObject({kind:"not_scored",findings:{reviewSharePercent:null}});
    }
  });
  it("preserves partial declared selection without extrapolating to the fleet",()=>{
    const e=assess({...base(),selectionState:"partial",drains:[row("a","complete","enabled","present","observed_success")]});
    expect(e.decision).toMatchObject({score:0,confidence:1,verdict:"partial_drain_evidence"});
    expect(e.degraded).toHaveLength(1);
  });
  it("rejects duplicates, unsupported provider fields, and contradictory unavailable source",()=>{
    const s=base();
    for(const q of [{...s,drains:[s.drains[0],s.drains[0]]},{...s,drains:[row("a","unavailable","enabled","unknown","unknown")]},{...s,drains:[row("a","unavailable","unknown","unknown","observed_success")]},{...s,drains:[{...s.drains[0],endpoint:"unsupported"}]},{...s,drains:[{...s.drains[0],probeState:"unverified"}]}]){
      expect(LogDrainEvidenceInput.safeParse(q).success).toBe(false);
    }
  });
  it("rejects empty or oversized selection and unsupported config states",()=>{
    const s=base();
    for(const q of [{...s,drains:[]},{...s,drains:Array.from({length:25},(_,i)=>row("a"+i,"complete","enabled","present","observed_success"))},{...s,selectionState:"unavailable"},{...s,drains:[row("a","missing" as Config,"unknown","unknown","unknown")]}])
      expect(LogDrainEvidenceInput.safeParse(q).success).toBe(false);
  });
  it("retains all 24 maximum-length aliases and reviewed failure evidence",()=>{
    const drains=Array.from({length:24},(_,i)=>row("a"+String(i).padStart(2,"0")+"x".repeat(45),"complete","enabled","present","observed_failure"));
    const s={...base(),scopeAlias:"s".repeat(48),drains};
    const e=assess(s);expect(e).toEqual(assess({...s,drains:[...drains].reverse()}));
    expect(e.decision.score).toBe(100);
    expect(e.impact.affected_resources).toHaveLength(24);
    const checked=prepareQualifiedEnvelope(LOG_DRAIN_SNAPSHOT_TOOL,e,LogDrainEvidenceFindings);
    if(!checked.ok)throw Error(checked.reason);
    console.info("HUGR_VERCEL_LOG_DRAIN_SNAPSHOT "+JSON.stringify({rows:24,inputBytes:Buffer.byteLength(JSON.stringify(s)),envelopeBytes:checked.utf8Bytes,providerCalls:0}));
  });
});
