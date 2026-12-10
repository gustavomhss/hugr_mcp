import { describe,it,expect } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { assessAssignmentBurdenSnapshot,AssignmentBurdenSnapshotInput,AssignmentBurdenSnapshotFindings,ASSIGNMENT_BURDEN_SNAPSHOT_TOOL } from "./snapshot.js";
const now=()=>new Date("2026-01-01T00:00:00Z");
const row=(alias:string,assignedMinutes:number|null)=>({alias,assignedMinutes});
const base=()=>({scopeAlias:"sample",windowStart:100,windowEnd:60100,basis:"unique_assigned_minutes",selectionState:"complete",reviewMultiplier:2,
  members:[row("e",300),row("a",50),row("b",100),row("c",100),row("d",200)]});
const assess=(raw:unknown=base())=>{
  const r=assessAssignmentBurdenSnapshot(raw,now);if(r.kind!=="validated_candidate")throw Error("expected scored report");
  expect(prepareQualifiedEnvelope(ASSIGNMENT_BURDEN_SNAPSHOT_TOOL,r.envelope,AssignmentBurdenSnapshotFindings).ok).toBe(true);
  return r.envelope;
};
describe("offline anonymous aggregate assignment distribution",()=>{
  it("computes an observed median and uses a strict multiplier threshold",()=>{
    const e=assess();
    expect(e.findings).toMatchObject({observedMeanMinutes:150,observedMedianMinutes:100,observedThresholdMinutes:200,reviewSharePercent:20});
    expect(e.findings.members.map(r=>r.check)).toEqual(["within_review_threshold","within_review_threshold","within_review_threshold","within_review_threshold","above_review_threshold"]);
    expect(e.decision).toMatchObject({score:20,confidence:1,verdict:"observed_assignment_outliers"});
  });
  it("preserves the exact half-minute median for an even known population",()=>{
    const e=assess({...base(),members:[row("a",0),row("b",1),row("c",2),row("d",3),row("e",5),row("f",6)]});
    expect(e.findings).toMatchObject({observedMedianMinutes:2.5,observedThresholdMinutes:5,counts:{aboveThreshold:1}});
    expect(e.impact.affected_resources).toEqual(["f"]);
  });
  it("includes measured zero minutes and excludes unknown totals",()=>{
    const s=base();s.members=[row("a",0),row("b",100),row("c",100),row("d",200),row("e",300),row("f",null)];
    const e=assess(s);
    expect(e.findings).toMatchObject({observedMedianMinutes:100,counts:{selected:6,known:5,unknown:1,aboveThreshold:1}});
    expect(e.findings.members[5]?.check).toBe("unknown");
    expect(e.decision.confidence).toBeCloseTo(5/6);
  });
  it("requires both five known observations and at least 80 percent selected coverage",()=>{
    const s=base();
    for(const members of [[row("a",1),row("b",1),row("c",1),row("d",1),row("e",null)],[...s.members,row("f",null),row("g",null)]]){
      expect(assessAssignmentBurdenSnapshot({...s,members},now)).toMatchObject({kind:"not_scored",findings:{comparisonState:"insufficient_coverage",reviewSharePercent:null}});
    }
    const e=assess({...s,members:[...s.members,row("f",100),row("g",100),row("h",100),row("i",null),row("j",null)]});
    expect(e.decision.confidence).toBe(0.8);
  });
  it("refuses a ratio-style comparison at a zero median",()=>{
    const members=[row("a",0),row("b",0),row("c",0),row("d",100),row("e",300)];
    expect(assessAssignmentBurdenSnapshot({...base(),members},now)).toMatchObject({kind:"not_scored",findings:{comparisonState:"zero_median",observedMedianMinutes:0,observedThresholdMinutes:null,reviewSharePercent:null}});
  });
  it("supports an explicit alternative multiplier without claiming actual workload",()=>{
    const e=assess({...base(),reviewMultiplier:3});
    expect(e.decision).toMatchObject({score:0,verdict:"observed_no_assignment_outliers"});
    expect(e.impact.summary).toContain("actual work");
  });
  it("marks a partial selection even when all its values are observed",()=>{
    const e=assess({...base(),selectionState:"partial"});
    expect(e.decision).toMatchObject({confidence:1,verdict:"partial_assignment_comparison"});
    expect(e.degraded).toHaveLength(1);
  });
  it("rejects invalid window boundaries and totals beyond the window",()=>{
    const s=base();
    for(const q of [{...s,windowEnd:100},{...s,windowEnd:60101},{...s,windowEnd:100+527041*60},{...s,members:[...s.members,row("f",1001)]},{...s,members:[...s.members,row("f",1.5)]}]){
      expect(AssignmentBurdenSnapshotInput.safeParse(q).success).toBe(false);
    }
  });
  it("rejects identity or schedule fields, duplicate aliases and unbounded observations",()=>{
    const s=base();
    for(const q of [{...s,basis:"sum_overlapping_shifts"},{...s,reviewMultiplier:1},{...s,members:[...s.members,s.members[0]]},{...s,members:s.members.slice(0,4)},{...s,members:[{...s.members[0],userEmail:"unsupported"},...s.members.slice(1)]},{...s,members:Array.from({length:33},(_,i)=>row("a"+i,10))}]){
      expect(AssignmentBurdenSnapshotInput.safeParse(q).success).toBe(false);
    }
  });
  it("retains all 32 bounded aliases and canonical deterministic evidence",()=>{
    const members=Array.from({length:32},(_,i)=>row("a"+String(i).padStart(2,"0")+"x".repeat(45),i<17?100:527040));
    const s={...base(),scopeAlias:"s".repeat(48),windowEnd:100+527040*60,members};
    const e=assess(s);expect(e).toEqual(assess({...s,members:[...members].reverse()}));
    expect(e.findings.members).toHaveLength(32);expect(e.findings.counts.aboveThreshold).toBe(15);
    const checked=prepareQualifiedEnvelope(ASSIGNMENT_BURDEN_SNAPSHOT_TOOL,e,AssignmentBurdenSnapshotFindings);
    if(!checked.ok)throw Error(checked.reason);
    console.info("HUGR_PD_ASSIGNMENT_SNAPSHOT "+JSON.stringify({rows:32,inputBytes:Buffer.byteLength(JSON.stringify(s)),envelopeBytes:checked.utf8Bytes,providerCalls:0}));
  });
});
