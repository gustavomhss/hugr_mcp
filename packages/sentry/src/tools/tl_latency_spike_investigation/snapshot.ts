// Descriptive comparison of supplied latency quantiles, not query execution.
import { z } from "zod";
import { observationId,epochSeconds,sourceState,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const LATENCY_SNAPSHOT_TOOL="sentry_latency_quantile_snapshot";
const ms=z.number().int().min(0).max(86_400_000);
const count=z.number().int().min(0).max(1_000_000_000);
const observation=z.strictObject({state:sourceState,sampleCount:count.nullable(),quantileMs:ms.nullable()}).superRefine((r,ctx)=>{
  const valid=r.state==="unavailable"?r.sampleCount===null&&r.quantileMs===null:
    r.sampleCount!==null&&(r.sampleCount===0?r.quantileMs===null:r.quantileMs!==null);
  if(!valid)ctx.addIssue({code:"custom",message:"Invalid quantile/count observation"});
});
const pair=z.strictObject({alias:observationId,baseline:observation,recent:observation});
export const LatencySnapshotInput=z.strictObject({
  scopeAlias:observationId,comparisonKey:observationId,quantile:z.enum(["p50","p95","p99"]),
  selectionState:z.enum(["complete","partial"]),
  baselineStart:epochSeconds,baselineEnd:epochSeconds,recentStart:epochSeconds,recentEnd:epochSeconds,
  minimumSamples:count.min(1),increaseThresholdPercent:z.number().int().min(1).max(1000),
  rows:z.array(pair).min(1).max(24),
}).superRefine((s,ctx)=>{
  if(s.baselineStart>=s.baselineEnd||s.baselineEnd>s.recentStart||s.recentStart>=s.recentEnd||s.baselineEnd-s.baselineStart!==s.recentEnd-s.recentStart)
    ctx.addIssue({code:"custom",message:"Require ordered equal-duration non-overlapping windows"});
  if(new Set(s.rows.map(r=>r.alias)).size!==s.rows.length)ctx.addIssue({code:"custom",message:"Duplicate observation alias"});
});
const check=z.enum(["incomplete_observations","insufficient_samples","zero_baseline","increase_at_threshold","below_increase_threshold"]);
export const LatencySnapshotFindings=z.strictObject({
  comparisonKey:observationId,quantile:LatencySnapshotInput.shape.quantile,selectionState:LatencySnapshotInput.shape.selectionState,
  minimumSamples:LatencySnapshotInput.shape.minimumSamples,increaseThresholdPercent:LatencySnapshotInput.shape.increaseThresholdPercent,
  rows:z.array(pair.extend({
    check,deltaMs:z.number().int().min(-86_400_000).max(86_400_000).nullable(),
    relativeIncreasePercent:z.number().min(-100).max(8_640_000_000).nullable(),
  })).max(24),
  counts:z.strictObject({selected:count,comparable:count,incomplete:count,insufficientSamples:count,zeroBaseline:count,increaseAtThreshold:count,belowThreshold:count}),
  increaseSharePercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof LatencySnapshotFindings>;
type Row=Findings["rows"][number];
export function assessLatencySnapshot(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
  const s=LatencySnapshotInput.parse(raw);
  const rows=s.rows.map<Row>(r=>{
    const b=r.baseline,c=r.recent,unscored={...r,deltaMs:null,relativeIncreasePercent:null};
    if(b.state!=="complete"||c.state!=="complete")return {...unscored,check:"incomplete_observations"};
    if(b.sampleCount===null||c.sampleCount===null||b.sampleCount<s.minimumSamples||c.sampleCount<s.minimumSamples||b.quantileMs===null||c.quantileMs===null)
      return {...unscored,check:"insufficient_samples"};
    const deltaMs=c.quantileMs-b.quantileMs;
    if(b.quantileMs===0)return {...unscored,deltaMs,check:"zero_baseline"};
    // Bounded integer products are exactly representable in Number.
    const hit=deltaMs*100>=s.increaseThresholdPercent*b.quantileMs;
    const relativeIncreasePercent=Math.round(deltaMs*10_000/b.quantileMs)/100;
    return {...r,deltaMs,relativeIncreasePercent:relativeIncreasePercent===0?0:relativeIncreasePercent,check:hit?"increase_at_threshold":"below_increase_threshold"};
  }).sort((a,b)=>compare(a.alias,b.alias));
  const selected=rows.length,incomplete=rows.filter(r=>r.check==="incomplete_observations").length;
  const insufficientSamples=rows.filter(r=>r.check==="insufficient_samples").length,zeroBaseline=rows.filter(r=>r.check==="zero_baseline").length;
  const comparable=selected-incomplete-insufficientSamples-zeroBaseline;
  const increaseAtThreshold=rows.filter(r=>r.check==="increase_at_threshold").length;
  const counts={selected,comparable,incomplete,insufficientSamples,zeroBaseline,increaseAtThreshold,belowThreshold:comparable-increaseAtThreshold};
  const findings=LatencySnapshotFindings.parse({
    comparisonKey:s.comparisonKey,quantile:s.quantile,selectionState:s.selectionState,
    minimumSamples:s.minimumSamples,increaseThresholdPercent:s.increaseThresholdPercent,rows,counts,
    increaseSharePercent:comparable?pct(increaseAtThreshold,comparable):null,
  });
  if(findings.increaseSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
  const coverage=comparable/selected,partial=s.selectionState!=="complete"||comparable!==selected;
  const affected=rows.filter(r=>r.check==="increase_at_threshold").map(r=>r.alias);
  return snapshotReport({
    tool:LATENCY_SNAPSHOT_TOOL,scope:{scope:s.scopeAlias,baseline_start:s.baselineStart,baseline_end:s.baselineEnd,recent_start:s.recentStart,recent_end:s.recentEnd,source:"supplied normalized latency quantiles"},
    decision:{verdict:partial?"partial_quantile_comparison":affected.length?"observed_quantile_increase":"observed_below_increase_threshold",
      headline:increaseAtThreshold+" / "+comparable+" comparable selected quantile pairs meet the supplied increase threshold.",
      score:findings.increaseSharePercent,score_semantics:"At or above increase threshold / comparable selected pairs (%); not statistical significance or root cause.",
      confidence:coverage,counts,rationale:["Compare the same supplied quantile and counting basis in equal-duration windows. Zero baseline, insufficient samples and incomplete observations do not enter the relative comparison. Classification precedes display rounding."]},
    sources:[{source:"supplied_quantile_pairs",status:partial?"degraded":"ok",records:selected}],
    degraded:partial?[{source:"supplied_quantile_pairs",code:"partial_data",reason:"Incomplete selection or unscorable quantile pairs.",impact:"No extrapolation beyond comparable observations.",confidence_penalty:1-coverage}]:[],
    affected,impact:"Descriptive supplied quantile changes only; no cause, statistical significance, fleet percentile or runtime health assertion.",
    skillPath:"packages/sentry/src/tools/tl_latency_spike_investigation/MIGRATION.md",
    rules:["Use the same quantile, sampling method, measurement unit and workload definition across each pair.","Do not average percentiles across groups or infer missing samples.","No queries, logs, actual service discovery or provider changes."],
    findings,nextAction:partial||affected.length?{action:"Review the supplied quantile evidence and measurement comparability.",why:"A descriptive change alone does not establish its cause."}:undefined,
  },now);
}
