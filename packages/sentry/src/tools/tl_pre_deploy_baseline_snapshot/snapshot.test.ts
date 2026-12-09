import { describe,it,expect } from "vitest";
import { assessPredeploySnapshot,PredeploySnapshotInput,PredeploySnapshotFindings,BASELINE_SNAPSHOT_TOOL } from "./snapshot.js";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
const now=()=>new Date("2026-01-01T00:00:00Z");
type State="complete"|"partial"|"not_found"|"unavailable";
const row=(alias:string,observedUnresolved:number|null,state:State="complete")=>({alias,observedUnresolved,state});
const base=()=>({releaseAlias:"release-a",environmentAlias:"prod",capturedAt:500,basis:"distinct_unresolved_issues",reviewAbove:10,projects:[row("b",11),row("a",0),row("c",10)]});
const assess=(input:unknown=base())=>{
  const r=assessPredeploySnapshot(input,now);
  if(r.kind!=="validated_candidate")throw Error("expected scored snapshot");
  expect(prepareQualifiedEnvelope(BASELINE_SNAPSHOT_TOOL,r.envelope,PredeploySnapshotFindings).ok).toBe(true);
  return r.envelope;
};
describe("offline predeploy issue baseline",()=>{
  it("uses exact supplied distinct counts and a strict review threshold",()=>{
    const e=assess();
    expect(e.findings).toMatchObject({observedLowerBound:21,completeScopeTotal:21,aboveThresholdPercent:33.33,counts:{selected:3,complete:3,aboveThresholdComplete:1,reviewObserved:1}});
    expect(e.impact.affected_resources).toEqual(["b"]);
    expect(e.findings.projects.map(p=>p.review)).toEqual(["not_above_threshold","above_threshold","not_above_threshold"]);
  });
  it("preserves unavailable, not-found and partial counts rather than zero",()=>{
    const s=base();s.projects.push(row("d",null,"unavailable"),row("e",null,"not_found"),row("f",12,"partial"),row("g",3,"partial"));
    const e=assess(s);
    expect(e.findings).toMatchObject({observedLowerBound:36,completeScopeTotal:null,counts:{selected:7,complete:3,reviewObserved:2}});
    expect(e.decision).toMatchObject({verdict:"partial_baseline",score:33.33});
    expect(e.decision.confidence).toBeCloseTo(3/7);
    expect(e.findings.projects.slice(3).map(r=>r.review)).toEqual(["unknown","unknown","lower_bound_above_threshold","unknown"]);
  });
  it("does not invent a score if only partial lower bounds exist",()=>{
    const s=base();
    expect(assessPredeploySnapshot({...s,projects:[row("x",15,"partial")]},now)).toMatchObject({kind:"not_scored",findings:{observedLowerBound:15,completeScopeTotal:null,aboveThresholdPercent:null,counts:{reviewObserved:1}}});
  });
  it("distinguishes an unknown total from a measured zero",()=>{
    const s=base();
    expect(assessPredeploySnapshot({...s,projects:[row("x",null,"unavailable")]},now)).toMatchObject({kind:"not_scored",findings:{observedLowerBound:null,completeScopeTotal:null}});
    expect(assess({...s,projects:[row("x",0)]}).findings).toMatchObject({observedLowerBound:0,completeScopeTotal:0,aboveThresholdPercent:0});
  });
  it("retains unknown partial counts",()=>{
    const e=assess({...base(),projects:[row("a",3),row("b",null,"partial")]});
    expect(e.findings.projects[1]).toMatchObject({observedUnresolved:null,review:"unknown"});
    expect(e.findings.completeScopeTotal).toBeNull();
  });
  it("does not conflate threshold comparison with deployment approval",()=>{
    const e=assess({...base(),reviewAbove:100});
    expect(e.decision.verdict).toBe("observed_counts_within_threshold");
    expect(e.decision.score_semantics).toContain("not release readiness");
    expect(e.impact.estimated_cost_usd).toBeNull();
  });
  it("rejects duplicate aliases and contradictory source states",()=>{
    const s=base();
    for(const projects of [[s.projects[0],s.projects[0]],[row("a",null)],[row("a",0,"unavailable")],[row("a",1,"not_found")]])expect(PredeploySnapshotInput.safeParse({...s,projects}).success).toBe(false);
  });
  it("rejects invalid counts, unsupported basis and extra fields",()=>{
    const s=base();
    for(const input of [{...s,projects:[row("a",-1)]},{...s,projects:[row("a",1.2)]},{...s,basis:"events"},{...s,token:"unsupported"},{...s,reviewAbove:-1}])expect(PredeploySnapshotInput.safeParse(input).success).toBe(false);
  });
  it("is deterministic for reordered rows with the same capture and report times",()=>{
    const s=base();
    expect(assess(s)).toEqual(assess({...s,projects:[...s.projects].reverse()}));
    expect(assess(s).scope.captured_at).toBe(500);
  });
  it("preserves all 40 maximum-length aliases and exact safe integer totals",()=>{
    const s=base(),projects=Array.from({length:40},(_,i)=>row("p"+String(i).padStart(2,"0")+"x".repeat(45),1_000_000_000));
    const e=assess({...s,projects});
    expect(e.findings.completeScopeTotal).toBe(40_000_000_000);
    expect(e.findings.projects).toHaveLength(40);
    const checked=prepareQualifiedEnvelope(BASELINE_SNAPSHOT_TOOL,e,PredeploySnapshotFindings);
    if(!checked.ok)throw Error(checked.reason);
    console.info("HUGR_SENTRY_BASELINE_SNAPSHOT "+JSON.stringify({rows:40,envelopeBytes:checked.utf8Bytes,providerCalls:0}));
  });
});
