import { z } from "zod";
import { observationId,epochSeconds,pct,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
import { metricValue,periodSeconds,slotCount,isSlot,missingSlots,mean,sampleDeviation } from "../../offline/metric-math.js";

export const DEVIATION_SNAPSHOT_TOOL="aws_cloudwatch_metric_deviation_snapshot";
const point=z.strictObject({start:epochSeconds,value:metricValue});
const threshold=z.number().min(1).max(10);
export const MetricDeviationSnapshotInput=z.strictObject({
  metricAlias:observationId,unitAlias:observationId,comparisonKey:observationId,
  statistic:z.enum(["bucket_average","bucket_sum","bucket_minimum","bucket_maximum"]),
  baselineStart:epochSeconds,recentStart:epochSeconds,windowEnd:epochSeconds,periodSeconds,
  deviationThreshold:threshold,
  points:z.array(point).max(90),
}).superRefine((s,ctx)=>{
  const b=slotCount(s.baselineStart,s.recentStart,s.periodSeconds),r=slotCount(s.recentStart,s.windowEnd,s.periodSeconds);
  if(b===null||r===null||b<5||b>60||r<2||r>30)
    ctx.addIssue({code:"custom",message:"Require aligned adjacent baseline (5–60 slots) and recent (2–30 slots) windows"});
  if(new Set(s.points.map(p=>p.start)).size!==s.points.length||s.points.some(p=>!isSlot(p.start,s.baselineStart,s.windowEnd,s.periodSeconds)))
    ctx.addIssue({code:"custom",message:"Duplicate or misaligned metric point"});
});
const count=z.number().int().nonnegative();
const nullableNumber=z.number().nullable();
export const MetricDeviationSnapshotFindings=z.strictObject({
  unitAlias:observationId,comparisonKey:observationId,statistic:MetricDeviationSnapshotInput.shape.statistic,periodSeconds,
  deviationThreshold:threshold,points:z.array(point).max(90),
  baselineMissingStarts:z.array(epochSeconds).max(60),recentMissingStarts:z.array(epochSeconds).max(30),
  counts:z.strictObject({baselineExpected:count,baselineObserved:count,recentExpected:count,recentObserved:count,outsideBand:count.nullable()}),
  baselineMean:nullableNumber,baselineSampleDeviation:nullableNumber,recentMean:nullableNumber,
  meanDifference:nullableNumber,meanZ:nullableNumber,
  comparisonState:z.enum(["comparable","insufficient_coverage","flat_baseline","numerical_limit"]),
  recentMeanDirection:z.enum(["above_band","below_band","within_band"]).nullable(),
  outsideBandStarts:z.array(epochSeconds).max(30).nullable(),
  outsideBandPercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof MetricDeviationSnapshotFindings>;

/** Descriptive comparison of comparable equal-duration bucket statistics.
 * Not a calibrated statistical test, forecast, or diagnosis of incident cause.
 */
export function assessMetricDeviationSnapshot(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
  const s=MetricDeviationSnapshotInput.parse(raw);
  const points=[...s.points].sort((a,b)=>a.start-b.start);
  const baseline=points.filter(p=>p.start<s.recentStart),recent=points.filter(p=>p.start>=s.recentStart);
  const baselineExpected=slotCount(s.baselineStart,s.recentStart,s.periodSeconds)!;
  const recentExpected=slotCount(s.recentStart,s.windowEnd,s.periodSeconds)!;
  const baselineObserved=baseline.length,recentObserved=recent.length;
  const baselineMissingStarts=missingSlots(s.baselineStart,s.recentStart,s.periodSeconds,new Set(baseline.map(p=>p.start)));
  const recentMissingStarts=missingSlots(s.recentStart,s.windowEnd,s.periodSeconds,new Set(recent.map(p=>p.start)));
  const baselineMean=mean(baseline.map(p=>p.value)),recentMean=mean(recent.map(p=>p.value));
  const baselineSampleDeviation=baselineMean===null?null:sampleDeviation(baseline.map(p=>p.value),baselineMean);
  const meanDifference=baselineMean===null||recentMean===null?null:recentMean-baselineMean;
  let comparisonState:Findings["comparisonState"]="insufficient_coverage";
  let meanZ:number|null=null,recentMeanDirection:Findings["recentMeanDirection"]=null,outsideBandStarts:number[]|null=null;
  if(baselineObserved>=5&&recentObserved>=2&&baselineObserved*5>=baselineExpected*4&&recentObserved*5>=recentExpected*4){
    const sd=baselineSampleDeviation!;
    if(baseline.every(p=>p.value===baseline[0]!.value))comparisonState="flat_baseline";
    else if(sd<=0||!Number.isFinite(sd))comparisonState="numerical_limit";
    else{
      const zscore=meanDifference!/sd;
      const band=s.deviationThreshold*sd;
      if(!Number.isFinite(zscore)||!Number.isFinite(band))comparisonState="numerical_limit";
      else{
        comparisonState="comparable";meanZ=zscore;
        recentMeanDirection=meanDifference!>band?"above_band":meanDifference!< -band?"below_band":"within_band";
        outsideBandStarts=recent.filter(p=>Math.abs(p.value-baselineMean!)>band).map(p=>p.start);
      }
    }
  }
  const counts={baselineExpected,baselineObserved,recentExpected,recentObserved,outsideBand:outsideBandStarts?.length??null};
  const findings=MetricDeviationSnapshotFindings.parse({
    unitAlias:s.unitAlias,comparisonKey:s.comparisonKey,statistic:s.statistic,periodSeconds:s.periodSeconds,
    deviationThreshold:s.deviationThreshold,points,baselineMissingStarts,recentMissingStarts,counts,
    baselineMean,baselineSampleDeviation,recentMean,meanDifference,meanZ,comparisonState,recentMeanDirection,
    outsideBandStarts,outsideBandPercent:outsideBandStarts===null?null:pct(outsideBandStarts.length,recentObserved),
  });
  if(findings.outsideBandPercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
  const coverage=Math.min(baselineObserved/baselineExpected,recentObserved/recentExpected);
  const partial=baselineMissingStarts.length+recentMissingStarts.length>0;
  const anyOutside=outsideBandStarts!.length>0;
  return snapshotReport({
    tool:DEVIATION_SNAPSHOT_TOOL,scope:{metric:s.metricAlias,baseline_start:s.baselineStart,recent_start:s.recentStart,window_end:s.windowEnd,source:"operator-supplied comparable bucket statistics"},
    decision:{verdict:recentMeanDirection==="above_band"||recentMeanDirection==="below_band"?"recent_mean_outside_band":anyOutside?"recent_points_outside_band":"observed_points_within_band",
      headline:outsideBandStarts!.length+" / "+recentObserved+" recent observations outside the supplied baseline-deviation band.",
      score:findings.outsideBandPercent,score_semantics:"Outside-band / observed recent buckets (%); not anomaly probability.",
      confidence:coverage,counts:{...counts,outsideBand:outsideBandStarts!.length},
      rationale:["Equal-duration bucket values are weighted equally, not as individual raw samples. Band uses baseline sample deviation; no significance or causal claim. Coverage is the smaller window coverage."]},
    sources:[{source:"baseline_buckets",status:baselineMissingStarts.length?"degraded":"ok",records:baselineObserved},{source:"recent_buckets",status:recentMissingStarts.length?"degraded":"ok",records:recentObserved}],
    degraded:partial?[{source:"supplied_metric_windows",code:"partial_data",reason:"One or both windows lack some expected observations.",impact:"Comparison is limited to observed buckets.",confidence_penalty:1-coverage}]:[],
    affected:[],impact:"Descriptive deviation from a supplied historical band only; no incident, forecast or health claim.",
    skillPath:"packages/aws-cloudwatch/src/tools/tl_metric_anomaly_check/MIGRATION.md",
    rules:["Use the same metric, unit, statistic, duration and workload basis.","Require at least five baseline and two recent observations, and 80% coverage in each window.","Flat baseline or unrepresentable deviation does not establish normality."],
    findings,nextAction:anyOutside||partial?{action:"Review supplied deviations and missing observations in operational context.",why:"The historical band is a descriptive reference, not evidence of cause."}:undefined,
  },now);
}
