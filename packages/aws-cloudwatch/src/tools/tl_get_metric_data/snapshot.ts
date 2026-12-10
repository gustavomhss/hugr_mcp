// Pure comparison of supplied normalized aggregate count series, without metric queries.
import { z } from "zod";
import { observationId,epochSeconds,pct,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const TOOL="aws_cloudwatch_paired_count_series_snapshot";
const n=z.number().int().min(0).max(1_000_000_000);
const sum=z.number().int().min(0).max(24_000_000_000);
const row=z.strictObject({start:epochSeconds,left:n.nullable(),right:n.nullable()});
export const PairedCountSeriesInput=z.strictObject({
 scopeAlias:observationId,comparisonKey:observationId,windowStart:epochSeconds,windowEnd:epochSeconds,periodSeconds:z.number().int().min(1).max(86400),
 basis:z.literal("matching_distinct_count_measurements"),selectionState:z.enum(["complete","partial"]),reviewAbsoluteDifference:n.min(1),
 rows:z.array(row).min(1).max(24),
}).superRefine((s,ctx)=>{
 if(s.windowEnd-s.windowStart!==s.periodSeconds*s.rows.length)ctx.addIssue({code:"custom",message:"Window must contain exactly the declared slots"});
 const starts=s.rows.map(r=>r.start).sort((a,b)=>a-b);
 if(starts.some((t,i)=>t!==s.windowStart+i*s.periodSeconds))ctx.addIssue({code:"custom",message:"Duplicate, missing or misaligned slot"});
});
export const PairedCountSeriesFindings=z.strictObject({
 comparisonKey:observationId,basis:PairedCountSeriesInput.shape.basis,selectionState:PairedCountSeriesInput.shape.selectionState,
 periodSeconds:PairedCountSeriesInput.shape.periodSeconds,reviewAbsoluteDifference:PairedCountSeriesInput.shape.reviewAbsoluteDifference,
 rows:z.array(row.extend({difference:z.number().int().min(-1_000_000_000).max(1_000_000_000).nullable(),check:z.enum(["incomplete","at_or_above_difference","below_difference"])})).max(24),
 counts:z.strictObject({selected:n,comparable:n,incomplete:n,leftMissing:n,rightMissing:n,atOrAboveDifference:n,belowDifference:n}),
 comparableTotals:z.strictObject({left:sum,right:sum,positiveDifference:sum,negativeMagnitude:sum}),
 differenceSharePercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof PairedCountSeriesFindings>;
export function assessPairedCountSeries(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
 const s=PairedCountSeriesInput.parse(raw);
 const rows=s.rows.map(r=>{
  if(r.left===null||r.right===null)return {...r,difference:null,check:"incomplete" as const};
  const difference=r.right-r.left;
  return {...r,difference,check:Math.abs(difference)>=s.reviewAbsoluteDifference?"at_or_above_difference" as const:"below_difference" as const};
 }).sort((a,b)=>a.start-b.start);
 const comparableRows=rows.filter(r=>r.difference!==null);
 const comparable=comparableRows.length,atOrAboveDifference=rows.filter(r=>r.check==="at_or_above_difference").length;
 const counts={selected:rows.length,comparable,incomplete:rows.length-comparable,leftMissing:rows.filter(r=>r.left===null).length,rightMissing:rows.filter(r=>r.right===null).length,atOrAboveDifference,belowDifference:comparable-atOrAboveDifference};
 const comparableTotals={left:comparableRows.reduce((v,r)=>v+r.left!,0),right:comparableRows.reduce((v,r)=>v+r.right!,0),positiveDifference:comparableRows.reduce((v,r)=>v+Math.max(0,r.difference!),0),negativeMagnitude:comparableRows.reduce((v,r)=>v+Math.max(0,-r.difference!),0)};
 const findings=PairedCountSeriesFindings.parse({comparisonKey:s.comparisonKey,basis:s.basis,selectionState:s.selectionState,periodSeconds:s.periodSeconds,reviewAbsoluteDifference:s.reviewAbsoluteDifference,rows,counts,comparableTotals,differenceSharePercent:comparable?pct(atOrAboveDifference,comparable):null});
 if(findings.differenceSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
 const coverage=comparable/counts.selected,partial=s.selectionState!=="complete"||counts.incomplete>0;
 return snapshotReport({
 tool:TOOL,scope:{scope:s.scopeAlias,window_start:s.windowStart,window_end:s.windowEnd,source:"supplied anonymous aligned aggregate count series"},
 decision:{verdict:partial?"partial_paired_count_series":"observed_paired_count_series",headline:atOrAboveDifference+" / "+comparable+" matched supplied slots meet the absolute difference threshold.",score:findings.differenceSharePercent,score_semantics:"Slots meeting absolute difference threshold / comparable supplied slots (%); not causal correlation or health.",confidence:coverage,counts,rationale:["Require one explicit slot per period in the supplied window. Pair only two observed values at the same slot. Keep signed differences separate; unknown is not zero."]},
 sources:[{source:"supplied_paired_counts",status:partial?"degraded":"ok",records:rows.length}],
 degraded:partial?[{source:"supplied_paired_counts",code:"partial_data",reason:"Incomplete selection or unmatched observations.",impact:"No interpolation or extrapolation beyond comparable supplied slots.",confidence_penalty:1-coverage}]:[],
 affected:[],impact:"Descriptive count comparison only; no resource attribution, statistical causality, actual availability or performance conclusion.",
 skillPath:"packages/aws-cloudwatch/src/tools/tl_get_metric_data/MIGRATION.md",rules:["Use comparable distinct count definitions and equal nonoverlapping half-open slots; supply null for missing observations.","Only matched slots enter totals. Opposite differences do not cancel the mismatch score.","No metric names, dimensions, queries, resource identifiers, provider access or changes."],findings,
 },now);
}
