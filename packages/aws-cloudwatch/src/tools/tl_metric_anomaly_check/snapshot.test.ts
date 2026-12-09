import { describe,it,expect } from "vitest";
import { assessMetricDeviationSnapshot,MetricDeviationSnapshotInput,MetricDeviationSnapshotFindings,DEVIATION_SNAPSHOT_TOOL } from "./snapshot.js";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
const now=()=>new Date("2026-01-01T00:00:00Z");
const point=(start:number,value:number)=>({start,value});
const base=()=>({metricAlias:"metric",unitAlias:"count",comparisonKey:"same-workload",statistic:"bucket_average",
  baselineStart:100,recentStart:600,windowEnd:800,periodSeconds:100,deviationThreshold:2,
  points:[8,9,10,11,12,20,10].map((v,i)=>point(100+i*100,v)),
});
const assess=(input:unknown=base())=>{
  const r=assessMetricDeviationSnapshot(input,now);
  if(r.kind!=="validated_candidate")throw Error("expected comparable observations");
  expect(prepareQualifiedEnvelope(DEVIATION_SNAPSHOT_TOOL,r.envelope,MetricDeviationSnapshotFindings).ok).toBe(true);
  return r.envelope;
};
describe("offline comparable metric deviation",()=>{
  it("compares the recent mean and individual recent points against sample deviation",()=>{
    const e=assess();
    expect(e.findings).toMatchObject({baselineMean:10,recentMean:15,meanDifference:5,recentMeanDirection:"above_band",outsideBandStarts:[600],outsideBandPercent:50,comparisonState:"comparable"});
    expect(e.findings.baselineSampleDeviation).toBeCloseTo(Math.sqrt(2.5),12);
    expect(e.findings.meanZ).toBeCloseTo(5/Math.sqrt(2.5),12);
    expect(e.decision).toMatchObject({score:50,confidence:1,verdict:"recent_mean_outside_band"});
  });
  it("detects excursions even when opposing values cancel in the recent mean",()=>{
    const s=base();s.points[5]!.value=20;s.points[6]!.value=0;
    const e=assess(s);expect(e.findings).toMatchObject({recentMean:10,recentMeanDirection:"within_band",outsideBandStarts:[600,700],outsideBandPercent:100});
    expect(e.decision.verdict).toBe("recent_points_outside_band");
  });
  it("retains below-band mean direction and observed normal-band comparisons",()=>{
    const s=base();s.points[5]!.value=0;s.points[6]!.value=2;
    expect(assess(s).findings.recentMeanDirection).toBe("below_band");
    s.points[5]!.value=9;s.points[6]!.value=11;
    expect(assess(s).decision).toMatchObject({score:0,verdict:"observed_points_within_band"});
  });
  it("requires both minimum observation count and 80 percent coverage in each window",()=>{
    const s=base();
    for(const points of [s.points.filter(p=>p.start!==100),s.points.filter(p=>p.start!==700),s.points.filter(p=>p.start<600),[]]){
      expect(assessMetricDeviationSnapshot({...s,points},now)).toMatchObject({kind:"not_scored",findings:{comparisonState:"insufficient_coverage",meanZ:null,outsideBandPercent:null}});
    }
  });
  it("retains missing starts and minimum window coverage without zero fill",()=>{
    const s={...base(),recentStart:1100,windowEnd:1600,points:[
      ...Array.from({length:8},(_,i)=>point(100+i*100,8+i%5)),
      ...Array.from({length:4},(_,i)=>point(1100+i*100,20)),
    ]};
    const e=assess(s);expect(e.findings.baselineMissingStarts).toEqual([900,1000]);expect(e.findings.recentMissingStarts).toEqual([1500]);
    expect(e.decision.confidence).toBe(0.8);expect(e.degraded).toHaveLength(1);
    expect(e.findings.recentMean).toBe(20);
  });
  it("does not label a flat baseline normal, whether the recent values change or not",()=>{
    const s=base();
    for(const recentValue of [0.1,0.2]){
      const q={...s,points:s.points.map(p=>({...p,value:p.start<600?0.1:recentValue}))};
      const r=assessMetricDeviationSnapshot(q,now);
      expect(r).toMatchObject({kind:"not_scored",findings:{baselineSampleDeviation:0,comparisonState:"flat_baseline",meanZ:null,outsideBandPercent:null}});
    }
  });
  it("rejects a numerically unrepresentable standardized deviation rather than a false normal result",()=>{
    const s=base(),v=Number.MIN_VALUE;
    const q={...s,points:s.points.map((p,i)=>({...p,value:i<5?(i%2?v:0):1e9}))};
    expect(assessMetricDeviationSnapshot(q,now)).toMatchObject({kind:"not_scored",findings:{comparisonState:"numerical_limit",meanZ:null}});
  });
  it("rejects overlapping, reversed, misaligned and oversized windows",()=>{
    const s=base();
    for(const q of [{...s,recentStart:100},{...s,recentStart:601},{...s,windowEnd:600},{...s,baselineStart:200},{...s,windowEnd:3700},{...s,periodSeconds:0}]){
      expect(MetricDeviationSnapshotInput.safeParse(q).success).toBe(false);
    }
  });
  it("rejects duplicate or misplaced points and unsupported statistics or provider fields",()=>{
    const s=base();
    for(const q of [{...s,points:[s.points[0],s.points[0]]},{...s,points:[point(101,1)]},{...s,points:[point(800,1)]},{...s,statistic:"mixed"},{...s,deviationThreshold:0},{...s,token:"not_supported"}]){
      expect(MetricDeviationSnapshotInput.safeParse(q).success).toBe(false);
    }
  });
  it("normalizes ordering and retains all ninety supported observations",()=>{
    const s={...base(),recentStart:6100,windowEnd:9100,points:Array.from({length:90},(_,i)=>point(100+i*100,i<60?i%7:100))};
    const a=assess(s),b=assess({...s,points:[...s.points].reverse()});
    expect(a).toEqual(b);expect(a.findings.counts).toMatchObject({baselineObserved:60,recentObserved:30,outsideBand:30});
    expect(a.findings.points).toHaveLength(90);
    const checked=prepareQualifiedEnvelope(DEVIATION_SNAPSHOT_TOOL,a,MetricDeviationSnapshotFindings);
    if(!checked.ok)throw Error(checked.reason);
    console.info("HUGR_CW_DEVIATION_SNAPSHOT "+JSON.stringify({slots:90,inputBytes:Buffer.byteLength(JSON.stringify(s)),envelopeBytes:checked.utf8Bytes,providerCalls:0}));
  });
});
