// Bounded supplemental offline analysis. No provider client.
import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const TOOL="supabase_projected_connection_budget_snapshot";
const n=z.number().int().min(0).max(1_000_000_000);
const row=z.strictObject({alias:observationId,budget:n.nullable(),observed:n.nullable(),additional:n.nullable()});
export const ProjectedConnectionBudgetInput=z.strictObject({
 scopeAlias:observationId,capturedAt:epochSeconds,selectionState:z.enum(["complete","partial"]),basis:z.literal("matching_nonoverlapping_connection_budget"),
 rows:z.array(row).min(1).max(24),
}).superRefine((s,ctx)=>{
 if(new Set(s.rows.map(r=>r.alias)).size!==s.rows.length)ctx.addIssue({code:"custom",message:"Duplicate alias"});
});
export const ProjectedConnectionBudgetFindings=z.strictObject({
 basis:ProjectedConnectionBudgetInput.shape.basis,selectionState:ProjectedConnectionBudgetInput.shape.selectionState,
 rows:z.array(row.extend({projected:z.number().int().min(0).max(2_000_000_000).nullable(),remaining:z.number().int().min(-2_000_000_000).max(1_000_000_000).nullable(),check:z.enum(["unknown","within_budget","exceeds_budget"])})).max(24),
 counts:z.strictObject({selected:n,comparable:n,unknown:n,withinBudget:n,exceedsBudget:n}),
 exceedSharePercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof ProjectedConnectionBudgetFindings>;
export function assessProjectedConnectionBudget(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
 const s=ProjectedConnectionBudgetInput.parse(raw);
 const rows=s.rows.map(r=>{
  if(r.budget===null||r.observed===null||r.additional===null)return {...r,projected:null,remaining:null,check:"unknown" as const};
  const projected=r.observed+r.additional,remaining=r.budget-projected;
  return {...r,projected,remaining,check:remaining<0?"exceeds_budget" as const:"within_budget" as const};
 }).sort((a,b)=>compare(a.alias,b.alias));
 const comparable=rows.filter(r=>r.check!=="unknown").length,exceedsBudget=rows.filter(r=>r.check==="exceeds_budget").length;
 const counts={selected:rows.length,comparable,unknown:rows.length-comparable,withinBudget:comparable-exceedsBudget,exceedsBudget};
 const findings=ProjectedConnectionBudgetFindings.parse({basis:s.basis,selectionState:s.selectionState,rows,counts,exceedSharePercent:comparable?pct(exceedsBudget,comparable):null});
 if(findings.exceedSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
 const coverage=comparable/counts.selected,partial=s.selectionState!=="complete"||counts.unknown>0;
 return snapshotReport({
 tool:TOOL,scope:{scope:s.scopeAlias,captured_at:s.capturedAt,source:"supplied hypothetical connection budget observations"},
 decision:{verdict:partial?"partial_budget_comparison":"observed_budget_comparison",headline:exceedsBudget+" / "+comparable+" comparable projected counts exceed the supplied budget.",score:findings.exceedSharePercent,score_semantics:"Rows exceeding a supplied connection budget / comparable rows (%); not a capacity forecast or approval.",confidence:coverage,counts,rationale:["Projected count equals supplied observed count plus supplied hypothetical additional count. Compare exact integers. A measured zero budget is not missing."]},
 sources:[{source:"supplied_connection_budget",status:partial?"degraded":"ok",records:rows.length}],
 degraded:partial?[{source:"supplied_connection_budget",code:"partial_data",reason:"Incomplete selection or missing budget inputs.",impact:"No extrapolation beyond comparable rows.",confidence_penalty:1-coverage}]:[],
 affected:rows.filter(r=>r.check==="exceeds_budget").map(r=>r.alias),impact:"Hypothetical arithmetic against supplied budgets only; no actual available capacity, scaling readiness or provisioning decision.",
 skillPath:"packages/supabase/src/tools/tl_replica_scale_readiness/MIGRATION.md",rules:["Supply counts using the same connection basis and capture time; additional demand is a hypothetical operator input, not a prediction.","Do not add overlapping allocations or infer capacity from configuration alone.","No resource identifiers, SQL, credentials, provider calls or changes."],findings,
 },now);
}
