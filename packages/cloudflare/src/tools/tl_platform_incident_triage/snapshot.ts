// Pure arithmetic on supplied aggregate workload observations.
import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const TOOL="cf_workload_throughput_snapshot";
const n=z.number().int().min(0).max(1_000_000_000);
const seconds=z.number().int().min(1).max(2_678_400);
const row=z.strictObject({alias:observationId,state:z.enum(["complete","partial","unavailable"]),completed:n.nullable(),elapsedSeconds:seconds.nullable(),targetPerMinute:n.min(1)});
export const WorkloadThroughputInput=z.strictObject({
 scopeAlias:observationId,capturedAt:epochSeconds,selectionState:z.enum(["complete","partial"]),
 basis:z.literal("supplied_distinct_completed_work_units"),rows:z.array(row).min(1).max(24),
}).superRefine((s,ctx)=>{
 if(new Set(s.rows.map(r=>r.alias)).size!==s.rows.length)ctx.addIssue({code:"custom",message:"Duplicate observation alias"});
 for(const r of s.rows){
  if((r.state==="complete"&&(r.completed===null||r.elapsedSeconds===null))||(r.state==="unavailable"&&(r.completed!==null||r.elapsedSeconds!==null)))ctx.addIssue({code:"custom",message:"Inconsistent observation state"});
 }
});
export const WorkloadThroughputFindings=z.strictObject({
 basis:WorkloadThroughputInput.shape.basis,selectionState:WorkloadThroughputInput.shape.selectionState,
 rows:z.array(row.extend({observedPerMinute:z.number().min(0).max(60_000_000_000).nullable(),check:z.enum(["incomplete","below_target","at_or_above_target"])})).max(24),
 counts:z.strictObject({selected:n,comparable:n,incomplete:n,belowTarget:n,atOrAboveTarget:n}),
 belowTargetSharePercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof WorkloadThroughputFindings>;
export function assessWorkloadThroughput(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
 const s=WorkloadThroughputInput.parse(raw);
 const rows=s.rows.map(r=>{
  if(r.state!=="complete"||r.completed===null||r.elapsedSeconds===null)return {...r,observedPerMinute:null,check:"incomplete" as const};
  const below=r.completed*60<r.targetPerMinute*r.elapsedSeconds;
  return {...r,observedPerMinute:Math.round(r.completed*6000/r.elapsedSeconds)/100,check:below?"below_target" as const:"at_or_above_target" as const};
 }).sort((a,b)=>compare(a.alias,b.alias));
 const comparable=rows.filter(r=>r.check!=="incomplete").length,belowTarget=rows.filter(r=>r.check==="below_target").length;
 const counts={selected:rows.length,comparable,incomplete:rows.length-comparable,belowTarget,atOrAboveTarget:comparable-belowTarget};
 const findings=WorkloadThroughputFindings.parse({basis:s.basis,selectionState:s.selectionState,rows,counts,belowTargetSharePercent:comparable?pct(belowTarget,comparable):null});
 if(findings.belowTargetSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
 const coverage=comparable/counts.selected,partial=s.selectionState!=="complete"||counts.incomplete>0;
 return snapshotReport({
 tool:TOOL,scope:{scope:s.scopeAlias,captured_at:s.capturedAt,source:"supplied anonymous aggregate workload counts and durations"},
 decision:{verdict:partial?"partial_throughput_observations":"observed_throughput_comparison",headline:belowTarget+" / "+comparable+" comparable supplied observations are below their supplied targets.",score:findings.belowTargetSharePercent,score_semantics:"Below-target rows / comparable selected rows (%); not failure rate, capacity or health.",confidence:coverage,counts,rationale:["Compare completed distinct work units times 60 with the supplied target times elapsed seconds, before rounding display rates. Do not pool overlapping observations or infer missing counts."]},
 sources:[{source:"supplied_workload_observations",status:partial?"degraded":"ok",records:rows.length}],
 degraded:partial?[{source:"supplied_workload_observations",code:"partial_data",reason:"Incomplete selection or throughput observations.",impact:"No extrapolation beyond comparable supplied rows.",confidence_penalty:1-coverage}]:[],
 affected:[],impact:"Descriptive aggregate workload arithmetic only; no resource health, maximum capacity, incident cause or operational recommendation.",
 skillPath:"packages/cloudflare/src/tools/tl_platform_incident_triage/MIGRATION.md",rules:["Supply matching counts of distinct completed work units, elapsed seconds and an operator-defined target.","Compare each row individually; a measured zero is not an unavailable count. Targets are supplied, not recommendations.","No resource identities, traffic data, endpoints, account discovery, provider access or changes."],findings,
 },now);
}
