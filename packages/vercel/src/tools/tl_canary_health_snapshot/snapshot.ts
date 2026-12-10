import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const CANARY_CHECK_SNAPSHOT_TOOL="vercel_canary_check_evidence_snapshot";
const state=z.enum(["passed","failed","pending","skipped","unknown"]);
const check=z.strictObject({alias:observationId,state});
export const CanaryCheckSnapshotInput=z.strictObject({
  rolloutAlias:observationId,capturedAt:epochSeconds,
  stageState:z.enum(["active","inactive","unknown"]),
  deploymentState:z.enum(["ready","building","error","cancelled","unknown"]),
  selectionState:z.enum(["complete","partial"]),
  checks:z.array(check).min(1).max(40),
}).superRefine((s,ctx)=>{
  if(new Set(s.checks.map(r=>r.alias)).size!==s.checks.length)
    ctx.addIssue({code:"custom",message:"Duplicate selected check alias"});
});
const n=z.number().int().nonnegative();
export const CanaryCheckSnapshotFindings=z.strictObject({
  stageState:CanaryCheckSnapshotInput.shape.stageState,deploymentState:CanaryCheckSnapshotInput.shape.deploymentState,
  selectionState:CanaryCheckSnapshotInput.shape.selectionState,checks:CanaryCheckSnapshotInput.shape.checks,
  counts:z.strictObject({selected:n,known:n,passed:n,failed:n,pending:n,skipped:n,unknown:n}),
  observedPassedPercent:z.number().min(0).max(100),
});
type Findings=z.infer<typeof CanaryCheckSnapshotFindings>;
export function assessCanaryCheckSnapshot(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
  const s=CanaryCheckSnapshotInput.parse(raw);
  const checks=[...s.checks].sort((a,b)=>compare(a.alias,b.alias));
  const selected=checks.length;
  const counts={selected,known:checks.filter(r=>r.state!=="unknown").length,
    passed:checks.filter(r=>r.state==="passed").length,failed:checks.filter(r=>r.state==="failed").length,
    pending:checks.filter(r=>r.state==="pending").length,skipped:checks.filter(r=>r.state==="skipped").length,unknown:checks.filter(r=>r.state==="unknown").length};
  const findings=CanaryCheckSnapshotFindings.parse({
    stageState:s.stageState,deploymentState:s.deploymentState,selectionState:s.selectionState,
    checks,counts,observedPassedPercent:pct(counts.passed,selected),
  });
  if(!counts.known)return {kind:"not_scored",reason:"insufficient_evidence",findings};
  const coverage=counts.known/selected;
  const partial=s.selectionState!=="complete"||counts.unknown>0||s.stageState==="unknown"||s.deploymentState==="unknown";
  const unresolved=counts.pending+counts.skipped+counts.unknown;
  const review=counts.failed>0||s.deploymentState==="error"||s.deploymentState==="cancelled";
  const affected=checks.filter(r=>r.state==="failed").map(r=>r.alias);
  const verdict=review?"observed_check_or_deployment_review":partial?"partial_check_evidence":unresolved?"checks_not_all_observed_passed":"all_selected_checks_observed_passed";
  return snapshotReport({
    tool:CANARY_CHECK_SNAPSHOT_TOOL,scope:{rollout:s.rolloutAlias,captured_at:s.capturedAt,source:"supplied selected check and lifecycle observations"},
    decision:{verdict,headline:counts.passed+" / "+selected+" selected checks have an observed passing result.",
      score:findings.observedPassedPercent,score_semantics:"Observed passing / selected checks (%); not failure rate, runtime health or rollout approval.",
      confidence:coverage,counts,rationale:["Pending, skipped and unknown checks do not constitute observed passes. Lifecycle observations are separate from check results. Selection completeness is operator-attested."]},
    sources:[{source:"supplied_check_states",status:partial?"degraded":"ok",records:selected}],
    degraded:partial?[{source:"supplied_check_states",code:"partial_data",reason:"Selected check manifest or lifecycle evidence incomplete.",impact:"No extrapolation beyond supplied checks.",confidence_penalty:1-coverage}]:[],
    affected,impact:"Descriptive check evidence only; no deployment or traffic-routing readiness determination.",
    skillPath:"packages/vercel/src/tools/tl_canary_health_snapshot/MIGRATION.md",
    rules:["Use explicit selected check aliases for a single supplied rollout observation.","Missing, skipped and pending checks are not passes.","Even all observed checks passing is not authorization, approval or an actual health conclusion."],
    findings,nextAction:review||partial||unresolved||s.stageState!=="active"||s.deploymentState!=="ready"?{action:"Review the supplied check and lifecycle evidence.",why:"Only an independent authorized release process can evaluate the complete release criteria."}:undefined,
  },now);
}
