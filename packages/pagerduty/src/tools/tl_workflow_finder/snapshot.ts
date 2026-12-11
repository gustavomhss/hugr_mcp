// Descriptive comparison of supplied anonymous rehearsal observations.
import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const TOOL="pd_workflow_rehearsal_repeatability_snapshot";
const n=z.number().int().min(0).max(24);
const outcome=z.enum(["observed_pass","observed_fail","inconclusive","not_executed","unknown"]);
const row=z.strictObject({alias:observationId,first:outcome,repeat:outcome});
export const WorkflowRehearsalRepeatabilityInput=z.strictObject({
 scopeAlias:observationId,comparisonKey:observationId,capturedAt:epochSeconds,selectionState:z.enum(["complete","partial"]),
 basis:z.literal("supplied_matching_ordinary_rehearsal_criteria"),rows:z.array(row).min(1).max(24),
}).superRefine((s,ctx)=>{
 if(new Set(s.rows.map(r=>r.alias)).size!==s.rows.length)ctx.addIssue({code:"custom",message:"Duplicate observation alias"});
});
export const WorkflowRehearsalRepeatabilityFindings=z.strictObject({
 comparisonKey:observationId,basis:WorkflowRehearsalRepeatabilityInput.shape.basis,selectionState:WorkflowRehearsalRepeatabilityInput.shape.selectionState,
 rows:z.array(row.extend({check:z.enum(["stable_pass","stable_fail","pass_to_fail","fail_to_pass","incomparable"])})).max(24),
 counts:z.strictObject({selected:n,comparable:n,stablePass:n,stableFail:n,passToFail:n,failToPass:n,incomparable:n,unknownPairs:n,notExecutedPairs:n,inconclusivePairs:n}),
 changedOutcomeSharePercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof WorkflowRehearsalRepeatabilityFindings>;
export function assessWorkflowRehearsalRepeatability(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
 const s=WorkflowRehearsalRepeatabilityInput.parse(raw);
 const rows=s.rows.map(r=>{
  const check=r.first==="observed_pass"?(r.repeat==="observed_pass"?"stable_pass" as const:r.repeat==="observed_fail"?"pass_to_fail" as const:"incomparable" as const):r.first==="observed_fail"?(r.repeat==="observed_fail"?"stable_fail" as const:r.repeat==="observed_pass"?"fail_to_pass" as const:"incomparable" as const):"incomparable" as const;
  return {...r,check};
 }).sort((a,b)=>compare(a.alias,b.alias));
 const stablePass=rows.filter(r=>r.check==="stable_pass").length,stableFail=rows.filter(r=>r.check==="stable_fail").length,passToFail=rows.filter(r=>r.check==="pass_to_fail").length,failToPass=rows.filter(r=>r.check==="fail_to_pass").length;
 const comparable=stablePass+stableFail+passToFail+failToPass;
 const counts={selected:rows.length,comparable,stablePass,stableFail,passToFail,failToPass,incomparable:rows.length-comparable,unknownPairs:rows.filter(r=>r.first==="unknown"||r.repeat==="unknown").length,notExecutedPairs:rows.filter(r=>r.first==="not_executed"||r.repeat==="not_executed").length,inconclusivePairs:rows.filter(r=>r.first==="inconclusive"||r.repeat==="inconclusive").length};
 const findings=WorkflowRehearsalRepeatabilityFindings.parse({comparisonKey:s.comparisonKey,basis:s.basis,selectionState:s.selectionState,rows,counts,changedOutcomeSharePercent:comparable?pct(passToFail+failToPass,comparable):null});
 if(findings.changedOutcomeSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
 const coverage=comparable/counts.selected,partial=s.selectionState!=="complete"||counts.incomparable>0;
 return snapshotReport({
 tool:TOOL,scope:{scope:s.scopeAlias,captured_at:s.capturedAt,source:"supplied anonymous ordinary rehearsal outcome pairs"},
 decision:{verdict:partial?"partial_rehearsal_repeat_observations":"observed_rehearsal_repeat_comparison",headline:(passToFail+failToPass)+" / "+comparable+" comparable supplied rehearsal pairs changed their observed binary outcome.",score:findings.changedOutcomeSharePercent,score_semantics:"Changed binary outcome pairs / comparable supplied rehearsal pairs (%); not failure probability, workflow readiness or approval.",confidence:coverage,counts,rationale:["Compare only two determinate observed outcomes under matching operator-attested criteria. Stable failure is distinct from stable pass. Unknown, unexecuted and inconclusive reasons may overlap."]},
 sources:[{source:"supplied_rehearsal_pairs",status:partial?"degraded":"ok",records:rows.length}],
 degraded:partial?[{source:"supplied_rehearsal_pairs",code:"partial_data",reason:"Incomplete selection or incomparable rehearsal outcomes.",impact:"No inference for incomparable supplied pairs.",confidence_penalty:1-coverage}]:[],
 affected:[],impact:"Descriptive rehearsal evidence only; no live response workflow discovery, selection, execution, effectiveness or readiness conclusion.",
 skillPath:"packages/pagerduty/src/tools/tl_workflow_finder/MIGRATION.md",rules:["Supply one anonymous pair per scenario with comparable ordinary rehearsal criteria.","No outcome is inferred from a skipped, inconclusive or missing execution. Repeatability of observed outcomes is not proof of success.","No actual workflow, incident or team identifiers, prerequisites, runbooks, commands, provider access or changes."],findings,
 },now);
}
