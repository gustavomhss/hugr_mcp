// Bounded supplemental offline analysis; no provider client.
import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const TOOL="stripe_payment_attempt_outcome_snapshot";
const n=z.number().int().min(0).max(1_000_000_000);
const total=z.number().int().min(0).max(24_000_000_000);
const row=z.strictObject({alias:observationId,attempts:n,succeeded:n,failed:n,pending:n,unknown:n});
export const PaymentAttemptOutcomeInput=z.strictObject({
 scopeAlias:observationId,windowStart:epochSeconds,windowEnd:epochSeconds,basis:z.literal("disjoint_distinct_payment_attempts"),selectionState:z.enum(["complete","partial"]),rows:z.array(row).min(1).max(24),
}).superRefine((s,ctx)=>{
 if(s.windowStart>=s.windowEnd||new Set(s.rows.map(r=>r.alias)).size!==s.rows.length)ctx.addIssue({code:"custom",message:"Invalid window or duplicate alias"});
 for(const r of s.rows)if(r.succeeded+r.failed+r.pending+r.unknown!==r.attempts)ctx.addIssue({code:"custom",message:"Outcomes must partition attempts"});
});
export const PaymentAttemptOutcomeFindings=z.strictObject({
 basis:PaymentAttemptOutcomeInput.shape.basis,selectionState:PaymentAttemptOutcomeInput.shape.selectionState,
 rows:z.array(row.extend({comparable:n,observedFailurePercent:z.number().min(0).max(100).nullable()})).max(24),
 counts:z.strictObject({selectedCohorts:n,attempts:total,comparable:total,succeeded:total,failed:total,pending:total,unknown:total,emptyCohorts:n}),
 observedFailurePercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof PaymentAttemptOutcomeFindings>;
export function assessPaymentAttemptOutcome(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
 const s=PaymentAttemptOutcomeInput.parse(raw);
 const rows=s.rows.map(r=>{const comparable=r.succeeded+r.failed;return {...r,comparable,observedFailurePercent:comparable?pct(r.failed,comparable):null};}).sort((a,b)=>compare(a.alias,b.alias));
 const counts={selectedCohorts:rows.length,attempts:rows.reduce((v,r)=>v+r.attempts,0),comparable:rows.reduce((v,r)=>v+r.comparable,0),succeeded:rows.reduce((v,r)=>v+r.succeeded,0),failed:rows.reduce((v,r)=>v+r.failed,0),pending:rows.reduce((v,r)=>v+r.pending,0),unknown:rows.reduce((v,r)=>v+r.unknown,0),emptyCohorts:rows.filter(r=>r.attempts===0).length};
 const findings=PaymentAttemptOutcomeFindings.parse({basis:s.basis,selectionState:s.selectionState,rows,counts,observedFailurePercent:counts.comparable?pct(counts.failed,counts.comparable):null});
 if(findings.observedFailurePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
 const coverage=counts.comparable/counts.attempts,partial=s.selectionState!=="complete"||counts.pending+counts.unknown>0;
 return snapshotReport({
 tool:TOOL,scope:{scope:s.scopeAlias,window_start:s.windowStart,window_end:s.windowEnd,source:"supplied aggregate payment attempt outcomes"},
 decision:{verdict:partial?"partial_payment_attempt_observations":"observed_payment_attempt_outcomes",headline:counts.failed+" / "+counts.comparable+" comparable supplied attempts have an observed failed outcome.",score:findings.observedFailurePercent,score_semantics:"Failed / (succeeded + failed) selected distinct attempts (%); not customer conversion, fraud or financial loss.",confidence:coverage,counts,rationale:["Weight by observed distinct attempts. Pending and unknown outcomes do not enter the failure denominator. A measured empty cohort is distinct from unobserved attempts."]},
 sources:[{source:"supplied_payment_attempt_outcomes",status:partial?"degraded":"ok",records:rows.length}],
 degraded:partial?[{source:"supplied_payment_attempt_outcomes",code:"partial_data",reason:"Incomplete selection or pending/unknown outcomes.",impact:"No extrapolation beyond comparable attempts.",confidence_penalty:1-coverage}]:[],
 affected:[],impact:"Descriptive aggregate payment attempt outcomes only; no customer conversion, cause, settlement, fraud or loss assessment.",
 skillPath:"packages/stripe/src/tools/tl_payment_failure_triage/MIGRATION.md",rules:["Supply mutually exclusive outcomes of disjoint cohorts of distinct attempts; repeat attempts are not distinct customers.","No payment method data, authorization codes, decline reasons, identities, transaction lookup or provider actions.","Do not infer fraud or advise retries from aggregate outcome rates."],findings,
 },now);
}
