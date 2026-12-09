import { z } from "zod";
import { observationId,currencyCode,epochSeconds,nonnegativeMinor,pct,compare,snapshotReport,type SnapshotReport } from "../../offline/snapshot-report.js";

export const PRICE_SNAPSHOT_TOOL="stripe_price_migration_snapshot";
const priceId=z.string().min(1).max(48).regex(/^[a-zA-Z0-9_-]+$/);
const invoice=z.strictObject({
  priceId,
  periodStart:epochSeconds,
  createdAt:epochSeconds,
  currency:currencyCode,
  quantity:z.number().int().min(1).max(1000),
  subtotalMinor:nonnegativeMinor,
  basis:z.enum(["undiscounted_flat_subtotal","unsupported"]),
});
const item=z.strictObject({
  id:observationId,
  beforePriceId:priceId.nullable(),
  currentPriceId:priceId.nullable(),
  invoice:invoice.nullable(),
});
export const PriceSnapshotInput=z.strictObject({
  cutover:epochSeconds,
  asOf:epochSeconds,
  oldPriceId:priceId,
  target:z.strictObject({priceId,currency:currencyCode,unitAmountMinor:nonnegativeMinor.max(1_000_000_000)}),
  items:z.array(item).min(1).max(24),
}).superRefine((s,ctx)=>{
  if(s.cutover>s.asOf||s.oldPriceId===s.target.priceId)ctx.addIssue({code:"custom",message:"Invalid migration boundary or identical price IDs"});
  if(new Set(s.items.map(i=>i.id)).size!==s.items.length)ctx.addIssue({code:"custom",message:"Duplicate cohort item"});
  for(const i of s.items)if(i.invoice&&(i.invoice.createdAt>s.asOf||i.invoice.periodStart>s.asOf))ctx.addIssue({code:"custom",message:"Invoice after snapshot cutoff"});
});
const migrationState=z.enum(["migrated","still_old","unexpected_price","baseline_not_old","unknown"]);
const invoiceState=z.enum(["not_supplied","not_migrated","pre_cutover","unsupported_basis","currency_mismatch","price_mismatch","amount_mismatch","matches"]);
export const PriceSnapshotFindings=z.strictObject({
  oldPriceId:priceId,
  target:PriceSnapshotInput.shape.target,
  items:z.array(item.extend({migration:migrationState,invoiceCheck:invoiceState,expectedSubtotalMinor:nonnegativeMinor.nullable()})).max(24),
  counts:z.strictObject({
    selected:z.number().int().nonnegative(),
    assessable:z.number().int().nonnegative(),
    migrated:z.number().int().nonnegative(),
    invoiceComparable:z.number().int().nonnegative(),
    invoiceMatches:z.number().int().nonnegative(),
  }),
  migrationPercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof PriceSnapshotFindings>;
type Row=Findings["items"][number];

/** Verify explicitly supplied stable subscription-item mappings, not the
 * union of two price lists. Compare eligible line subtotals, never invoice totals.
 */
export function assessPriceSnapshot(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
  const s=PriceSnapshotInput.parse(raw);
  const rows:Row[]=s.items.map(i=>{
    const migration:Row["migration"]=i.beforePriceId===null?"unknown":
      i.beforePriceId!==s.oldPriceId?"baseline_not_old":
      i.currentPriceId===null?"unknown":
      i.currentPriceId===s.target.priceId?"migrated":
      i.currentPriceId===s.oldPriceId?"still_old":"unexpected_price";
    let invoiceCheck:Row["invoiceCheck"]="not_supplied",expectedSubtotalMinor:number|null=null;
    if(i.invoice){
      const l=i.invoice;
      if(migration!=="migrated")invoiceCheck="not_migrated";
      else if(l.periodStart<s.cutover||l.createdAt<s.cutover)invoiceCheck="pre_cutover";
      else if(l.basis!=="undiscounted_flat_subtotal")invoiceCheck="unsupported_basis";
      else if(l.currency!==s.target.currency)invoiceCheck="currency_mismatch";
      else if(l.priceId!==s.target.priceId)invoiceCheck="price_mismatch";
      else{
        expectedSubtotalMinor=l.quantity*s.target.unitAmountMinor;
        invoiceCheck=l.subtotalMinor===expectedSubtotalMinor?"matches":"amount_mismatch";
      }
    }
    return {...i,migration,invoiceCheck,expectedSubtotalMinor};
  }).sort((a,b)=>compare(a.id,b.id));
  const selected=rows.length;
  const assessable=rows.filter(r=>["migrated","still_old","unexpected_price"].includes(r.migration)).length;
  const migrated=rows.filter(r=>r.migration==="migrated").length;
  const invoiceComparable=rows.filter(r=>r.expectedSubtotalMinor!==null).length;
  const invoiceMatches=rows.filter(r=>r.invoiceCheck==="matches").length;
  const counts={selected,assessable,migrated,invoiceComparable,invoiceMatches};
  const findings=PriceSnapshotFindings.parse({oldPriceId:s.oldPriceId,target:s.target,items:rows,counts,migrationPercent:assessable?pct(migrated,assessable):null});
  if(findings.migrationPercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
  const unresolved=selected-assessable;
  const review=rows.filter(r=>r.migration!=="migrated"||["currency_mismatch","price_mismatch","amount_mismatch"].includes(r.invoiceCheck)).map(r=>r.id);
  return snapshotReport({
    tool:PRICE_SNAPSHOT_TOOL,scope:{cutover:s.cutover,as_of:s.asOf,source:"operator-supplied item snapshot"},
    decision:{verdict:unresolved?"partial_cohort":migrated<assessable?"migration_incomplete":invoiceMatches<invoiceComparable||review.length?"invoice_review_needed":"observed_price_state_complete",
      headline:migrated+" / "+assessable+" assessable items on target price; "+invoiceMatches+" / "+invoiceComparable+" comparable lines match.",
      score:findings.migrationPercent,score_semantics:"Migrated / assessable items (%), not billing correctness.",
      confidence:assessable/selected,counts,
      rationale:["Baseline and current observations must refer to the same supplied item. Invoice checks are separate and limited to eligible supplied lines."]},
    sources:[{source:"supplied_cohort",status:unresolved?"degraded":"ok",records:selected}],
    degraded:unresolved?[{source:"supplied_cohort",code:"partial_data",reason:"Missing observations or item not confirmed on old price.",impact:"Excluded from migration denominator.",confidence_penalty:unresolved/selected}]:[],
    affected:review,impact:"Items marked for review; no loss, refund or invoice-total claim.",
    skillPath:"packages/stripe/src/tools/tl_price_migration_verifier/MIGRATION.md",
    rules:["No provider lookup or mutation.","Do not compare invoice totals to one line subtotal.","No account-wide or unsampled invoice claims."],
    findings,nextAction:review.length?{action:"Review supplied exception items and invoice evidence.",why:"Price state and eligible line subtotals are separate checks."}:undefined,
  },now);
}
