import { z } from "zod";
import { observationId,epochSeconds,pct,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
import { metricValue,windowShape,slotCount,isSlot,missingSlots,sum } from "../../offline/metric-math.js";

export const STATISTICS_SNAPSHOT_TOOL="aws_cloudwatch_metric_statistics_snapshot";
const bucket=z.strictObject({
  start:epochSeconds,
  sampleCount:z.number().int().min(0).max(1_000_000),
  sum:z.number().min(-1_000_000_000_000_000).max(1_000_000_000_000_000),
  minimum:metricValue.nullable(),maximum:metricValue.nullable(),
});
const validBucket=(b:z.infer<typeof bucket>)=>{
  if(!b.sampleCount)return b.sum===0&&b.minimum===null&&b.maximum===null;
  if(b.minimum===null||b.maximum===null||b.minimum>b.maximum)return false;
  if(b.sampleCount===1&&b.minimum!==b.maximum)return false;
  // At least one sample must attain each reported extremum. Allow only a
  // small relative binary64 tolerance for independently rounded aggregates.
  const n=b.sampleCount,lo=b.minimum,hi=b.maximum;
  const low=n===1?lo:lo*(n-1)+hi,high=n===1?hi:hi*(n-1)+lo;
  const tol=8*Number.EPSILON*Math.max(Math.abs(lo)*n,Math.abs(hi)*n,Math.abs(b.sum));
  return b.sum>=low-tol&&b.sum<=high+tol;
};
export const MetricStatisticsSnapshotInput=z.strictObject({
  metricAlias:observationId,unitAlias:observationId,...windowShape,
  buckets:z.array(bucket).max(60),
}).superRefine((s,ctx)=>{
  const slots=slotCount(s.windowStart,s.windowEnd,s.periodSeconds);
  if(slots===null||slots>60)ctx.addIssue({code:"custom",message:"Expected grid must contain 1–60 equal-duration slots"});
  if(new Set(s.buckets.map(b=>b.start)).size!==s.buckets.length)ctx.addIssue({code:"custom",message:"Duplicate bucket start"});
  for(const b of s.buckets)if(!isSlot(b.start,s.windowStart,s.windowEnd,s.periodSeconds)||!validBucket(b))
    ctx.addIssue({code:"custom",message:"Misaligned bucket or inconsistent aggregate statistics"});
});
const count=z.number().int().nonnegative();
export const MetricStatisticsSnapshotFindings=z.strictObject({
  unitAlias:observationId,periodSeconds:windowShape.periodSeconds,
  buckets:z.array(bucket).max(60),missingStarts:z.array(epochSeconds).max(60),
  counts:z.strictObject({expected:count,observed:count,missing:count,nonempty:count,empty:count,samples:count}),
  observedSum:z.number().nullable(),weightedMean:z.number().nullable(),
  observedMinimum:metricValue.nullable(),observedMaximum:metricValue.nullable(),
  coveragePercent:z.number().min(0).max(100),
});
type Findings=z.infer<typeof MetricStatisticsSnapshotFindings>;

/** Recombine the supplied aggregates of non-overlapping equal-duration
 * slots. Use sum(sample sums) / sum(sample counts), not mean(bucket means).
 * Absent slots are unknown, not zero-valued metrics.
 */
export function assessMetricStatisticsSnapshot(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
  const s=MetricStatisticsSnapshotInput.parse(raw);
  const buckets=[...s.buckets].sort((a,b)=>a.start-b.start);
  const expected=slotCount(s.windowStart,s.windowEnd,s.periodSeconds)!;
  const observed=buckets.length;
  const missingStarts=missingSlots(s.windowStart,s.windowEnd,s.periodSeconds,new Set(buckets.map(b=>b.start)));
  const nonempty=buckets.filter(b=>b.sampleCount>0);
  const samples=nonempty.reduce((n,b)=>n+b.sampleCount,0);
  const observedSum=samples?sum(nonempty.map(b=>b.sum)):null;
  const counts={expected,observed,missing:missingStarts.length,nonempty:nonempty.length,empty:observed-nonempty.length,samples};
  const findings=MetricStatisticsSnapshotFindings.parse({
    unitAlias:s.unitAlias,periodSeconds:s.periodSeconds,buckets,missingStarts,counts,
    observedSum,weightedMean:observedSum===null?null:observedSum/samples,
    observedMinimum:samples?Math.min(...nonempty.map(b=>b.minimum!)):null,
    observedMaximum:samples?Math.max(...nonempty.map(b=>b.maximum!)):null,
    coveragePercent:pct(observed,expected),
  });
  if(!observed)return {kind:"not_scored",reason:"insufficient_evidence",findings};
  const coverage=observed/expected;
  return snapshotReport({
    tool:STATISTICS_SNAPSHOT_TOOL,scope:{metric:s.metricAlias,window_start:s.windowStart,window_end:s.windowEnd,source:"operator-supplied metric aggregate buckets"},
    decision:{verdict:counts.missing?"partial_metric_window":samples?"observed_statistics_available":"no_samples_in_observed_window",
      headline:observed+" / "+expected+" slots observed; "+samples+" supplied samples.",
      score:findings.coveragePercent,score_semantics:"Observed / expected time slots (%); not metric health.",
      confidence:coverage,counts,
      rationale:["Weighted mean uses aggregate sum / sample count. Extrema use reported minima/maxima. Missing slots are not zero. Empty measured slots contain no samples."]},
    sources:[{source:"supplied_metric_aggregates",status:counts.missing?"degraded":"ok",records:observed}],
    degraded:counts.missing?[{source:"supplied_metric_aggregates",code:"partial_data",reason:"Expected slots lack aggregate observations.",impact:"Statistics cover only observed samples.",confidence_penalty:1-coverage}]:[],
    affected:[],impact:"Descriptive metric statistics only; no operational impact or health determination.",
    skillPath:"packages/aws-cloudwatch/src/tools/tl_get_metric_statistics/MIGRATION.md",
    rules:["Use one metric, unit and non-overlapping period grid.","Do not fill missing buckets with zero or average averages without sample weights.","No provider queries or changes."],
    findings,nextAction:counts.missing?{action:"Obtain the missing aggregate observations.",why:"The supplied statistics do not cover every expected slot."}:undefined,
  },now);
}
