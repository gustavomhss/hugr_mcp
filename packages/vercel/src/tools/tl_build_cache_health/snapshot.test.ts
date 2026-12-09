import { describe,it,expect } from "vitest";
import { assessBuildSnapshot,BuildSnapshotInput,BuildSnapshotFindings,BUILD_SNAPSHOT_TOOL } from "./snapshot.js";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
const now=()=>new Date("2026-01-01T00:00:00Z");
type Outcome="success"|"failed"|"cancelled"|"unknown";
const row=(id:string,completedAt:number,durationMs:number|null,outcome:Outcome="success")=>({id,completedAt,durationMs,outcome});
const base=()=>({projectAlias:"project-a",comparisonKey:"same-workload",current:row("current",500,150),baseline:[row("c",300,110),row("a",100,90),row("b",200,100)],thresholdPercent:130,cacheStatus:"unknown"});
const assess=(input:unknown=base())=>{
  const r=assessBuildSnapshot(input,now);
  if(r.kind!=="validated_candidate")throw Error("expected scored comparison");
  const checked=prepareQualifiedEnvelope(BUILD_SNAPSHOT_TOOL,r.envelope,BuildSnapshotFindings);
  expect(checked.ok).toBe(true);
  return r.envelope;
};
describe("offline build duration snapshot",()=>{
  it("uses all earlier comparable builds and a robust median",()=>{
    const e=assess();
    expect(e.findings).toMatchObject({medianMs:100,currentToMedianRatio:1.5,thresholdExceeded:true,baselineFasterPercent:100,cacheStatus:"unknown"});
    expect(e.decision).toMatchObject({score:100,confidence:1,verdict:"duration_threshold_exceeded"});
    expect(e.impact.estimated_cost_usd).toBeNull();
    expect(e.onset.detected).toBe(false);
  });
  it("uses a strict threshold including an even-sized median",()=>{
    const s=base();s.baseline.push(row("d",400,101));s.current.durationMs=130;
    const e=assess(s);
    expect(e.findings.medianMs).toBe(100.5);
    expect(e.findings.thresholdExceeded).toBe(false);
    expect(assess({...base(),current:row("current",500,130)}).findings.thresholdExceeded).toBe(false);
  });
  it("does not substitute an older build for an unsuccessful current build",()=>{
    const s=base();s.current.outcome="failed";
    expect(assessBuildSnapshot(s,now)).toMatchObject({kind:"not_scored",findings:{baselineFasterPercent:null,thresholdExceeded:null,counts:{fasterBaseline:null}}});
    s.current.outcome="success";s.current.durationMs=null;
    expect(assessBuildSnapshot(s,now).kind).toBe("not_scored");
  });
  it("does not invent a score from fewer than three eligible baseline builds",()=>{
    const s=base();s.baseline[0]!.durationMs=null;
    expect(assessBuildSnapshot(s,now)).toMatchObject({kind:"not_scored",findings:{medianMs:null,baselineFasterPercent:null,counts:{assessableBaseline:2}}});
    expect(assessBuildSnapshot({...s,baseline:[]},now).kind).toBe("not_scored");
  });
  it("retains excluded observations and lowers coverage",()=>{
    const s=base();s.baseline.push(row("failed",350,2000,"failed"),row("missing",400,null));
    const e=assess(s);
    expect(e.findings.baseline).toHaveLength(5);
    expect(e.findings.medianMs).toBe(100);
    expect(e.decision.confidence).toBeCloseTo(4/6);
    expect(e.degraded).toContainEqual(expect.objectContaining({code:"partial_data"}));
  });
  it("reports ties and a genuinely faster current build without rounding tiny ratios to zero",()=>{
    const s=base();s.current.durationMs=100;
    expect(assess(s).findings.baselineFasterPercent).toBeCloseTo(33.33);
    s.current.durationMs=1;
    s.baseline=s.baseline.map(r=>({...r,durationMs:604800000}));
    const e=assess(s);
    expect(e.findings.currentToMedianRatio).toBeGreaterThan(0);
    expect(e.decision.score).toBe(0);
  });
  it("does not conflate cache context with measured build performance",()=>{
    const s=base();
    for(const cacheStatus of ["enabled","disabled","unknown"]){
      const e=assess({...s,cacheStatus});
      expect(e.findings.thresholdExceeded).toBe(true);
      expect(e.decision.rationale.join(" ")).toContain("does not establish causation");
    }
  });
  it("rejects duplicate or non-earlier baseline observations",()=>{
    const s=base();
    for(const baseline of [[...s.baseline,s.baseline[0]],[...s.baseline,s.current],[...s.baseline,row("future",501,1)]]){
      expect(BuildSnapshotInput.safeParse({...s,baseline}).success).toBe(false);
    }
  });
  it("rejects invalid durations, thresholds and arbitrary fields",()=>{
    const s=base();
    for(const input of [{...s,current:row("current",500,0)},{...s,current:row("current",500,1.2)},{...s,thresholdPercent:100},{...s,apiKey:"not supported"}]){
      expect(BuildSnapshotInput.safeParse(input).success).toBe(false);
    }
  });
  it("is deterministic and bounded at 30 baseline observations",()=>{
    const s=base(),id=(n:number)=>"b"+String(n).padStart(2,"0")+"x".repeat(45);
    const input={...s,baseline:Array.from({length:30},(_,i)=>row(id(i),100+i,100+i))};
    const a=assess(input),b=assess({...input,baseline:[...input.baseline].reverse()});
    expect(a).toEqual(b);
    expect(a.findings.counts.assessableBaseline).toBe(30);
    const checked=prepareQualifiedEnvelope(BUILD_SNAPSHOT_TOOL,a,BuildSnapshotFindings);
    if(!checked.ok)throw Error(checked.reason);
    expect(checked.utf8Bytes).toBeLessThanOrEqual(20000);
    console.info("HUGR_VERCEL_BUILD_SNAPSHOT "+JSON.stringify({rows:31,inputBytes:Buffer.byteLength(JSON.stringify(input)),envelopeBytes:checked.utf8Bytes,providerCalls:0}));
  });
});
