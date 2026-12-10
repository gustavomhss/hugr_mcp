// Supplied communication schedule observations, not live status page publishing.
import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const TOOL="pd_communication_schedule_snapshot";
const n=z.number().int().min(0).max(24);
const row=z.strictObject({alias:observationId,dueAt:epochSeconds,state:z.enum(["published","confirmed_not_published","unknown"]),publishedAt:epochSeconds.nullable()});
export const CommunicationScheduleInput=z.strictObject({
 scopeAlias:observationId,capturedAt:epochSeconds,selectionState:z.enum(["complete","partial"]),basis:z.literal("supplied_software_status_update_schedule"),rows:z.array(row).min(1).max(24),
}).superRefine((s,ctx)=>{
 if(new Set(s.rows.map(r=>r.alias)).size!==s.rows.length)ctx.addIssue({code:"custom",message:"Duplicate observation alias"});
 for(const r of s.rows)if((r.state==="published")!==(r.publishedAt!==null)||(r.publishedAt!==null&&r.publishedAt>s.capturedAt))ctx.addIssue({code:"custom",message:"Inconsistent publication observation"});
});
export const CommunicationScheduleFindings=z.strictObject({
 basis:CommunicationScheduleInput.shape.basis,selectionState:CommunicationScheduleInput.shape.selectionState,
 rows:z.array(row.extend({check:z.enum(["published_on_time","published_late","overdue_unpublished","not_yet_overdue","unknown"]),delaySeconds:z.number().int().min(0).max(4_102_444_800).nullable()})).max(24),
 counts:z.strictObject({selected:n,comparable:n,onTime:n,late:n,overdue:n,notYetOverdue:n,unknown:n}),lateSharePercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof CommunicationScheduleFindings>;
export function assessCommunicationSchedule(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
 const s=CommunicationScheduleInput.parse(raw);
 const rows=s.rows.map(r=>{
  if(r.state==="published"&&r.publishedAt!==null){const delaySeconds=Math.max(0,r.publishedAt-r.dueAt);return {...r,delaySeconds,check:delaySeconds>0?"published_late" as const:"published_on_time" as const};}
  if(r.state==="confirmed_not_published"){const overdue=s.capturedAt>r.dueAt;return {...r,delaySeconds:overdue?s.capturedAt-r.dueAt:null,check:overdue?"overdue_unpublished" as const:"not_yet_overdue" as const};}
  return {...r,delaySeconds:null,check:"unknown" as const};
 }).sort((a,b)=>compare(a.alias,b.alias));
 const onTime=rows.filter(r=>r.check==="published_on_time").length,late=rows.filter(r=>r.check==="published_late").length,overdue=rows.filter(r=>r.check==="overdue_unpublished").length,notYetOverdue=rows.filter(r=>r.check==="not_yet_overdue").length,unknown=rows.filter(r=>r.check==="unknown").length;
 const counts={selected:rows.length,comparable:onTime+late+overdue,onTime,late,overdue,notYetOverdue,unknown};
 const findings=CommunicationScheduleFindings.parse({basis:s.basis,selectionState:s.selectionState,rows,counts,lateSharePercent:counts.comparable?pct(late+overdue,counts.comparable):null});
 if(findings.lateSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
 const coverage=(counts.selected-unknown)/counts.selected,partial=s.selectionState!=="complete"||unknown>0;
 return snapshotReport({
 tool:TOOL,scope:{scope:s.scopeAlias,captured_at:s.capturedAt,source:"supplied anonymous software status update schedule observations"},
 decision:{verdict:partial?"partial_communication_schedule":"observed_communication_schedule",headline:(late+overdue)+" / "+counts.comparable+" comparable updates were published late or confirmed overdue and unpublished.",score:findings.lateSharePercent,score_semantics:"Late published plus overdue unpublished / comparable supplied updates (%); not a publishing approval or responder-performance assessment.",confidence:coverage,counts,rationale:["Use supplied due times and publication observations; equality is on time. Confirmed unpublished updates not yet overdue and unknowns do not enter the score. Coverage measures known observations."]},
 sources:[{source:"supplied_schedule_observations",status:partial?"degraded":"ok",records:rows.length}],
 degraded:partial?[{source:"supplied_schedule_observations",code:"partial_data",reason:"Incomplete selection or unknown publication observations.",impact:"No extrapolation or inferred publication status.",confidence_penalty:1-coverage}]:[],
 affected:rows.filter(r=>r.check==="published_late"||r.check==="overdue_unpublished").map(r=>r.alias),impact:"Descriptive supplied schedule arithmetic only; no content accuracy, audience reach, accountability or permission to publish.",
 skillPath:"packages/pagerduty/src/tools/tl_status_post_ready/MIGRATION.md",rules:["Use matching supplied deadline and publication timestamp definitions.","Confirmed unpublished requires affirmative observation; incomplete retrieval is unknown.","No actual status page identifiers, message content, personal identities, provider access or changes."],findings,
 },now);
}
