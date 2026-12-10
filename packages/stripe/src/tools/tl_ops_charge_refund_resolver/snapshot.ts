// Offline reconciliation of explicitly supplied, normalized refund observations.
import { z } from "zod";
import { observationId,epochSeconds,sourceState,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const REFUND_REVIEW_SNAPSHOT_TOOL="stripe_refund_amount_review_snapshot";
const amount=z.number().int().min(0).max(1_000_000_000_000);
const count=z.number().int().nonnegative();
const observation=z.strictObject({
  alias:observationId,capturedMinor:amount.nullable(),expectedRefundMinor:amount.nullable(),
  refundState:sourceState,observedConfirmedMinor:amount.nullable(),observedPendingMinor:amount.nullable(),
});
export const RefundReviewSnapshotInput=z.strictObject({
  scopeAlias:observationId,capturedAt:epochSeconds,currency:z.string().regex(/^[A-Z]{3}$/),
  basis:z.literal("disjoint_confirmed_and_pending_refunds"),
  selectionState:z.enum(["complete","partial"]),
  cases:z.array(observation).min(1).max(24),
}).superRefine((s,ctx)=>{
  if(new Set(s.cases.map(r=>r.alias)).size!==s.cases.length)ctx.addIssue({code:"custom",message:"Duplicate observation alias"});
  for(const r of s.cases){
    const bothKnown=r.observedConfirmedMinor!==null&&r.observedPendingMinor!==null;
    if(r.refundState==="unavailable"?(r.observedConfirmedMinor!==null||r.observedPendingMinor!==null):!bothKnown)
      ctx.addIssue({code:"custom",message:"Refund state and observed amounts disagree"});
  }
});
const check=z.enum(["inconsistent_amounts","incomplete_observations","confirmed_matches_expectation","confirmed_below_expectation","confirmed_above_expectation"]);
export const RefundReviewSnapshotFindings=z.strictObject({
  currency:RefundReviewSnapshotInput.shape.currency,basis:RefundReviewSnapshotInput.shape.basis,
  selectionState:RefundReviewSnapshotInput.shape.selectionState,
  cases:z.array(observation.extend({check,confirmedDifferenceMinor:z.number().int().min(-1_000_000_000_000).max(1_000_000_000_000).nullable()})).max(24),
  counts:z.strictObject({selected:count,comparable:count,inconsistent:count,incomplete:count,matched:count,below:count,above:count}),
  observedComparableConfirmedMinor:z.number().int().min(0).max(24_000_000_000_000).nullable(),
  observedComparablePendingMinor:z.number().int().min(0).max(24_000_000_000_000).nullable(),
  comparableExpectedMinor:z.number().int().min(0).max(24_000_000_000_000).nullable(),
  differenceSharePercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof RefundReviewSnapshotFindings>;
type Row=Findings["cases"][number];
export function assessRefundReviewSnapshot(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
  const s=RefundReviewSnapshotInput.parse(raw);
  const cases=s.cases.map<Row>(r=>{
    const captured=r.capturedMinor,expected=r.expectedRefundMinor,confirmed=r.observedConfirmedMinor,pending=r.observedPendingMinor;
    const inconsistent=captured!==null&&((expected!==null&&expected>captured)||(confirmed!==null&&pending!==null&&confirmed+pending>captured));
    if(inconsistent)return {...r,check:"inconsistent_amounts",confirmedDifferenceMinor:null};
    if(r.refundState!=="complete"||captured===null||expected===null||confirmed===null||pending===null)
      return {...r,check:"incomplete_observations",confirmedDifferenceMinor:null};
    const difference=confirmed-expected;
    return {...r,check:difference<0?"confirmed_below_expectation":difference>0?"confirmed_above_expectation":"confirmed_matches_expectation",confirmedDifferenceMinor:difference};
  }).sort((a,b)=>compare(a.alias,b.alias));
  const comparable=cases.filter(r=>r.confirmedDifferenceMinor!==null);
  const matched=comparable.filter(r=>r.check==="confirmed_matches_expectation").length;
  const below=comparable.filter(r=>r.check==="confirmed_below_expectation").length;
  const above=comparable.filter(r=>r.check==="confirmed_above_expectation").length;
  const counts={selected:cases.length,comparable:comparable.length,matched,below,above,
    inconsistent:cases.filter(r=>r.check==="inconsistent_amounts").length,incomplete:cases.filter(r=>r.check==="incomplete_observations").length};
  const findings=RefundReviewSnapshotFindings.parse({
    currency:s.currency,basis:s.basis,selectionState:s.selectionState,cases,counts,
    observedComparableConfirmedMinor:comparable.length?comparable.reduce((n,r)=>n+r.observedConfirmedMinor!,0):null,
    observedComparablePendingMinor:comparable.length?comparable.reduce((n,r)=>n+r.observedPendingMinor!,0):null,
    comparableExpectedMinor:comparable.length?comparable.reduce((n,r)=>n+r.expectedRefundMinor!,0):null,
    differenceSharePercent:comparable.length?pct(below+above,comparable.length):null,
  });
  if(findings.differenceSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
  const coverage=counts.comparable/counts.selected;
  const partial=s.selectionState!=="complete"||counts.comparable!==counts.selected;
  const affected=cases.filter(r=>r.check==="inconsistent_amounts"||r.check==="confirmed_below_expectation"||r.check==="confirmed_above_expectation").map(r=>r.alias);
  return snapshotReport({
    tool:REFUND_REVIEW_SNAPSHOT_TOOL,scope:{scope:s.scopeAlias,captured_at:s.capturedAt,source:"supplied normalized refund accounting observations"},
    decision:{verdict:partial?"partial_refund_review":affected.length?"observed_refund_difference":"observed_confirmed_amounts_match",
      headline:(below+above)+" / "+counts.comparable+" comparable selected confirmed refund amounts differ from supplied expectations.",
      score:findings.differenceSharePercent,score_semantics:"Different confirmed amount / comparable selected cases (%); not refund entitlement or loss.",
      confidence:coverage,counts,rationale:["The supplied expected amount is an accounting reference, not an authorization. Pending refunds remain separate from confirmed refunds. Incomplete or inconsistent observations do not enter the comparison."]},
    sources:[{source:"supplied_refund_observations",status:partial?"degraded":"ok",records:counts.selected}],
    degraded:partial?[{source:"supplied_refund_observations",code:"partial_data",reason:"Incomplete selection, amount evidence or contradictory supplied totals.",impact:"No extrapolation beyond comparable supplied cases.",confidence_penalty:1-coverage}]:[],
    affected,impact:"Descriptive comparison of supplied amounts only; bank settlement, customer entitlement, causes and financial loss are unknown.",
    skillPath:"packages/stripe/src/tools/tl_ops_charge_refund_resolver/MIGRATION.md",
    rules:["Use one currency and comparable integer minor units; confirmed and pending observations must be disjoint.","Expected amounts are supplied references, not amounts the tool determines should be refunded.","No customer identities, payment credentials, transaction lookup or refund execution."],
    findings,nextAction:partial||affected.length?{action:"Review the supplied differences against complete authorized accounting records.",why:"A difference alone does not establish a refund obligation or the appropriateness of a new payment action."}:undefined,
  },now);
}
