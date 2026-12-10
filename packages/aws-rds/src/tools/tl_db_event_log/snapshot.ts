// Bounded supplemental offline analysis; no provider client.
import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const TOOL="aws_rds_event_volume_snapshot";
const n=z.number().int().min(0).max(1_000_000_000);
const obs=z.strictObject({state:z.enum(["complete","partial","unavailable"]),count:n.nullable()}).superRefine((r,ctx)=>{
 if((r.state==="unavailable")!==(r.count===null))ctx.addIssue({code:"custom",message:"Observation state/count mismatch"});
});
const row=z.strictObject({alias:observationId,baseline:obs,recent:obs});
export const EventVolumeInput=z.strictObject({
 scopeAlias:observationId,comparisonKey:observationId,basis:z.literal("distinct_comparable_event_counts"),selectionState:z.enum(["complete","partial"]),
 baselineStart:epochSeconds,baselineEnd:epochSeconds,recentStart:epochSeconds,recentEnd:epochSeconds,reviewIncreaseAtLeast:n.min(1),
 rows:z.array(row).min(1).max(24),
}).superRefine((s,ctx)=>{
 if(s.baselineStart>=s.baselineEnd||s.baselineEnd>s.recentStart||s.recentStart>=s.recentEnd||s.baselineEnd-s.baselineStart!==s.recentEnd-s.recentStart)
  ctx.addIssue({code:"custom",message:"Require equal ordered nonoverlapping windows"});
 if(new Set(s.rows.map(r=>r.alias)).size!==s.rows.length)ctx.addIssue({code:"custom",message:"Duplicate alias"});
});
export const EventVolumeFindings=z.strictObject({
 comparisonKey:observationId,basis:EventVolumeInput.shape.basis,selectionState:EventVolumeInput.shape.selectionState,reviewIncreaseAtLeast:EventVolumeInput.shape.reviewIncreaseAtLeast,
 rows:z.array(row.extend({delta:z.number().int().min(-1_000_000_000).max(1_000_000_000).nullable(),check:z.enum(["incomplete","at_or_above_increase","below_increase"])})).max(24),
 counts:z.strictObject({selected:n,comparable:n,incomplete:n,atOrAboveIncrease:n,belowIncrease:n}),
 increaseSharePercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof EventVolumeFindings>;
export function assessEventVolume(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
 const s=EventVolumeInput.parse(raw);
 const rows=s.rows.map(r=>{
  if(r.baseline.state!=="complete"||r.recent.state!=="complete"||r.baseline.count===null||r.recent.count===null)return {...r,delta:null,check:"incomplete" as const};
  const delta=r.recent.count-r.baseline.count;
  return {...r,delta,check:delta>=s.reviewIncreaseAtLeast?"at_or_above_increase" as const:"below_increase" as const};
 }).sort((a,b)=>compare(a.alias,b.alias));
 const comparable=rows.filter(r=>r.delta!==null).length,atOrAboveIncrease=rows.filter(r=>r.check==="at_or_above_increase").length;
 const counts={selected:rows.length,comparable,incomplete:rows.length-comparable,atOrAboveIncrease,belowIncrease:comparable-atOrAboveIncrease};
 const findings=EventVolumeFindings.parse({comparisonKey:s.comparisonKey,basis:s.basis,selectionState:s.selectionState,reviewIncreaseAtLeast:s.reviewIncreaseAtLeast,rows,counts,increaseSharePercent:comparable?pct(atOrAboveIncrease,comparable):null});
 if(findings.increaseSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
 const coverage=comparable/counts.selected,partial=s.selectionState!=="complete"||counts.incomplete>0;
 return snapshotReport({
 tool:TOOL,scope:{scope:s.scopeAlias,baseline_start:s.baselineStart,baseline_end:s.baselineEnd,recent_start:s.recentStart,recent_end:s.recentEnd,source:"supplied normalized database event counts"},
 decision:{verdict:partial?"partial_event_volume_comparison":"observed_event_volume_comparison",headline:atOrAboveIncrease+" / "+comparable+" comparable supplied count pairs meet the absolute increase threshold.",score:findings.increaseSharePercent,score_semantics:"Pairs at or above the supplied absolute increase / comparable selected pairs (%); not severity, failure probability or cause.",confidence:coverage,counts,rationale:["Use matching counting definitions and equal nonoverlapping windows. Measured zero is valid; partial and unavailable counts are excluded from comparison."]},
 sources:[{source:"supplied_event_count_pairs",status:partial?"degraded":"ok",records:rows.length}],
 degraded:partial?[{source:"supplied_event_count_pairs",code:"partial_data",reason:"Incomplete selection or observations.",impact:"No extrapolation beyond comparable pairs.",confidence_penalty:1-coverage}]:[],
 affected:rows.filter(r=>r.check==="at_or_above_increase").map(r=>r.alias),impact:"Descriptive counts only; event severity, cause, database health and operational impact are not assessed.",
 skillPath:"packages/aws-rds/src/tools/tl_db_event_log/MIGRATION.md",rules:["Use the same operator-attested distinct event definition, scope and counting basis in each pair.","Do not infer a missing count or classify an event as a failure.","No raw event logs, resource IDs, provider queries or changes."],findings,
 },now);
}
