// Bounded supplemental offline analysis. No provider client.
import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const TOOL="vercel_release_flag_comparison_snapshot";
const n=z.number().int().min(0).max(24);
const flagState=z.enum(["enabled","disabled","confirmed_absent","unknown"]);
const row=z.strictObject({alias:observationId,expected:flagState,observed:flagState});
export const ReleaseFlagComparisonInput=z.strictObject({
 scopeAlias:observationId,capturedAt:epochSeconds,selectionState:z.enum(["complete","partial"]),basis:z.literal("matching_nonsecurity_release_flags"),rows:z.array(row).min(1).max(24),
}).superRefine((s,ctx)=>{
 if(new Set(s.rows.map(r=>r.alias)).size!==s.rows.length)ctx.addIssue({code:"custom",message:"Duplicate alias"});
});
export const ReleaseFlagComparisonFindings=z.strictObject({
 basis:ReleaseFlagComparisonInput.shape.basis,selectionState:ReleaseFlagComparisonInput.shape.selectionState,
 rows:z.array(row.extend({check:z.enum(["unknown","matched","different"])})).max(24),
 counts:z.strictObject({selected:n,comparable:n,unknown:n,matched:n,different:n}),
 differenceSharePercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof ReleaseFlagComparisonFindings>;
export function assessReleaseFlagComparison(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
 const s=ReleaseFlagComparisonInput.parse(raw);
 const rows=s.rows.map(r=>({...r,check:r.expected==="unknown"||r.observed==="unknown"?"unknown" as const:r.expected===r.observed?"matched" as const:"different" as const})).sort((a,b)=>compare(a.alias,b.alias));
 const comparable=rows.filter(r=>r.check!=="unknown").length,different=rows.filter(r=>r.check==="different").length;
 const counts={selected:rows.length,comparable,unknown:rows.length-comparable,matched:comparable-different,different};
 const findings=ReleaseFlagComparisonFindings.parse({basis:s.basis,selectionState:s.selectionState,rows,counts,differenceSharePercent:comparable?pct(different,comparable):null});
 if(findings.differenceSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
 const coverage=comparable/counts.selected,partial=s.selectionState!=="complete"||counts.unknown>0;
 return snapshotReport({
 tool:TOOL,scope:{scope:s.scopeAlias,captured_at:s.capturedAt,source:"supplied normalized nonsecurity release flag observations"},
 decision:{verdict:partial?"partial_flag_comparison":"observed_flag_comparison",headline:different+" / "+comparable+" comparable supplied release flag pairs differ.",score:findings.differenceSharePercent,score_semantics:"Differing observed pairs / comparable selected pairs (%); not rollout readiness or propagation cause.",confidence:coverage,counts,rationale:["Compare only supplied pairs from the same declared release scope. Confirmed absence is not disabled or unknown; incomplete retrieval must be unknown."]},
 sources:[{source:"supplied_release_flag_pairs",status:partial?"degraded":"ok",records:rows.length}],
 degraded:partial?[{source:"supplied_release_flag_pairs",code:"partial_data",reason:"Incomplete selection or unknown pair states.",impact:"No extrapolation beyond comparable observations.",confidence_penalty:1-coverage}]:[],
 affected:rows.filter(r=>r.check==="different").map(r=>r.alias),impact:"Descriptive comparison of ordinary release flags only; no security-control evaluation, runtime access, rollout approval or deployment action.",
 skillPath:"packages/vercel/src/tools/tl_feature_flag_deployment_state/MIGRATION.md",rules:["Use anonymous nonsecurity feature release aliases with matching scope and time.","Confirmed absence requires affirmative observation; incomplete retrieval is unknown.","No actual flag names, targeting rules, secrets, deployment identifiers, URLs, provider access or changes."],findings,
 },now);
}
