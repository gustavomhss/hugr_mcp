// Historical amount reconciliation, not live dispute advice or prediction.
import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const TOOL="stripe_dispute_amount_reconciliation_snapshot";
const amount=z.number().int().min(0).max(10_000_000_000);
const total=z.number().int().min(0).max(240_000_000_000);
const count=z.number().int().min(0).max(24);
const row=z.strictObject({alias:observationId,disputedMinor:amount,wonMinor:amount,lostMinor:amount,openMinor:amount,otherClosedMinor:amount,unknownMinor:amount});
export const DisputeAmountReconciliationInput=z.strictObject({
 scopeAlias:observationId,windowStart:epochSeconds,windowEnd:epochSeconds,currency:z.string().regex(/^[A-Z]{3}$/),
 basis:z.literal("disjoint_normalized_historical_dispute_amounts"),selectionState:z.enum(["complete","partial"]),rows:z.array(row).min(1).max(24),
}).superRefine((s,ctx)=>{
 if(s.windowStart>=s.windowEnd||new Set(s.rows.map(r=>r.alias)).size!==s.rows.length)ctx.addIssue({code:"custom",message:"Invalid window or duplicate alias"});
 for(const r of s.rows)if(r.wonMinor+r.lostMinor+r.openMinor+r.otherClosedMinor+r.unknownMinor!==r.disputedMinor)ctx.addIssue({code:"custom",message:"Outcome amounts must partition disputed amount"});
});
export const DisputeAmountReconciliationFindings=z.strictObject({
 currency:DisputeAmountReconciliationInput.shape.currency,basis:DisputeAmountReconciliationInput.shape.basis,selectionState:DisputeAmountReconciliationInput.shape.selectionState,
 rows:z.array(row.extend({adjudicatedMinor:amount,lostAmountSharePercent:z.number().min(0).max(100).nullable()})).max(24),
 counts:z.strictObject({selectedCohorts:count,emptyCohorts:count}),
 amounts:z.strictObject({disputedMinor:total,wonMinor:total,lostMinor:total,openMinor:total,otherClosedMinor:total,unknownMinor:total,adjudicatedMinor:total}),
 lostAmountSharePercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof DisputeAmountReconciliationFindings>;
export function assessDisputeAmountReconciliation(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
 const s=DisputeAmountReconciliationInput.parse(raw);
 const rows=s.rows.map(r=>{const adjudicatedMinor=r.wonMinor+r.lostMinor;return {...r,adjudicatedMinor,lostAmountSharePercent:adjudicatedMinor?pct(r.lostMinor,adjudicatedMinor):null};}).sort((a,b)=>compare(a.alias,b.alias));
 const amounts={disputedMinor:rows.reduce((v,r)=>v+r.disputedMinor,0),wonMinor:rows.reduce((v,r)=>v+r.wonMinor,0),lostMinor:rows.reduce((v,r)=>v+r.lostMinor,0),openMinor:rows.reduce((v,r)=>v+r.openMinor,0),otherClosedMinor:rows.reduce((v,r)=>v+r.otherClosedMinor,0),unknownMinor:rows.reduce((v,r)=>v+r.unknownMinor,0),adjudicatedMinor:rows.reduce((v,r)=>v+r.adjudicatedMinor,0)};
 const counts={selectedCohorts:rows.length,emptyCohorts:rows.filter(r=>r.disputedMinor===0).length};
 const findings=DisputeAmountReconciliationFindings.parse({currency:s.currency,basis:s.basis,selectionState:s.selectionState,rows,counts,amounts,lostAmountSharePercent:amounts.adjudicatedMinor?pct(amounts.lostMinor,amounts.adjudicatedMinor):null});
 if(findings.lostAmountSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
 const coverage=amounts.adjudicatedMinor/amounts.disputedMinor,partial=s.selectionState!=="complete"||amounts.openMinor+amounts.otherClosedMinor+amounts.unknownMinor>0;
 return snapshotReport({
 tool:TOOL,scope:{scope:s.scopeAlias,window_start:s.windowStart,window_end:s.windowEnd,currency:s.currency,source:"supplied normalized historical dispute amount aggregates"},
 decision:{verdict:partial?"partial_dispute_amount_comparison":"observed_dispute_amount_comparison",headline:amounts.lostMinor+" / "+amounts.adjudicatedMinor+" supplied adjudicated minor units are classified lost.",score:findings.lostAmountSharePercent,score_semantics:"Lost amount / (won amount + lost amount) among supplied selected aggregates (%); not case win probability, net loss or financial advice.",confidence:coverage,counts,rationale:["Use disjoint normalized amounts in a single currency. Weight by adjudicated minor units; exclude open, other closed and unknown amounts. No inference about counts or settlement."]},
 sources:[{source:"supplied_dispute_amounts",status:partial?"degraded":"ok",records:rows.length}],
 degraded:partial?[{source:"supplied_dispute_amounts",code:"partial_data",reason:"Incomplete selection or non-adjudicated amounts.",impact:"No extrapolation beyond supplied adjudicated amounts.",confidence_penalty:1-coverage}]:[],
 affected:[],impact:"Historical normalized amount reconciliation only; no fees, cash settlement, actual loss, expected value, cause or recommendation.",
 skillPath:"packages/stripe/src/tools/tl_dispute_portfolio_review/MIGRATION.md",rules:["Use one currency and mutually exclusive, operator-attested aggregate outcome amounts.","Observed lost amount is not a net loss estimate; no fees, recoveries or cash flow are assessed.","No dispute IDs, customer or payment information, reason codes, provider access or actions."],findings,
 },now);
}
