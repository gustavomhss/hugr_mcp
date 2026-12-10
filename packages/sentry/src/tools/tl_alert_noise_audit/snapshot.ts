// Bounded counts for supplied anonymous alert-rule observations.
import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const ALERT_FREQUENCY_SNAPSHOT_TOOL="sentry_alert_frequency_snapshot";
const count=z.number().int().min(0).max(1_000_000_000);
const rule=z.strictObject({
  alias:observationId,state:z.enum(["complete","partial","unavailable"]),observedIncidents:count.nullable(),
}).superRefine((r,ctx)=>{
  if((r.state==="unavailable")!==(r.observedIncidents===null))ctx.addIssue({code:"custom",message:"Unavailable and count evidence disagree"});
});
export const AlertFrequencySnapshotInput=z.strictObject({
  scopeAlias:observationId,windowStart:epochSeconds,windowEnd:epochSeconds,
  basis:z.literal("distinct_rule_attributed_incidents"),
  selectionState:z.enum(["complete","partial"]),
  reviewAtLeastIncidents:count.min(1),
  rules:z.array(rule).min(1).max(32),
}).superRefine((s,ctx)=>{
  if(s.windowStart>=s.windowEnd)ctx.addIssue({code:"custom",message:"Expected nonempty observation window"});
  if(new Set(s.rules.map(r=>r.alias)).size!==s.rules.length)ctx.addIssue({code:"custom",message:"Duplicate selected rule alias"});
});
const review=z.enum(["complete_at_or_above_threshold","complete_below_threshold","partial_observed_at_or_above_threshold","partial_observation","unavailable"]);
const n=z.number().int().nonnegative();
export const AlertFrequencySnapshotFindings=z.strictObject({
  basis:AlertFrequencySnapshotInput.shape.basis,selectionState:AlertFrequencySnapshotInput.shape.selectionState,
  reviewAtLeastIncidents:AlertFrequencySnapshotInput.shape.reviewAtLeastIncidents,
  rules:z.array(rule.extend({review})).max(32),
  counts:z.strictObject({selected:n,complete:n,partial:n,unavailable:n,comparable:n,atOrAboveThreshold:n,observedZero:n,partialObservedAbove:n}),
  observedCompleteIncidents:z.number().int().min(0).max(32_000_000_000).nullable(),
  atOrAboveSharePercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof AlertFrequencySnapshotFindings>;
type Row=Findings["rules"][number];
export function assessAlertFrequencySnapshot(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
  const s=AlertFrequencySnapshotInput.parse(raw);
  const rules=s.rules.map<Row>(r=>({...r,
    review:r.state==="unavailable"?"unavailable":
      r.state==="partial"?(r.observedIncidents!>=s.reviewAtLeastIncidents?"partial_observed_at_or_above_threshold":"partial_observation"):
      r.observedIncidents!>=s.reviewAtLeastIncidents?"complete_at_or_above_threshold":"complete_below_threshold",
  })).sort((a,b)=>compare(a.alias,b.alias));
  const selected=rules.length,complete=rules.filter(r=>r.state==="complete").length;
  const atOrAboveThreshold=rules.filter(r=>r.review==="complete_at_or_above_threshold").length;
  const counts={selected,complete,comparable:complete,
    partial:rules.filter(r=>r.state==="partial").length,
    unavailable:rules.filter(r=>r.state==="unavailable").length,
    atOrAboveThreshold,observedZero:rules.filter(r=>r.state==="complete"&&r.observedIncidents===0).length,
    partialObservedAbove:rules.filter(r=>r.review==="partial_observed_at_or_above_threshold").length};
  const findings=AlertFrequencySnapshotFindings.parse({
    basis:s.basis,selectionState:s.selectionState,reviewAtLeastIncidents:s.reviewAtLeastIncidents,rules,counts,
    observedCompleteIncidents:complete?rules.filter(r=>r.state==="complete").reduce((sum,r)=>sum+r.observedIncidents!,0):null,
    atOrAboveSharePercent:complete?pct(atOrAboveThreshold,complete):null,
  });
  if(findings.atOrAboveSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
  const coverage=complete/selected,partial=s.selectionState!=="complete"||complete!==selected;
  const affected=rules.filter(r=>r.review==="complete_at_or_above_threshold"||r.review==="partial_observed_at_or_above_threshold").map(r=>r.alias);
  return snapshotReport({
    tool:ALERT_FREQUENCY_SNAPSHOT_TOOL,scope:{scope:s.scopeAlias,window_start:s.windowStart,window_end:s.windowEnd,source:"supplied normalized distinct rule-attributed incident counts"},
    decision:{verdict:partial?"partial_alert_counts":affected.length?"observed_high_incident_counts":"observed_below_incident_threshold",
      headline:atOrAboveThreshold+" / "+complete+" comparable selected rule counts meet the supplied incident review threshold.",
      score:findings.atOrAboveSharePercent,score_semantics:"At or above review count / complete selected rule observations (%); not alert quality, noise or false-positive rate.",
      confidence:coverage,counts,rationale:["Counts represent distinct rule-attributed incidents in one supplied window. Partial counts are lower bounds; they never enter the complete denominator. Observed zero is not proof a rule has never fired or should be removed."]},
    sources:[{source:"supplied_rule_incident_counts",status:partial?"degraded":"ok",records:selected}],
    degraded:partial?[{source:"supplied_rule_incident_counts",code:"partial_data",reason:"Selected rule sample or incident counts are incomplete.",impact:"No account-wide alert coverage, false-positive rate, or tuning inference.",confidence_penalty:1-coverage}]:[],
    affected,impact:"Selected incident-frequency evidence only; notification noise, alert utility, incident severity and operational impact unknown.",
    skillPath:"packages/sentry/src/tools/tl_alert_noise_audit/MIGRATION.md",
    rules:["Use anonymous normalized rule aliases; no rule names, queries, alert messages or incident details.","Do not infer false positives, muting eligibility or compliance from counts.","No provider lookup, notification changes, rule configuration or mutation."],
    findings,nextAction:partial||affected.length?{action:"Review the supplied incident-frequency evidence and sample completeness.",why:"Incident frequency alone is insufficient to determine alert quality or tuning."}:undefined,
  },now);
}
