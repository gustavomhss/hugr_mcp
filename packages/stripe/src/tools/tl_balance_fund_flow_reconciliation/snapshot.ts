import { z } from "zod";
import { observationId,currencyCode,epochSeconds,signedMinor,sourceState,pct,compare,snapshotReport,type SnapshotReport } from "../../offline/snapshot-report.js";

export const BALANCE_SNAPSHOT_TOOL="stripe_balance_reconciliation_snapshot";
const entry=z.strictObject({
  id:observationId,at:epochSeconds,
  kind:z.enum(["payment","refund","transfer","payout","fee","adjustment","other"]),
  grossMinor:signedMinor,feeMinor:signedMinor,netMinor:signedMinor,
});
const bucket=z.strictObject({
  currency:currencyCode,state:sourceState,
  openingMinor:signedMinor.nullable(),closingMinor:signedMinor.nullable(),
  entries:z.array(entry).max(40),
});
export const BalanceSnapshotInput=z.strictObject({
  windowStart:epochSeconds,windowEnd:epochSeconds,
  basis:z.literal("normalized_total_ledger"),
  currencies:z.array(bucket).min(1).max(4),
}).superRefine((s,ctx)=>{
  if(s.windowStart>=s.windowEnd)ctx.addIssue({code:"custom",message:"Invalid half-open reconciliation window"});
  if(new Set(s.currencies.map(c=>c.currency)).size!==s.currencies.length)ctx.addIssue({code:"custom",message:"Duplicate currency"});
  const rows=s.currencies.flatMap(c=>c.entries);
  if(rows.length>40||new Set(rows.map(r=>r.id)).size!==rows.length)ctx.addIssue({code:"custom",message:"Duplicate posting or total posting limit exceeded"});
  for(const c of s.currencies){
    if(c.state==="unavailable"&&c.entries.length)ctx.addIssue({code:"custom",message:"Unavailable source contains postings"});
    for(const r of c.entries)if(r.at<s.windowStart||r.at>=s.windowEnd||r.grossMinor-r.feeMinor!==r.netMinor)
      ctx.addIssue({code:"custom",message:"Out-of-window posting or invalid net equation"});
  }
});
const totalMinor=z.number().int().min(-50_000_000_000_000).max(50_000_000_000_000);
const row=bucket.extend({
  observedNetMinor:totalMinor.nullable(),expectedClosingMinor:totalMinor.nullable(),residualMinor:totalMinor.nullable(),
  result:z.enum(["reconciled","unreconciled","insufficient"]),
});
export const BalanceSnapshotFindings=z.strictObject({
  basis:z.literal("normalized_total_ledger"),
  currencies:z.array(row).max(4),
  counts:z.strictObject({selected:z.number().int().nonnegative(),assessable:z.number().int().nonnegative(),reconciled:z.number().int().nonnegative()}),
});
type Findings=z.infer<typeof BalanceSnapshotFindings>;
type Row=Findings["currencies"][number];

/** One posting stream only. A transfer or payout is already a signed ledger
 * entry when supplied; never subtract another transfer/payout list from it.
 * Opening and closing observations must use the same ledger basis and currency.
 */
export function assessBalanceSnapshot(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
  const s=BalanceSnapshotInput.parse(raw);
  const rows:Row[]=s.currencies.map(c=>{
    const observedNetMinor=c.state==="unavailable"?null:c.entries.reduce((sum,r)=>sum+r.netMinor,0);
    const complete=c.state==="complete"&&c.openingMinor!==null&&c.closingMinor!==null&&observedNetMinor!==null;
    const expectedClosingMinor=complete?c.openingMinor!+observedNetMinor!:null;
    const residualMinor=expectedClosingMinor===null?null:c.closingMinor!-expectedClosingMinor;
    return {...c,entries:[...c.entries].sort((a,b)=>a.at-b.at||compare(a.id,b.id)),observedNetMinor,expectedClosingMinor,residualMinor,
      result:residualMinor===null?"insufficient":residualMinor===0?"reconciled":"unreconciled"};
  }).sort((a,b)=>compare(a.currency,b.currency));
  const selected=rows.length,assessable=rows.filter(r=>r.result!=="insufficient").length,reconciled=rows.filter(r=>r.result==="reconciled").length;
  const counts={selected,assessable,reconciled};
  const findings=BalanceSnapshotFindings.parse({basis:s.basis,currencies:rows,counts});
  if(!assessable)return {kind:"not_scored",reason:"insufficient_evidence",findings};
  const unresolved=selected-assessable;
  const review=rows.filter(r=>r.result!=="reconciled").map(r=>r.currency);
  return snapshotReport({
    tool:BALANCE_SNAPSHOT_TOOL,scope:{window_start:s.windowStart,window_end_exclusive:s.windowEnd,source:"operator-supplied normalized ledger"},
    decision:{verdict:unresolved?"partial_reconciliation":reconciled===assessable?"observed_balances_reconcile":"residual_observed",
      headline:reconciled+" / "+assessable+" assessable currency ledgers reconcile.",
      score:pct(reconciled,assessable),score_semantics:"Reconciled / assessable currency ledgers (%), not amount recovered.",
      confidence:assessable/selected,counts,
      rationale:["Residual = supplied closing - (opening + sum of signed net postings). Never add separate transfer or payout totals."]},
    sources:[{source:"supplied_currency_ledgers",status:unresolved?"degraded":"ok",records:rows.reduce((n,r)=>n+r.entries.length,0)}],
    degraded:unresolved?[{source:"supplied_currency_ledgers",code:"partial_data",reason:"Incomplete posting stream or missing boundary balance.",impact:"Residual unknown for excluded currencies.",confidence_penalty:unresolved/selected}]:[],
    affected:review,impact:"Currency-specific residuals are accounting differences, not losses or fraud findings.",
    skillPath:"packages/stripe/src/tools/tl_balance_fund_flow_reconciliation/MIGRATION.md",
    rules:["Use one consistent ledger basis and half-open time window.","Keep currencies separate; all amounts are signed minor units.","No real provider or bank reconciliation claim."],
    findings,nextAction:review.length?{action:"Check missing postings and boundary balances in the supplied currencies.",why:"Incomplete evidence or a residual does not establish a cause."}:undefined,
  },now);
}
