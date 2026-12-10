// Deterministic descriptive comparison of supplied counts; no provider access.
import { z } from "zod";
import { observationId,epochSeconds,sourceState,pct,compare,snapshotReport,type SnapshotReport } from "./snapshot.js";
import type { HugrEnvelope } from "./types.js";

const units=z.number().int().min(0).max(1_000_000_000);
const positive=units.min(1);
const threshold=z.number().int().min(1).max(10_000);
const observation=z.strictObject({state:sourceState,population:units.nullable(),affected:units.nullable()}).superRefine((s,ctx)=>{
  const known=s.population!==null&&s.affected!==null;
  if(s.state==="unavailable"?(s.population!==null||s.affected!==null):(!known||s.affected!>s.population!))
    ctx.addIssue({code:"custom",message:"Invalid count pair or unavailable observation"});
});
const pair=z.strictObject({alias:observationId,baseline:observation,recent:observation});
const basis=z.enum(["start_cohort_cancelled_fraction","request_error_fraction"]);
const selection=z.enum(["complete","partial"]);
export const RateComparisonInput=z.strictObject({
  scopeAlias:observationId,comparisonKey:observationId,basis,selectionState:selection,
  baselineStart:epochSeconds,baselineEnd:epochSeconds,recentStart:epochSeconds,recentEnd:epochSeconds,
  minimumPopulation:positive,increaseThresholdBasisPoints:threshold,
  rows:z.array(pair).min(1).max(24),
}).superRefine((s,ctx)=>{
  if(s.baselineStart>=s.baselineEnd||s.baselineEnd>s.recentStart||s.recentStart>=s.recentEnd||
    s.baselineEnd-s.baselineStart!==s.recentEnd-s.recentStart)
    ctx.addIssue({code:"custom",message:"Require equal-duration ordered non-overlapping windows"});
  if(new Set(s.rows.map(r=>r.alias)).size!==s.rows.length)
    ctx.addIssue({code:"custom",message:"Duplicate selected comparison alias"});
});
const n=z.number().int().nonnegative();
export const RateComparisonFindings=z.strictObject({
  comparisonKey:observationId,basis,selectionState:selection,
  minimumPopulation:positive,increaseThresholdBasisPoints:threshold,
  rows:z.array(pair.extend({
    baselinePercent:z.number().min(0).max(100).nullable(),
    recentPercent:z.number().min(0).max(100).nullable(),
    deltaBasisPoints:z.number().min(-10_000).max(10_000).nullable(),
    check:z.enum(["incomplete_observations","insufficient_population","observed_increase_at_threshold","observed_below_increase_threshold"]),
  })).max(24),
  counts:z.strictObject({selected:n,comparable:n,incomplete:n,insufficientPopulation:n,increaseAtThreshold:n,belowIncreaseThreshold:n}),
  increaseSharePercent:z.number().min(0).max(100).nullable(),
});
export type RateComparison=z.infer<typeof RateComparisonInput>;
export type RateFindings=z.infer<typeof RateComparisonFindings>;
type Row=RateFindings["rows"][number];
const observedRate=(r:z.infer<typeof observation>)=>r.state==="complete"&&r.population!==null&&r.population>0&&r.affected!==null?pct(r.affected,r.population):null;
export function summarizeRateComparison(s:RateComparison):RateFindings{
  const rows=s.rows.map<Row>(r=>{
    const baselinePercent=observedRate(r.baseline),recentPercent=observedRate(r.recent);
    const evidence={...r,baselinePercent,recentPercent,deltaBasisPoints:null};
    if(r.baseline.state!=="complete"||r.recent.state!=="complete")
      return {...evidence,check:"incomplete_observations"};
    if(r.baseline.population===null||r.recent.population===null||r.baseline.population<s.minimumPopulation||r.recent.population<s.minimumPopulation)
      return {...evidence,check:"insufficient_population"};
    // Compare exact rational differences. No rounded percentages in decisions,
    // and no unsafe integer cross-products in JavaScript Number arithmetic.
    const b=BigInt(r.baseline.population),c=BigInt(r.recent.population);
    const numerator=(BigInt(r.recent.affected!)*b-BigInt(r.baseline.affected!)*c)*10_000n;
    const denominator=b*c;
    const check:Row["check"]=numerator>=BigInt(s.increaseThresholdBasisPoints)*denominator?"observed_increase_at_threshold":"observed_below_increase_threshold";
    const deltaBasisPoints=Math.round(Number(numerator)*100/Number(denominator))/100;
    return {...r,baselinePercent,recentPercent,deltaBasisPoints:deltaBasisPoints===0?0:deltaBasisPoints,check};
  }).sort((a,b)=>compare(a.alias,b.alias));
  const selected=rows.length,incomplete=rows.filter(r=>r.check==="incomplete_observations").length;
  const insufficientPopulation=rows.filter(r=>r.check==="insufficient_population").length;
  const comparable=selected-incomplete-insufficientPopulation;
  const increaseAtThreshold=rows.filter(r=>r.check==="observed_increase_at_threshold").length;
  const counts={selected,comparable,incomplete,insufficientPopulation,increaseAtThreshold,belowIncreaseThreshold:comparable-increaseAtThreshold};
  return RateComparisonFindings.parse({
    comparisonKey:s.comparisonKey,basis:s.basis,selectionState:s.selectionState,minimumPopulation:s.minimumPopulation,
    increaseThresholdBasisPoints:s.increaseThresholdBasisPoints,rows,counts,
    increaseSharePercent:comparable?pct(increaseAtThreshold,comparable):null,
  });
}
export function buildRateComparisonSnapshot(s:RateComparison,config:{
  tool:string;scope:HugrEnvelope["scope"];skillPath:string;subject:string;rules:string[];limitation:string;
},now:()=>Date):SnapshotReport<RateFindings>{
  const findings=summarizeRateComparison(s),counts=findings.counts;
  if(findings.increaseSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
  const coverage=counts.comparable/counts.selected;
  const partial=s.selectionState!=="complete"||counts.comparable!==counts.selected;
  const affected=findings.rows.filter(r=>r.check==="observed_increase_at_threshold").map(r=>r.alias);
  return snapshotReport({
    tool:config.tool,scope:{...config.scope,scope:s.scopeAlias,baseline_start:s.baselineStart,baseline_end:s.baselineEnd,recent_start:s.recentStart,recent_end:s.recentEnd},
    decision:{verdict:partial?"partial_rate_comparison":affected.length?"observed_rate_increase_at_threshold":"observed_below_increase_threshold",
      headline:counts.increaseAtThreshold+" / "+counts.comparable+" comparable selected "+config.subject+" meet the supplied rate-increase review threshold.",
      score:findings.increaseSharePercent,score_semantics:"At or above supplied increase threshold / comparable selected rows (%); descriptive, not causal or statistical significance.",
      confidence:coverage,counts,rationale:["Compare complete affected/population fractions over equal-duration windows with the supplied minimum population. Threshold uses exact rational arithmetic; displayed rates and basis points are rounded. Incomplete observations do not provide a rate estimate."]},
    sources:[{source:"supplied_baseline_counts",status:s.rows.every(r=>r.baseline.state==="complete")?"ok":"degraded",records:counts.selected},
      {source:"supplied_recent_counts",status:s.rows.every(r=>r.recent.state==="complete")?"ok":"degraded",records:counts.selected}],
    degraded:partial?[{source:"supplied_rate_pairs",code:"partial_data",reason:"Incomplete selection, count observations or insufficient denominator.",impact:"No extrapolation beyond comparable supplied rows.",confidence_penalty:1-coverage}]:[],
    affected,impact:config.limitation,skillPath:config.skillPath,
    rules:["The operator attests consistent counting definitions, periods and cohort or measurement basis.","Do not aggregate potentially overlapping rows; missing and zero observations are distinct.","Review threshold is descriptive; no significance, causal, predictive or financial inference.",...config.rules],
    findings,nextAction:partial||affected.length?{action:"Review the supplied comparison evidence and its measurement basis.",why:"A descriptive rate difference does not establish cause or justify an operational change."}:undefined,
  },now);
}
