// Descriptive duration analysis of supplied ordinary CI check observations.
import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const TOOL="vercel_check_duration_snapshot";
const n=z.number().int().min(0).max(4_102_444_800);
const row=z.strictObject({alias:observationId,state:z.enum(["completed","running","not_started","unknown"]),startedAt:epochSeconds.nullable(),finishedAt:epochSeconds.nullable(),budgetSeconds:n.min(1)});
export const CheckDurationInput=z.strictObject({
 scopeAlias:observationId,capturedAt:epochSeconds,selectionState:z.enum(["complete","partial"]),basis:z.literal("supplied_ordinary_ci_check_execution_times"),rows:z.array(row).min(1).max(24),
}).superRefine((s,ctx)=>{
 if(new Set(s.rows.map(r=>r.alias)).size!==s.rows.length)ctx.addIssue({code:"custom",message:"Duplicate observation alias"});
 for(const r of s.rows){
  const a=r.startedAt,b=r.finishedAt;
  if((r.state==="completed"&&(a===null||b===null))||(r.state==="running"&&(a===null||b!==null))||((r.state==="not_started"||r.state==="unknown")&&(a!==null||b!==null))||(a!==null&&a>s.capturedAt)||(b!==null&&(b>s.capturedAt||a===null||b<a)))ctx.addIssue({code:"custom",message:"Inconsistent check timestamp or state"});
 }
});
export const CheckDurationFindings=z.strictObject({
 basis:CheckDurationInput.shape.basis,selectionState:CheckDurationInput.shape.selectionState,
 rows:z.array(row.extend({durationSeconds:n.nullable(),excessSeconds:n.nullable(),check:z.enum(["within_budget","over_budget","running","not_started","unknown"])})).max(24),
 counts:z.strictObject({selected:n,comparable:n,withinBudget:n,overBudget:n,running:n,notStarted:n,unknown:n}),overBudgetSharePercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof CheckDurationFindings>;
export function assessCheckDuration(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
 const s=CheckDurationInput.parse(raw);
 const rows=s.rows.map(r=>{
  if(r.state!=="completed"||r.startedAt===null||r.finishedAt===null)return {...r,durationSeconds:null,excessSeconds:null,check:r.state==="running"?"running" as const:r.state==="not_started"?"not_started" as const:"unknown" as const};
  const durationSeconds=r.finishedAt-r.startedAt;
  return {...r,durationSeconds,excessSeconds:Math.max(0,durationSeconds-r.budgetSeconds),check:durationSeconds>r.budgetSeconds?"over_budget" as const:"within_budget" as const};
 }).sort((a,b)=>compare(a.alias,b.alias));
 const withinBudget=rows.filter(r=>r.check==="within_budget").length,overBudget=rows.filter(r=>r.check==="over_budget").length,running=rows.filter(r=>r.check==="running").length,notStarted=rows.filter(r=>r.check==="not_started").length,unknown=rows.filter(r=>r.check==="unknown").length;
 const counts={selected:rows.length,comparable:withinBudget+overBudget,withinBudget,overBudget,running,notStarted,unknown};
 const findings=CheckDurationFindings.parse({basis:s.basis,selectionState:s.selectionState,rows,counts,overBudgetSharePercent:counts.comparable?pct(overBudget,counts.comparable):null});
 if(findings.overBudgetSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
 const coverage=counts.comparable/counts.selected,partial=s.selectionState!=="complete"||counts.comparable!==counts.selected;
 return snapshotReport({
 tool:TOOL,scope:{scope:s.scopeAlias,captured_at:s.capturedAt,source:"supplied anonymous ordinary CI check execution observations"},
 decision:{verdict:partial?"partial_check_duration_observations":"observed_check_duration_comparison",headline:overBudget+" / "+counts.comparable+" completed supplied checks exceeded their supplied duration budgets.",score:findings.overBudgetSharePercent,score_semantics:"Over-budget completed checks / comparable supplied completed checks (%); not failure rate, check outcome or promotion readiness.",confidence:coverage,counts,rationale:["Use completed execution intervals only. Duration equal to budget is within budget. Running checks have no completed duration; no inferred result or timing prediction."]},
 sources:[{source:"supplied_check_durations",status:partial?"degraded":"ok",records:rows.length}],
 degraded:partial?[{source:"supplied_check_durations",code:"partial_data",reason:"Incomplete selection or completed durations unavailable.",impact:"No extrapolation beyond comparable completed checks.",confidence_penalty:1-coverage}]:[],
 affected:[],impact:"Descriptive timing comparison only; no check success, security assessment, release approval or operational recommendation.",
 skillPath:"packages/vercel/src/tools/tl_check_gated_promotion/MIGRATION.md",rules:["Supply matching execution timestamp definitions and an operator-defined duration budget per ordinary CI check.","Completion is not success. Running and unstarted checks do not enter the denominator.","No actual check names, deployment or project identifiers, logs, configuration, provider access or changes."],findings,
 },now);
}
