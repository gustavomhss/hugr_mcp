import { describe,it,expect } from "vitest";
import { assessMetricStatisticsSnapshot,MetricStatisticsSnapshotInput,MetricStatisticsSnapshotFindings,STATISTICS_SNAPSHOT_TOOL } from "./snapshot.js";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
const now=()=>new Date("2026-01-01T00:00:00Z");
const row=(start:number,sampleCount:number,sum:number,minimum:number|null,maximum:number|null)=>({start,sampleCount,sum,minimum,maximum});
const base=()=>({metricAlias:"metric",unitAlias:"milliseconds",windowStart:100,windowEnd:400,periodSeconds:100,buckets:[
  row(200,3,90,20,40),row(100,1,10,10,10),row(300,0,0,null,null),
]});
const assess=(input:unknown=base())=>{
  const r=assessMetricStatisticsSnapshot(input,now);
  if(r.kind!=="validated_candidate")throw Error("expected observed statistics");
  expect(prepareQualifiedEnvelope(STATISTICS_SNAPSHOT_TOOL,r.envelope,MetricStatisticsSnapshotFindings).ok).toBe(true);
  return r.envelope;
};
describe("offline aggregate metric statistics",()=>{
  it("uses sum / sample count instead of an unweighted average of bucket means",()=>{
    const e=assess();expect(e.findings).toMatchObject({observedSum:100,weightedMean:25,observedMinimum:10,observedMaximum:40,coveragePercent:100,
      counts:{expected:3,observed:3,missing:0,nonempty:2,empty:1,samples:4}});
    expect(e.decision).toMatchObject({score:100,confidence:1,verdict:"observed_statistics_available"});
  });
  it("preserves missing periods separately from measured empty periods",()=>{
    const s=base();s.buckets=s.buckets.filter(r=>r.start!==200);
    const e=assess(s);
    expect(e.findings).toMatchObject({weightedMean:10,observedMinimum:10,observedMaximum:10,missingStarts:[200],counts:{expected:3,observed:2,missing:1,nonempty:1,empty:1,samples:1}});
    expect(e.decision).toMatchObject({score:66.67,verdict:"partial_metric_window"});
    expect(e.decision.confidence).toBeCloseTo(2/3);
  });
  it("returns null statistics when every observed bucket is measured empty",()=>{
    const s=base();s.buckets=[100,200,300].map(at=>row(at,0,0,null,null));
    expect(assess(s)).toMatchObject({decision:{score:100,verdict:"no_samples_in_observed_window"},findings:{observedSum:null,weightedMean:null,observedMinimum:null,observedMaximum:null}});
  });
  it("retains a genuinely measured zero value",()=>{
    const s=base();s.buckets=[row(100,1,0,0,0)];
    expect(assess(s).findings).toMatchObject({observedSum:0,weightedMean:0,observedMinimum:0,observedMaximum:0,counts:{samples:1,missing:2}});
  });
  it("does not score an unobserved window",()=>{
    expect(assessMetricStatisticsSnapshot({...base(),buckets:[]},now)).toMatchObject({kind:"not_scored",findings:{observedSum:null,weightedMean:null,missingStarts:[100,200,300],coveragePercent:0}});
  });
  it("supports signed statistics and compensated cancellation",()=>{
    const s=base();s.buckets=[row(100,1_000_000,1e15,1e9,1e9),row(200,1,0.01,0.01,0.01),row(300,1_000_000,-1e15,-1e9,-1e9)];
    const e=assess(s);
    expect(e.findings.observedSum).toBeCloseTo(0.01,12);
    expect(e.findings.weightedMean).toBeCloseTo(0.01/2_000_001,15);
    expect(e.findings.observedMinimum).toBe(-1e9);expect(e.findings.observedMaximum).toBe(1e9);
  });
  it("rejects inconsistent empty, single-sample or extrema aggregate claims",()=>{
    const s=base();
    for(const b of [row(100,0,1,null,null),row(100,0,0,0,0),row(100,1,5,0,10),row(100,2,5,0,10),row(100,2,21,10,0),row(100,2,20,null,10),row(100,3,31,0,10)]){
      expect(MetricStatisticsSnapshotInput.safeParse({...s,buckets:[b]}).success).toBe(false);
    }
    expect(MetricStatisticsSnapshotInput.safeParse({...s,buckets:[row(100,3,0.3,0.1,0.1)]}).success).toBe(true);
  });
  it("rejects duplicate, misaligned and out-of-window observations",()=>{
    const s=base();
    for(const buckets of [[s.buckets[0],s.buckets[0]],[row(99,1,1,1,1)],[row(101,1,1,1,1)],[row(400,1,1,1,1)]]){
      expect(MetricStatisticsSnapshotInput.safeParse({...s,buckets}).success).toBe(false);
    }
  });
  it("rejects invalid grids, non-finite values and extra provider fields",()=>{
    const s=base();
    for(const q of [{...s,windowEnd:100},{...s,windowEnd:401},{...s,periodSeconds:0},{...s,windowEnd:6200},{...s,buckets:[row(100,1,Infinity,1,1)]},{...s,region:"not_supported"}]){
      expect(MetricStatisticsSnapshotInput.safeParse(q).success).toBe(false);
    }
  });
  it("normalizes ordering and retains all sixty supported aggregate slots",()=>{
    const s={...base(),windowStart:100,windowEnd:6100,buckets:Array.from({length:60},(_,i)=>row(100+i*100,1_000_000,1e15,1e9,1e9))};
    const a=assess(s),b=assess({...s,buckets:[...s.buckets].reverse()});
    expect(a).toEqual(b);
    expect(a.findings.counts).toMatchObject({observed:60,samples:60_000_000});
    expect(a.findings.weightedMean).toBe(1e9);
    const checked=prepareQualifiedEnvelope(STATISTICS_SNAPSHOT_TOOL,a,MetricStatisticsSnapshotFindings);
    if(!checked.ok)throw Error(checked.reason);
    console.info("HUGR_CW_STATISTICS_SNAPSHOT "+JSON.stringify({slots:60,inputBytes:Buffer.byteLength(JSON.stringify(s)),envelopeBytes:checked.utf8Bytes,providerCalls:0}));
  });
});
