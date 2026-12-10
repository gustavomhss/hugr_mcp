// Bounded supplemental offline analysis. No provider client.
import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const TOOL="pd_grouping_observation_snapshot";
const n=z.number().int().min(0).max(1_000_000_000);
const row=z.strictObject({alias:observationId,state:z.enum(["complete","partial","unavailable"]),distinctAlerts:n.nullable(),distinctGroups:n.nullable()});
export const GroupingObservationInput=z.strictObject({
 scopeAlias:observationId,windowStart:epochSeconds,windowEnd:epochSeconds,selectionState:z.enum(["complete","partial"]),
 basis:z.literal("disjoint_alerts_partitioned_into_nonempty_groups"),rows:z.array(row).min(1).max(24),
}).superRefine((s,ctx)=>{
 if(s.windowStart>=s.windowEnd||new Set(s.rows.map(r=>r.alias)).size!==s.rows.length)ctx.addIssue({code:"custom",message:"Invalid window or duplicate alias"});
 for(const r of s.rows){
  const a=r.distinctAlerts,g=r.distinctGroups;
  if(r.state==="unavailable"?(a!==null||g!==null):(a===null||g===null||g>a||(a>0&&g===0)))
   ctx.addIssue({code:"custom",message:"Inconsistent group observation"});
 }
});
export const GroupingObservationFindings=z.strictObject({
 basis:GroupingObservationInput.shape.basis,selectionState:GroupingObservationInput.shape.selectionState,
 rows:z.array(row.extend({coalescedAlerts:n.nullable(),coalescedPercent:z.number().min(0).max(100).nullable()})).max(24),
 counts:z.strictObject({selected:n,comparable:n,empty:n,incomplete:n,alerts:z.number().int().min(0).max(24_000_000_000),groups:z.number().int().min(0).max(24_000_000_000)}),
 coalescedPercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof GroupingObservationFindings>;
export function assessGroupingObservation(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
 const s=GroupingObservationInput.parse(raw);
 const rows=s.rows.map(r=>{
  const scored=r.state==="complete"&&r.distinctAlerts!==null&&r.distinctAlerts>0&&r.distinctGroups!==null;
  return {...r,coalescedAlerts:scored?r.distinctAlerts!-r.distinctGroups!:null,coalescedPercent:scored?pct(r.distinctAlerts!-r.distinctGroups!,r.distinctAlerts!):null};
 }).sort((a,b)=>compare(a.alias,b.alias));
 const comparable=rows.filter(r=>r.coalescedPercent!==null);
 const counts={selected:rows.length,comparable:comparable.length,empty:rows.filter(r=>r.state==="complete"&&r.distinctAlerts===0).length,incomplete:rows.filter(r=>r.state!=="complete").length,alerts:comparable.reduce((v,r)=>v+r.distinctAlerts!,0),groups:comparable.reduce((v,r)=>v+r.distinctGroups!,0)};
 const findings=GroupingObservationFindings.parse({basis:s.basis,selectionState:s.selectionState,rows,counts,coalescedPercent:counts.alerts?pct(counts.alerts-counts.groups,counts.alerts):null});
 if(findings.coalescedPercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
 const coverage=(counts.comparable+counts.empty)/counts.selected,partial=s.selectionState!=="complete"||counts.incomplete>0;
 return snapshotReport({
 tool:TOOL,scope:{scope:s.scopeAlias,window_start:s.windowStart,window_end:s.windowEnd,source:"supplied disjoint aggregate grouping observations"},
 decision:{verdict:partial?"partial_grouping_observations":"observed_grouping_counts",headline:(counts.alerts-counts.groups)+" / "+counts.alerts+" comparable alerts are additional members of observed groups.",score:findings.coalescedPercent,score_semantics:"(Distinct alerts minus nonempty groups) / distinct alerts (%); not noise reduction or causal effectiveness.",confidence:coverage,counts,rationale:["Use operator-attested disjoint alerts partitioned into nonempty groups. Weight by alert counts; measured empty cohorts remain separate. Partial counts are not scored."]},
 sources:[{source:"supplied_grouping_observations",status:partial?"degraded":"ok",records:rows.length}],
 degraded:partial?[{source:"supplied_grouping_observations",code:"partial_data",reason:"Incomplete cohort selection or observations.",impact:"No extrapolation beyond supplied comparable counts.",confidence_penalty:1-coverage}]:[],
 affected:[],impact:"Descriptive grouping arithmetic only; no diagnosis of alert storms, quality, grouping strategy or tuning recommendation.",
 skillPath:"packages/pagerduty/src/tools/tl_alert_grouping_diagnosis/MIGRATION.md",rules:["Each distinct alert belongs to exactly one supplied nonempty group, including singletons. Cohorts must be disjoint.","A partial or unavailable observation is not measured zero.","No alert text, service identities, configuration lookup or changes."],findings,
 },now);
}
