// Offline aggregate inventory count reconciliation; no reader lookup or configuration analysis.
import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const TOOL="stripe_terminal_inventory_count_snapshot";
const n=z.number().int().min(0).max(1_000_000_000);
const total=z.number().int().min(0).max(24_000_000_000);
const row=z.strictObject({alias:observationId,expectedCount:n.nullable(),observedCount:n.nullable(),observationState:z.enum(["complete","partial","unavailable"])});
export const TerminalInventoryCountInput=z.strictObject({
 scopeAlias:observationId,capturedAt:epochSeconds,selectionState:z.enum(["complete","partial"]),basis:z.literal("supplied_disjoint_aggregate_inventory_counts"),rows:z.array(row).min(1).max(24),
}).superRefine((s,ctx)=>{
 if(new Set(s.rows.map(r=>r.alias)).size!==s.rows.length)ctx.addIssue({code:"custom",message:"Duplicate alias"});
 for(const r of s.rows)if((r.observationState==="unavailable")!==(r.observedCount===null))ctx.addIssue({code:"custom",message:"Observation state/count mismatch"});
});
export const TerminalInventoryCountFindings=z.strictObject({
 basis:TerminalInventoryCountInput.shape.basis,selectionState:TerminalInventoryCountInput.shape.selectionState,
 rows:z.array(row.extend({difference:z.number().int().min(-1_000_000_000).max(1_000_000_000).nullable(),check:z.enum(["incomplete","matched","below_expected","above_expected"])})).max(24),
 counts:z.strictObject({selected:n,comparable:n,incomplete:n,matched:n,belowExpected:n,aboveExpected:n}),
 comparableTotals:z.strictObject({expected:total,observed:total,shortfall:total,excess:total}),
 mismatchSharePercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof TerminalInventoryCountFindings>;
export function assessTerminalInventoryCount(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
 const s=TerminalInventoryCountInput.parse(raw);
 const rows=s.rows.map(r=>{
  if(r.observationState!=="complete"||r.expectedCount===null||r.observedCount===null)return {...r,difference:null,check:"incomplete" as const};
  const difference=r.observedCount-r.expectedCount;
  return {...r,difference,check:difference===0?"matched" as const:difference<0?"below_expected" as const:"above_expected" as const};
 }).sort((a,b)=>compare(a.alias,b.alias));
 const comparableRows=rows.filter(r=>r.difference!==null);
 const comparable=comparableRows.length,belowExpected=rows.filter(r=>r.check==="below_expected").length,aboveExpected=rows.filter(r=>r.check==="above_expected").length;
 const counts={selected:rows.length,comparable,incomplete:rows.length-comparable,matched:comparable-belowExpected-aboveExpected,belowExpected,aboveExpected};
 const comparableTotals={expected:comparableRows.reduce((v,r)=>v+r.expectedCount!,0),observed:comparableRows.reduce((v,r)=>v+r.observedCount!,0),shortfall:comparableRows.reduce((v,r)=>v+Math.max(0,-r.difference!),0),excess:comparableRows.reduce((v,r)=>v+Math.max(0,r.difference!),0)};
 const findings=TerminalInventoryCountFindings.parse({basis:s.basis,selectionState:s.selectionState,rows,counts,comparableTotals,mismatchSharePercent:comparable?pct(belowExpected+aboveExpected,comparable):null});
 if(findings.mismatchSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
 const coverage=comparable/counts.selected,partial=s.selectionState!=="complete"||counts.incomplete>0;
 return snapshotReport({
 tool:TOOL,scope:{scope:s.scopeAlias,captured_at:s.capturedAt,source:"supplied anonymous aggregate inventory counts"},
 decision:{verdict:partial?"partial_inventory_count_comparison":"observed_inventory_count_comparison",headline:(belowExpected+aboveExpected)+" / "+comparable+" comparable supplied aggregate inventory counts differ.",score:findings.mismatchSharePercent,score_semantics:"Count-mismatched rows / comparable selected rows (%); not device compliance or operational readiness.",confidence:coverage,counts,rationale:["Use disjoint aggregate count cohorts and compare only complete observations with known expected counts. Report shortfall and excess separately; they cannot cancel in mismatch counts."]},
 sources:[{source:"supplied_inventory_counts",status:partial?"degraded":"ok",records:rows.length}],
 degraded:partial?[{source:"supplied_inventory_counts",code:"partial_data",reason:"Incomplete selection or count observations.",impact:"No extrapolation beyond comparable cohorts.",confidence_penalty:1-coverage}]:[],
 affected:[],impact:"Descriptive aggregate inventory arithmetic only; no device identity, location, configuration compliance, payment processing or readiness assessment.",
 skillPath:"packages/stripe/src/tools/tl_terminal_fleet_audit/MIGRATION.md",rules:["Supply comparable disjoint aggregate count cohorts, without identities or location information.","Do not treat partial counts as complete or unknown counts as zero.","No reader IDs, configuration details, payment data, provider access or changes."],findings,
 },now);
}
