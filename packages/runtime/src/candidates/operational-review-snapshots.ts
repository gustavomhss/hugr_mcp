// Reviewed bounded offline analytical implementations; no live provider clients.
import { assessCancellationRateSnapshot,CancellationRateSnapshotInput,CancellationRateSnapshotFindings,CANCELLATION_RATE_SNAPSHOT_TOOL } from "@hugr/stripe/cancellation-rate-snapshot";
import { assessReleaseRateSnapshot,ReleaseRateSnapshotInput,ReleaseRateSnapshotFindings,RELEASE_RATE_SNAPSHOT_TOOL } from "@hugr/sentry/release-error-rate-snapshot";
import { assessCanaryCheckSnapshot,CanaryCheckSnapshotInput,CanaryCheckSnapshotFindings,CANARY_CHECK_SNAPSHOT_TOOL } from "@hugr/vercel/canary-check-evidence-snapshot";
import { defineLocalTool,UnscoredSnapshotFailure } from "../registry.js";
export function createOperationalReviewCandidates(now:()=>Date=()=>new Date()){
  return [
    defineLocalTool({
      id:"stripe/cancellation_spike_analysis",name:CANCELLATION_RATE_SNAPSHOT_TOOL,
      description:"Offline: compare supplied aggregate subscription cohort cancellation fractions across comparable windows. No billing lookup, MRR, causal or recovery claim.",
      input:CancellationRateSnapshotInput,findings:CancellationRateSnapshotFindings,openWorld:false,unscoredEvidence:true,
      async run(input){
        const r=assessCancellationRateSnapshot(input,now);
        if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);
        return r.envelope;
      },
    }),
    defineLocalTool({
      id:"sentry/deploy_regression_report",name:RELEASE_RATE_SNAPSHOT_TOOL,
      description:"Offline: compare supplied normalized request error fractions before and after a supplied release time. No cause, rollback or approval claim.",
      input:ReleaseRateSnapshotInput,findings:ReleaseRateSnapshotFindings,openWorld:false,unscoredEvidence:true,
      async run(input){
        const r=assessReleaseRateSnapshot(input,now);
        if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);
        return r.envelope;
      },
    }),
    defineLocalTool({
      id:"vercel/canary_health_snapshot",name:CANARY_CHECK_SNAPSHOT_TOOL,
      description:"Offline: preserve supplied selected check results and separate rollout lifecycle observations. No approval, health or readiness determination.",
      input:CanaryCheckSnapshotInput,findings:CanaryCheckSnapshotFindings,openWorld:false,unscoredEvidence:true,
      async run(input){
        const r=assessCanaryCheckSnapshot(input,now);
        if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);
        return r.envelope;
      },
    }),
  ] as const;
}
