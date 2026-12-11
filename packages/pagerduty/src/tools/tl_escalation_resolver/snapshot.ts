// Offline review of supplied anonymous handoff documentation observations.
import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const TOOL="pd_handoff_record_evidence_snapshot";
const n=z.number().int().min(0).max(24);
const state=z.enum(["present","confirmed_absent","unknown"]);
const row=z.strictObject({alias:observationId,requestRecord:state,acknowledgmentRecord:state});
export const HandoffRecordEvidenceInput=z.strictObject({
 scopeAlias:observationId,capturedAt:epochSeconds,selectionState:z.enum(["complete","partial"]),basis:z.literal("supplied_anonymous_handoff_documentation_observations"),rows:z.array(row).min(1).max(24),
}).superRefine((s,ctx)=>{
 if(new Set(s.rows.map(r=>r.alias)).size!==s.rows.length)ctx.addIssue({code:"custom",message:"Duplicate observation alias"});
});
export const HandoffRecordEvidenceFindings=z.strictObject({
 basis:HandoffRecordEvidenceInput.shape.basis,selectionState:HandoffRecordEvidenceInput.shape.selectionState,
 rows:z.array(row.extend({check:z.enum(["both_observed","request_without_ack_record","ack_without_request_record","neither_observed","unknown"])})).max(24),
 counts:z.strictObject({selected:n,known:n,comparableRequests:n,bothObserved:n,requestWithoutAckRecord:n,ackWithoutRequestRecord:n,neitherObserved:n,unknown:n}),
 missingAckRecordSharePercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof HandoffRecordEvidenceFindings>;
export function assessHandoffRecordEvidence(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
 const s=HandoffRecordEvidenceInput.parse(raw);
 const rows=s.rows.map(r=>{
  const check=r.requestRecord==="unknown"||r.acknowledgmentRecord==="unknown"?"unknown" as const:r.requestRecord==="present"?(r.acknowledgmentRecord==="present"?"both_observed" as const:"request_without_ack_record" as const):(r.acknowledgmentRecord==="present"?"ack_without_request_record" as const:"neither_observed" as const);
  return {...r,check};
 }).sort((a,b)=>compare(a.alias,b.alias));
 const bothObserved=rows.filter(r=>r.check==="both_observed").length,requestWithoutAckRecord=rows.filter(r=>r.check==="request_without_ack_record").length,ackWithoutRequestRecord=rows.filter(r=>r.check==="ack_without_request_record").length,neitherObserved=rows.filter(r=>r.check==="neither_observed").length,unknown=rows.filter(r=>r.check==="unknown").length;
 const counts={selected:rows.length,known:rows.length-unknown,comparableRequests:bothObserved+requestWithoutAckRecord,bothObserved,requestWithoutAckRecord,ackWithoutRequestRecord,neitherObserved,unknown};
 const findings=HandoffRecordEvidenceFindings.parse({basis:s.basis,selectionState:s.selectionState,rows,counts,missingAckRecordSharePercent:counts.comparableRequests?pct(requestWithoutAckRecord,counts.comparableRequests):null});
 if(findings.missingAckRecordSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
 const coverage=counts.known/counts.selected,partial=s.selectionState!=="complete"||unknown>0;
 return snapshotReport({
 tool:TOOL,scope:{scope:s.scopeAlias,captured_at:s.capturedAt,source:"supplied anonymous handoff documentation observations"},
 decision:{verdict:partial?"partial_handoff_record_evidence":"observed_handoff_record_evidence",headline:requestWithoutAckRecord+" / "+counts.comparableRequests+" comparable supplied request records have a confirmed absent acknowledgment record.",score:findings.missingAckRecordSharePercent,score_semantics:"Confirmed absent acknowledgment records / supplied observed request records with known acknowledgment observation (%); not a missed handoff or responder-performance rate.",confidence:coverage,counts,rationale:["Presence and confirmed absence describe documentation only. Acknowledgment without a request record is reported separately; unknowns never establish absence."]},
 sources:[{source:"supplied_handoff_records",status:partial?"degraded":"ok",records:rows.length}],
 degraded:partial?[{source:"supplied_handoff_records",code:"partial_data",reason:"Incomplete selection or unknown documentation observations.",impact:"No extrapolation beyond comparable supplied request records.",confidence_penalty:1-coverage}]:[],
 affected:[],impact:"Descriptive documentation evidence only; no actual handoff outcome, escalation path, organizational attribution or operational recommendation.",
 skillPath:"packages/pagerduty/src/tools/tl_escalation_resolver/MIGRATION.md",rules:["Use supplied anonymous comparable observations for the same documentation basis and capture.","Confirmed absent requires affirmative evidence about the record, not an inference about the actual event.","No identities, team or incident identifiers, contact details, routing, policy or provider access or changes."],findings,
 },now);
}
