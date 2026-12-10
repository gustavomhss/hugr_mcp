// Descriptive, aggregate entitlement cohort reconciliation only.
import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const ENTITLEMENT_COHORT_SNAPSHOT_TOOL="stripe_entitlement_cohort_snapshot";
const n=z.number().int().min(0).max(1_000_000_000);
const total=z.number().int().min(0).max(24_000_000_000);
const cohort=z.strictObject({alias:observationId,expectedRecipients:n,present:n,confirmedAbsent:n,unknown:n});
export const EntitlementCohortSnapshotInput=z.strictObject({
  scopeAlias:observationId,capturedAt:epochSeconds,
  basis:z.literal("disjoint_unique_expected_recipients"),
  selectionState:z.enum(["complete","partial"]),
  cohorts:z.array(cohort).min(1).max(24),
}).superRefine((s,ctx)=>{
  if(new Set(s.cohorts.map(r=>r.alias)).size!==s.cohorts.length)
    ctx.addIssue({code:"custom",message:"Duplicate cohort alias"});
  for(const r of s.cohorts)if(r.present+r.confirmedAbsent+r.unknown!==r.expectedRecipients)
    ctx.addIssue({code:"custom",message:"Recipient observation states must partition expected recipients"});
});
const check=z.enum(["empty_cohort","unknown_observations","partial_observations","observed_absence","observed_presence"]);
const rate=z.number().min(0).max(100).nullable();
export const EntitlementCohortSnapshotFindings=z.strictObject({
  basis:EntitlementCohortSnapshotInput.shape.basis,selectionState:EntitlementCohortSnapshotInput.shape.selectionState,
  cohorts:z.array(cohort.extend({check,comparable:n,observedAbsencePercent:rate})).max(24),
  counts:z.strictObject({selectedCohorts:n,expectedRecipients:total,comparable:total,present:total,confirmedAbsent:total,unknown:total,emptyCohorts:n}),
  observedAbsencePercent:rate,
});
type Findings=z.infer<typeof EntitlementCohortSnapshotFindings>;
type Row=Findings["cohorts"][number];
export function assessEntitlementCohortSnapshot(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
  const s=EntitlementCohortSnapshotInput.parse(raw);
  const cohorts=s.cohorts.map<Row>(r=>{
    const comparable=r.present+r.confirmedAbsent;
    return {...r,comparable,observedAbsencePercent:comparable?pct(r.confirmedAbsent,comparable):null,
      check:r.expectedRecipients===0?"empty_cohort":comparable===0?"unknown_observations":r.unknown>0?"partial_observations":r.confirmedAbsent>0?"observed_absence":"observed_presence"};
  }).sort((a,b)=>compare(a.alias,b.alias));
  const counts={
    selectedCohorts:cohorts.length,expectedRecipients:cohorts.reduce((v,r)=>v+r.expectedRecipients,0),
    comparable:cohorts.reduce((v,r)=>v+r.comparable,0),present:cohorts.reduce((v,r)=>v+r.present,0),
    confirmedAbsent:cohorts.reduce((v,r)=>v+r.confirmedAbsent,0),unknown:cohorts.reduce((v,r)=>v+r.unknown,0),
    emptyCohorts:cohorts.filter(r=>r.expectedRecipients===0).length,
  };
  const findings=EntitlementCohortSnapshotFindings.parse({
    basis:s.basis,selectionState:s.selectionState,cohorts,counts,
    observedAbsencePercent:counts.comparable?pct(counts.confirmedAbsent,counts.comparable):null,
  });
  if(findings.observedAbsencePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
  const coverage=counts.comparable/counts.expectedRecipients;
  const partial=s.selectionState!=="complete"||counts.unknown>0;
  const affected=cohorts.filter(r=>r.confirmedAbsent>0).map(r=>r.alias);
  return snapshotReport({
    tool:ENTITLEMENT_COHORT_SNAPSHOT_TOOL,scope:{scope:s.scopeAlias,captured_at:s.capturedAt,source:"supplied disjoint aggregate entitlement cohort observations"},
    decision:{verdict:partial?"partial_entitlement_observations":affected.length?"observed_entitlement_absence":"observed_entitlement_presence",
      headline:counts.confirmedAbsent+" / "+counts.comparable+" comparable supplied expected recipients have a confirmed absent observation.",
      score:findings.observedAbsencePercent,score_semantics:"Confirmed absent / (present + confirmed absent) among selected expected recipients (%); not entitlement eligibility, authorization or propagation cause.",
      confidence:coverage,counts,rationale:["Weight by distinct expected recipients, not by averaging cohort rates or counting subscriptions. Unknown observations do not enter the absence denominator. Cohort selection and disjointness are operator-attested."]},
    sources:[{source:"supplied_entitlement_cohorts",status:partial?"degraded":"ok",records:cohorts.length}],
    degraded:partial?[{source:"supplied_entitlement_cohorts",code:"partial_data",reason:"Incomplete cohort selection or unknown recipient observations.",impact:"No extrapolation beyond comparable supplied observations.",confidence_penalty:1-coverage}]:[],
    affected,impact:"Descriptive aggregate coverage only; no customer eligibility, access grant, billing, provisioning root cause or rollout readiness conclusion.",
    skillPath:"packages/stripe/src/tools/tl_entitlement_rollout_verifier/MIGRATION.md",
    rules:["Supply disjoint aggregate counts of distinct expected recipients for the same feature and capture time; do not count subscriptions or overlapping cohorts.",
      "Confirmed absence requires positive evidence of absence in the supplied source; incomplete retrieval is unknown, not absent.",
      "No customer identities, actual product or feature IDs, account discovery, provider queries or entitlement changes."],
    findings,nextAction:partial||affected.length?{action:"Review the aggregate observations and the completeness of the supplied evidence.",why:"Observed absence alone does not establish eligibility or a provisioning defect."}:undefined,
  },now);
}
