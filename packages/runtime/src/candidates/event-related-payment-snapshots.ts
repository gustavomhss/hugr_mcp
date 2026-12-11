// Staged offline candidates only; no live provider imports.
import { assessEventVolume,EventVolumeInput,EventVolumeFindings,TOOL as TOOL_0 } from "@hugr/aws-rds/event-volume-snapshot";
import { assessRelatedReviewCoverage,RelatedReviewCoverageInput,RelatedReviewCoverageFindings,TOOL as TOOL_1 } from "@hugr/pagerduty/related-review-coverage-snapshot";
import { assessPaymentAttemptOutcome,PaymentAttemptOutcomeInput,PaymentAttemptOutcomeFindings,TOOL as TOOL_2 } from "@hugr/stripe/payment-attempt-outcome-snapshot";
import { defineLocalTool,UnscoredSnapshotFailure } from "../registry.js";
export function createEventRelatedPaymentCandidates(now:()=>Date=()=>new Date()){
 return [
  defineLocalTool({
   id:"aws-rds/db_event_log",name:TOOL_0,description:"Offline: compare supplied normalized distinct routine database event counts in equal windows. No raw logs, cause or health claim.",
   input:EventVolumeInput,findings:EventVolumeFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const r=assessEventVolume(input,now);if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);return r.envelope;},
  }),
  defineLocalTool({
   id:"pagerduty/related_incident_audit",name:TOOL_1,description:"Offline: summarize supplied aggregate distinct candidate-pair review outcomes, excluding unreviewed pairs. No incident discovery, causal inference or merge action.",
   input:RelatedReviewCoverageInput,findings:RelatedReviewCoverageFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const r=assessRelatedReviewCoverage(input,now);if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);return r.envelope;},
  }),
  defineLocalTool({
   id:"stripe/payment_failure_triage",name:TOOL_2,description:"Offline: compare supplied aggregate distinct payment-attempt outcomes, keeping pending and unknown separate. No payment method, reason code, fraud or financial action.",
   input:PaymentAttemptOutcomeInput,findings:PaymentAttemptOutcomeFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const r=assessPaymentAttemptOutcome(input,now);if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);return r.envelope;},
  }),
 ] as const;
}
