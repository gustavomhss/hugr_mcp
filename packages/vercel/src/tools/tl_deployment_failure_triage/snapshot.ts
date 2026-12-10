// Descriptive selected deployment-attempt outcomes only.
import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const DEPLOYMENT_OUTCOME_SNAPSHOT_TOOL="vercel_deployment_outcome_snapshot";
const count=z.number().int().nonnegative();
const target=z.enum(["production","preview","unknown"]);
const outcome=z.enum(["succeeded","failed","cancelled","pending","unknown"]);
const attempt=z.strictObject({alias:observationId,target,outcome});
export const DeploymentOutcomeSnapshotInput=z.strictObject({
  scopeAlias:observationId,windowStart:epochSeconds,windowEnd:epochSeconds,
  basis:z.literal("distinct_selected_deployment_attempts"),
  selectionState:z.enum(["complete","partial"]),
  attempts:z.array(attempt).min(1).max(40),
}).superRefine((s,ctx)=>{
  if(s.windowStart>=s.windowEnd)ctx.addIssue({code:"custom",message:"Require ordered nonempty window"});
  if(new Set(s.attempts.map(r=>r.alias)).size!==s.attempts.length)ctx.addIssue({code:"custom",message:"Duplicate deployment attempt alias"});
});
const countsSchema=z.strictObject({selected:count,succeeded:count,failed:count,cancelled:count,pending:count,unknown:count,comparable:count});
const group=countsSchema.extend({target,observedFailurePercent:z.number().min(0).max(100).nullable()});
export const DeploymentOutcomeSnapshotFindings=z.strictObject({
  basis:DeploymentOutcomeSnapshotInput.shape.basis,selectionState:DeploymentOutcomeSnapshotInput.shape.selectionState,
  attempts:DeploymentOutcomeSnapshotInput.shape.attempts,counts:countsSchema,
  groups:z.array(group).length(3),observedFailurePercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof DeploymentOutcomeSnapshotFindings>;
type Attempt=z.infer<typeof attempt>;
function summarize(rows:Attempt[]){
  const succeeded=rows.filter(r=>r.outcome==="succeeded").length,failed=rows.filter(r=>r.outcome==="failed").length;
  return {selected:rows.length,succeeded,failed,cancelled:rows.filter(r=>r.outcome==="cancelled").length,
    pending:rows.filter(r=>r.outcome==="pending").length,unknown:rows.filter(r=>r.outcome==="unknown").length,comparable:succeeded+failed};
}
const failurePercent=(c:ReturnType<typeof summarize>)=>c.comparable?pct(c.failed,c.comparable):null;
export function assessDeploymentOutcomeSnapshot(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
  const s=DeploymentOutcomeSnapshotInput.parse(raw);
  const attempts=[...s.attempts].sort((a,b)=>compare(a.alias,b.alias)),counts=summarize(attempts);
  const groups=(["production","preview","unknown"] as const).map(t=>{
    const c=summarize(attempts.filter(r=>r.target===t));
    return {target:t,...c,observedFailurePercent:failurePercent(c)};
  });
  const findings=DeploymentOutcomeSnapshotFindings.parse({basis:s.basis,selectionState:s.selectionState,attempts,counts,groups,observedFailurePercent:failurePercent(counts)});
  if(findings.observedFailurePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
  const coverage=counts.comparable/counts.selected;
  const partial=s.selectionState!=="complete"||counts.comparable!==counts.selected||groups[2]!.selected>0;
  const affected=attempts.filter(r=>r.outcome==="failed").map(r=>r.alias);
  return snapshotReport({
    tool:DEPLOYMENT_OUTCOME_SNAPSHOT_TOOL,scope:{scope:s.scopeAlias,window_start:s.windowStart,window_end:s.windowEnd,source:"supplied distinct selected deployment attempts"},
    decision:{verdict:partial?"partial_deployment_outcomes":affected.length?"observed_failed_attempts":"observed_successful_attempts",
      headline:counts.failed+" / "+counts.comparable+" comparable selected deployment attempts have an observed failed outcome.",
      score:findings.observedFailurePercent,score_semantics:"Failed / (succeeded + failed) selected attempts (%); not runtime error rate or availability.",
      confidence:coverage,counts,rationale:["Only observed succeeded and failed outcomes enter the comparison. Cancelled, pending and unknown remain separate. Unknown target is not preview or production."]},
    sources:[{source:"supplied_deployment_attempt_outcomes",status:partial?"degraded":"ok",records:counts.selected}],
    degraded:partial?[{source:"supplied_deployment_attempt_outcomes",code:"partial_data",reason:"Incomplete selection, non-comparable outcomes or unknown target.",impact:"No extrapolation beyond observed outcomes or known targets.",confidence_penalty:1-coverage}]:[],
    affected,impact:"Selected build/deployment outcomes only; production traffic, regression causation, runtime health and rollback suitability are unknown.",
    skillPath:"packages/vercel/src/tools/tl_deployment_failure_triage/MIGRATION.md",
    rules:["Supply distinct normalized attempt aliases in one declared observation window.","Do not treat cancelled or unfinished attempts as successful or failed.","No provider queries, log inspection, rollback recommendation or changes."],
    findings,nextAction:partial||affected.length?{action:"Review the supplied attempt outcomes and complete the missing observations.",why:"Attempt outcomes alone cannot establish production impact or cause."}:undefined,
  },now);
}
