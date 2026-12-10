import { describe,it,expect } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { assessRecoveryWindowSnapshot,RecoveryWindowSnapshotInput,RecoveryWindowSnapshotFindings,RECOVERY_WINDOW_SNAPSHOT_TOOL } from "./snapshot.js";
const now=()=>new Date("2026-01-01T00:00:00Z");
const row=(alias:string,at:number)=>({alias,at});
const base=()=>({scopeAlias:"sample",capturedAt:500,basis:"reported_recoverable_intervals",intervalState:"complete",
  intervals:[{start:300,end:400},{start:100,end:200}],targets:[row("c",350),row("a",100),row("b",250)]});
const assess=(raw:unknown=base())=>{
  const r=assessRecoveryWindowSnapshot(raw,now);if(r.kind!=="validated_candidate")throw Error("expected scored report");
  expect(prepareQualifiedEnvelope(RECOVERY_WINDOW_SNAPSHOT_TOOL,r.envelope,RecoveryWindowSnapshotFindings).ok).toBe(true);
  return r.envelope;
};
describe("offline reported recovery interval evidence",()=>{
  it("preserves gaps instead of inferring continuous coverage from outer endpoints",()=>{
    const e=assess();
    expect(e.findings.targets.map(r=>[r.alias,r.check,r.matchingIntervalIndexes])).toEqual([
      ["a","inside_reported_interval",[0]],["b","outside_complete_reported_intervals",[]],["c","inside_reported_interval",[1]],
    ]);
    expect(e.decision).toMatchObject({score:66.67,confidence:1,verdict:"targets_outside_reported_intervals"});
  });
  it("uses inclusive interval endpoints and preserves singleton intervals",()=>{
    const e=assess({...base(),intervals:[{start:100,end:200},{start:400,end:400}],targets:[row("a",100),row("b",200),row("c",400),row("d",201)]});
    expect(e.findings.targets.map(r=>r.check)).toEqual(["inside_reported_interval","inside_reported_interval","inside_reported_interval","outside_complete_reported_intervals"]);
    expect(e.decision.score).toBe(75);
  });
  it("retains all matching interval indexes without double-counting targets",()=>{
    const e=assess({...base(),intervals:[{start:150,end:250},{start:100,end:200}],targets:[row("a",175),row("b",300)]});
    expect(e.findings.targets[0]?.matchingIntervalIndexes).toEqual([0,1]);
    expect(e.findings.counts).toMatchObject({inside:1,selected:2});
    expect(e.decision.score).toBe(50);
  });
  it("treats targets outside partial evidence as unknown, not unavailable",()=>{
    const e=assess({...base(),intervalState:"partial"});
    expect(e.findings.counts).toMatchObject({inside:2,outsideComplete:0,unknown:1,comparable:2});
    expect(e.decision).toMatchObject({score:100,verdict:"partial_interval_evidence"});
    expect(e.decision.confidence).toBeCloseTo(2/3);
    expect(e.impact.affected_resources).toEqual([]);
  });
  it("distinguishes a complete empty interval inventory from absent evidence",()=>{
    const e=assess({...base(),intervals:[]});
    expect(e.decision).toMatchObject({score:0,confidence:1,verdict:"targets_outside_reported_intervals"});
    expect(e.findings.counts.outsideComplete).toBe(3);
    for(const intervalState of ["partial","unavailable"]){
      expect(assessRecoveryWindowSnapshot({...base(),intervalState,intervals:[]},now)).toMatchObject({kind:"not_scored",findings:{observedInsidePercent:null,counts:{unknown:3}}});
    }
  });
  it("does not present interval membership as proof of actual restoration or authorize a restore",()=>{
    const e=assess({...base(),targets:[row("a",150)]});
    expect(e.decision).toMatchObject({score:100,verdict:"targets_inside_reported_intervals"});
    expect(e.decision.score_semantics).toContain("not restore feasibility");
    expect(e.impact.summary).toContain("actual recoverability");
    expect(e.next_actions).toHaveLength(0);
  });
  it("rejects future or reversed intervals and future targets",()=>{
    const s=base();
    for(const q of [{...s,intervals:[{start:200,end:100}]},{...s,intervals:[{start:100,end:501}]},{...s,targets:[row("a",501)]},{...s,intervalState:"unavailable"}]){
      expect(RecoveryWindowSnapshotInput.safeParse(q).success).toBe(false);
    }
  });
  it("rejects duplicate aliases, target times or interval records",()=>{
    const s=base();
    for(const q of [{...s,intervals:[s.intervals[0],s.intervals[0]]},{...s,targets:[row("a",100),row("a",200)]},{...s,targets:[row("a",100),row("b",100)]}]){
      expect(RecoveryWindowSnapshotInput.safeParse(q).success).toBe(false);
    }
  });
  it("requires the declared reported-interval basis and rejects raw backup data",()=>{
    const s=base();
    for(const q of [{...s,basis:"backup_creation_range"},{...s,targets:[]},{...s,intervals:[{start:100,end:200,backupId:"unsupported"}]},{...s,targets:[{alias:"a",at:100,endpoint:"unsupported"}]},{...s,targets:Array.from({length:25},(_,i)=>row("a"+i,100+i))}]){
      expect(RecoveryWindowSnapshotInput.safeParse(q).success).toBe(false);
    }
  });
  it("retains 24 target scenarios and all 24 matching intervals per target at the boundary",()=>{
    const intervals=Array.from({length:24},(_,i)=>({start:100+i,end:400+i}));
    const targets=Array.from({length:24},(_,i)=>row("a"+String(i).padStart(2,"0")+"x".repeat(45),200+i));
    const s={...base(),scopeAlias:"s".repeat(48),intervals,targets};
    const e=assess(s);expect(e).toEqual(assess({...s,intervals:[...intervals].reverse(),targets:[...targets].reverse()}));
    expect(e.findings.targets.every(r=>r.matchingIntervalIndexes.length===24)).toBe(true);
    expect(e.decision.score).toBe(100);
    const checked=prepareQualifiedEnvelope(RECOVERY_WINDOW_SNAPSHOT_TOOL,e,RecoveryWindowSnapshotFindings);
    if(!checked.ok)throw Error(checked.reason);
    console.info("HUGR_SUPABASE_RECOVERY_WINDOW_SNAPSHOT "+JSON.stringify({rows:24,intervals:24,inputBytes:Buffer.byteLength(JSON.stringify(s)),envelopeBytes:checked.utf8Bytes,providerCalls:0}));
    expect(RecoveryWindowSnapshotInput.safeParse({...s,intervals:[...intervals,{start:100,end:499}]}).success).toBe(false);
  });
});
