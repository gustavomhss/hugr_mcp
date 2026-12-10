// Bounded analysis of supplied software incident milestones; no provider calls.
import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const TOOL="sentry_incident_phase_duration_snapshot";
const n=z.number().int().min(0).max(4_102_444_800);
const row=z.strictObject({alias:observationId,detectedAt:epochSeconds.nullable(),acknowledgedAt:epochSeconds.nullable(),mitigatedAt:epochSeconds.nullable(),resolvedAt:epochSeconds.nullable()});
export const IncidentPhaseDurationInput=z.strictObject({
 scopeAlias:observationId,capturedAt:epochSeconds,selectionState:z.enum(["complete","partial"]),basis:z.literal("matching_software_incident_milestones"),
 reviewDurationAtLeastSeconds:n.min(1),rows:z.array(row).min(1).max(24),
}).superRefine((s,ctx)=>{
 if(new Set(s.rows.map(r=>r.alias)).size!==s.rows.length)ctx.addIssue({code:"custom",message:"Duplicate alias"});
});
export const IncidentPhaseDurationFindings=z.strictObject({
 basis:IncidentPhaseDurationInput.shape.basis,selectionState:IncidentPhaseDurationInput.shape.selectionState,reviewDurationAtLeastSeconds:IncidentPhaseDurationInput.shape.reviewDurationAtLeastSeconds,
 rows:z.array(row.extend({detectionToAckSeconds:n.nullable(),ackToMitigationSeconds:n.nullable(),mitigationToResolutionSeconds:n.nullable(),detectionToResolutionSeconds:n.nullable(),check:z.enum(["inconsistent_chronology","missing_endpoints","at_or_above_duration","below_duration"])})).max(24),
 counts:z.strictObject({selected:n,comparable:n,inconsistent:n,missingEndpoints:n,missingMilestones:n,atOrAboveDuration:n,belowDuration:n}),
 durationSharePercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof IncidentPhaseDurationFindings>;
export function assessIncidentPhaseDuration(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
 const s=IncidentPhaseDurationInput.parse(raw);
 const interval=(a:number|null,b:number|null)=>a===null||b===null?null:b-a;
 const rows=s.rows.map(r=>{
  const times=[r.detectedAt,r.acknowledgedAt,r.mitigatedAt,r.resolvedAt].filter((t):t is number=>t!==null);
  const inconsistent=times.some((t,i)=>t>s.capturedAt||(i>0&&t<times[i-1]!));
  if(inconsistent)return {...r,detectionToAckSeconds:null,ackToMitigationSeconds:null,mitigationToResolutionSeconds:null,detectionToResolutionSeconds:null,check:"inconsistent_chronology" as const};
  const elapsed=interval(r.detectedAt,r.resolvedAt);
  return {...r,detectionToAckSeconds:interval(r.detectedAt,r.acknowledgedAt),ackToMitigationSeconds:interval(r.acknowledgedAt,r.mitigatedAt),mitigationToResolutionSeconds:interval(r.mitigatedAt,r.resolvedAt),detectionToResolutionSeconds:elapsed,
   check:elapsed===null?"missing_endpoints" as const:elapsed>=s.reviewDurationAtLeastSeconds?"at_or_above_duration" as const:"below_duration" as const};
 }).sort((a,b)=>compare(a.alias,b.alias));
 const comparable=rows.filter(r=>r.detectionToResolutionSeconds!==null).length,atOrAboveDuration=rows.filter(r=>r.check==="at_or_above_duration").length;
 const counts={selected:rows.length,comparable,inconsistent:rows.filter(r=>r.check==="inconsistent_chronology").length,missingEndpoints:rows.filter(r=>r.check==="missing_endpoints").length,missingMilestones:rows.filter(r=>[r.detectedAt,r.acknowledgedAt,r.mitigatedAt,r.resolvedAt].some(t=>t===null)).length,atOrAboveDuration,belowDuration:comparable-atOrAboveDuration};
 const findings=IncidentPhaseDurationFindings.parse({basis:s.basis,selectionState:s.selectionState,reviewDurationAtLeastSeconds:s.reviewDurationAtLeastSeconds,rows,counts,durationSharePercent:comparable?pct(atOrAboveDuration,comparable):null});
 if(findings.durationSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
 const coverage=comparable/counts.selected,partial=s.selectionState!=="complete"||counts.inconsistent+counts.missingMilestones>0;
 return snapshotReport({
 tool:TOOL,scope:{scope:s.scopeAlias,captured_at:s.capturedAt,source:"supplied anonymous software incident milestones"},
 decision:{verdict:partial?"partial_incident_phase_observations":"observed_incident_phase_durations",headline:atOrAboveDuration+" / "+comparable+" comparable supplied detection-to-resolution intervals meet the review duration.",score:findings.durationSharePercent,score_semantics:"Intervals at or above supplied threshold / comparable selected intervals (%); not a service-level or responder-performance verdict.",confidence:coverage,counts,rationale:["Only ordered supplied timestamps at or before capture time are comparable. Missing intermediate milestones do not invalidate known ordered endpoints; adjacent intervals are never inferred."]},
 sources:[{source:"supplied_incident_milestones",status:partial?"degraded":"ok",records:rows.length}],
 degraded:partial?[{source:"supplied_incident_milestones",code:"partial_data",reason:"Incomplete selection, missing milestones or inconsistent chronology.",impact:"No extrapolation or inferred milestone times.",confidence_penalty:1-coverage}]:[],
 affected:rows.filter(r=>r.check==="at_or_above_duration"||r.check==="inconsistent_chronology").map(r=>r.alias),impact:"Descriptive software incident durations only; no onset inference, cause, accountability or recovery certification.",
 skillPath:"packages/sentry/src/tools/tl_postmortem_builder/MIGRATION.md",rules:["Use a single normalized timestamp basis and supplied milestone definitions.","Missing milestones are unknown, not zero. Inconsistent rows retain timestamps but no calculated durations.","No actual incident IDs, personal identities, event text, provider calls or changes."],findings,
 },now);
}
