import { describe,it,expect } from "vitest";
import { assessBacklogSnapshot,BacklogSnapshotInput,BacklogSnapshotFindings,BACKLOG_SNAPSHOT_TOOL } from "./snapshot.js";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
const now=()=>new Date("2026-01-01T00:00:00Z");
type Owner="assigned"|"unassigned"|"unknown";
const cutoff=1_000_000;
const row=(id:string,lastSeen:number|null,ownerState:Owner="assigned",priority:"high"|"medium"="high")=>({id,projectAlias:"project",priority,lastSeen,ownerState});
const base=()=>({scopeAlias:"sample",asOf:cutoff,staleAfterDays:7,sampleState:"complete",issues:[row("a",cutoff-604801,"unassigned"),row("b",cutoff-604800),row("c",cutoff,"assigned","medium")]});
const assess=(input:unknown=base())=>{
  const r=assessBacklogSnapshot(input,now);
  if(r.kind!=="validated_candidate")throw Error("expected scored sample");
  expect(prepareQualifiedEnvelope(BACKLOG_SNAPSHOT_TOOL,r.envelope,BacklogSnapshotFindings).ok).toBe(true);
  return r.envelope;
};
describe("offline backlog review",()=>{
  it("uses exact elapsed seconds and deduplicates overlapping review flags",()=>{
    const e=assess();
    expect(e.findings.counts).toMatchObject({observed:3,high:2,medium:1,stale:1,unassigned:1,assessable:3,flaggedAssessable:1,flaggedObserved:1});
    expect(e.findings.issues.map(r=>r.stale)).toEqual([true,false,false]);
    expect(e.decision.score).toBe(33.33);
    expect(e.impact.affected_resources).toEqual(["a"]);
  });
  it("does not conflate missing ownership with unassigned or missing timestamps with fresh",()=>{
    const s=base();s.issues.push(row("d",null,"unknown"),row("e",cutoff,"unknown"));
    const e=assess(s);
    expect(e.findings.counts).toMatchObject({unknownStaleness:1,unknownOwnership:2,unassigned:1,assessable:3});
    expect(e.findings.issues[3]).toMatchObject({stale:null,ageSeconds:null,ownerState:"unknown"});
    expect(e.decision).toMatchObject({confidence:0.6,verdict:"partial_backlog_sample"});
  });
  it("preserves a partial flag without including it in the assessable denominator",()=>{
    const s=base();s.issues.push(row("d",null,"unassigned"));
    const e=assess(s);
    expect(e.findings.counts).toMatchObject({assessable:3,flaggedAssessable:1,flaggedObserved:2});
    expect(e.impact.affected_resources).toEqual(["a","d"]);
  });
  it("discloses partial sample state even when row metadata is complete",()=>{
    const e=assess({...base(),sampleState:"partial"});
    expect(e.decision).toMatchObject({confidence:1,verdict:"partial_backlog_sample"});
    expect(e.degraded).toContainEqual(expect.objectContaining({code:"partial_data",confidence_penalty:0}));
    expect(e.decision.rationale.join(" ")).toContain("not sample representativeness");
  });
  it("returns no score for empty or wholly unassessable samples",()=>{
    const s=base();
    for(const q of [{...s,issues:[]},{...s,issues:[],sampleState:"unavailable"},{...s,issues:[row("a",null,"unassigned")]}])expect(assessBacklogSnapshot(q,now)).toMatchObject({kind:"not_scored",findings:{reviewSharePercent:null}});
  });
  it("distinguishes measured no-flags from insufficient evidence",()=>{
    const e=assess({...base(),issues:[row("a",cutoff)]});
    expect(e.decision).toMatchObject({score:0,verdict:"no_review_flags_observed"});
  });
  it("rejects duplicate aliases, future timestamps, and unavailable data with rows",()=>{
    const s=base();
    for(const q of [{...s,issues:[s.issues[0],s.issues[0]]},{...s,issues:[row("a",cutoff+1)]},{...s,sampleState:"unavailable"}])expect(BacklogSnapshotInput.safeParse(q).success).toBe(false);
  });
  it("rejects issue text, owner identities, invalid priority and thresholds",()=>{
    const s=base(),r=s.issues[0];
    for(const q of [{...s,issues:[{...r,title:"unsupported"}]},{...s,issues:[{...r,ownerName:"unsupported"}]},{...s,issues:[{...r,priority:"critical"}]},{...s,staleAfterDays:0}])expect(BacklogSnapshotInput.safeParse(q).success).toBe(false);
  });
  it("preserves deterministic ordering and explicit as-of time",()=>{
    const s=base();
    expect(assess(s)).toEqual(assess({...s,issues:[...s.issues].reverse()}));
    expect(assess(s).scope.as_of).toBe(cutoff);
  });
  it("retains the largest supported bounded sample",()=>{
    const s=base(),issues=Array.from({length:40},(_,i)=>({...row("i"+String(i).padStart(2,"0")+"x".repeat(45),1,"unassigned"),projectAlias:"p".repeat(48)}));
    const e=assess({...s,issues});
    expect(e.findings.issues).toHaveLength(40);
    expect(e.findings.counts.flaggedAssessable).toBe(40);
    const checked=prepareQualifiedEnvelope(BACKLOG_SNAPSHOT_TOOL,e,BacklogSnapshotFindings);
    if(!checked.ok)throw Error(checked.reason);
    console.info("HUGR_SENTRY_BACKLOG_SNAPSHOT "+JSON.stringify({rows:40,envelopeBytes:checked.utf8Bytes,providerCalls:0}));
  });
});
