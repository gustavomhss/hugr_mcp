import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";

export const BASELINE_SNAPSHOT_TOOL="sentry_predeploy_issue_snapshot";
const count=z.number().int().min(0).max(1_000_000_000);
const project=z.strictObject({
  alias:observationId,
  state:z.enum(["complete","partial","not_found","unavailable"]),
  observedUnresolved:count.nullable(),
});
export const PredeploySnapshotInput=z.strictObject({
  releaseAlias:observationId,environmentAlias:observationId,
  capturedAt:epochSeconds,
  basis:z.literal("distinct_unresolved_issues"),
  reviewAbove:count,
  projects:z.array(project).min(1).max(40),
}).superRefine((s,ctx)=>{
  if(new Set(s.projects.map(r=>r.alias)).size!==s.projects.length)ctx.addIssue({code:"custom",message:"Duplicate project alias"});
  for(const r of s.projects){
    if((r.state==="complete"&&r.observedUnresolved===null)||
      ((r.state==="not_found"||r.state==="unavailable")&&r.observedUnresolved!==null))
      ctx.addIssue({code:"custom",message:"Inconsistent source state and count"});
  }
});
export const PredeploySnapshotFindings=z.strictObject({
  basis:PredeploySnapshotInput.shape.basis,reviewAbove:count,
  projects:z.array(project.extend({review:z.enum(["above_threshold","not_above_threshold","lower_bound_above_threshold","unknown"])})).max(40),
  counts:z.strictObject({
    selected:z.number().int().nonnegative(),complete:z.number().int().nonnegative(),
    aboveThresholdComplete:z.number().int().nonnegative(),reviewObserved:z.number().int().nonnegative(),
  }),
  observedLowerBound:z.number().int().nonnegative().max(40_000_000_000).nullable(),
  completeScopeTotal:z.number().int().nonnegative().max(40_000_000_000).nullable(),
  aboveThresholdPercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof PredeploySnapshotFindings>;
type Row=Findings["projects"][number];

/** Captures a supplied manifest-scoped count snapshot. A partial count is a
 * lower bound only when the operator has deduplicated distinct issue IDs.
 * It is not a release approval or an assessment of application security.
 */
export function assessPredeploySnapshot(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
  const s=PredeploySnapshotInput.parse(raw);
  const rows=s.projects.map<Row>(r=>({
    ...r,review:r.state==="complete"?(r.observedUnresolved!>s.reviewAbove?"above_threshold":"not_above_threshold"):
      r.state==="partial"&&r.observedUnresolved!==null&&r.observedUnresolved>s.reviewAbove?"lower_bound_above_threshold":"unknown",
  })).sort((a,b)=>compare(a.alias,b.alias));
  const selected=rows.length,complete=rows.filter(r=>r.state==="complete").length;
  const aboveThresholdComplete=rows.filter(r=>r.review==="above_threshold").length;
  const review=rows.filter(r=>r.review==="above_threshold"||r.review==="lower_bound_above_threshold").map(r=>r.alias);
  const observed=rows.filter(r=>r.observedUnresolved!==null);
  const sum=observed.reduce((n,r)=>n+r.observedUnresolved!,0);
  const counts={selected,complete,aboveThresholdComplete,reviewObserved:review.length};
  const findings=PredeploySnapshotFindings.parse({
    basis:s.basis,reviewAbove:s.reviewAbove,projects:rows,counts,
    observedLowerBound:observed.length?sum:null,completeScopeTotal:complete===selected?sum:null,
    aboveThresholdPercent:complete?pct(aboveThresholdComplete,complete):null,
  });
  if(findings.aboveThresholdPercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
  const missing=selected-complete;
  return snapshotReport({
    tool:BASELINE_SNAPSHOT_TOOL,scope:{release:s.releaseAlias,environment:s.environmentAlias,captured_at:s.capturedAt,source:"operator-supplied project counts"},
    decision:{verdict:missing?"partial_baseline":review.length?"review_threshold_exceeded":"observed_counts_within_threshold",
      headline:aboveThresholdComplete+" / "+complete+" complete project counts exceed the review threshold.",
      score:findings.aboveThresholdPercent,score_semantics:"Projects above threshold / complete selected projects (%); not release readiness.",
      confidence:complete/selected,counts,
      rationale:["Missing counts are not zero. Partial counts are lower bounds, not exact totals. The operator attests count scope and distinctness."]},
    sources:[{source:"supplied_project_counts",status:missing?"degraded":"ok",records:selected}],
    degraded:missing?[{source:"supplied_project_counts",code:"partial_data",reason:"Some manifest project counts are incomplete or unavailable.",impact:"No exact total for the whole selection.",confidence_penalty:missing/selected}]:[],
    affected:review,impact:"Observed count review flags only; no deployment approval, outage or financial claim.",
    skillPath:"packages/sentry/src/tools/tl_pre_deploy_baseline_snapshot/MIGRATION.md",
    rules:["Use the same environment and distinct-issue count basis for comparisons.","Do not infer release readiness or causal regression from a count.","Do not supply issue contents or credentials."],
    findings,nextAction:missing||review.length?{action:"Review flagged projects and obtain missing aggregate counts.",why:"The supplied snapshot does not certify deployment readiness."}:undefined,
  },now);
}
