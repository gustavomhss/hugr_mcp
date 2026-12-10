import { z } from "zod";
import { RateComparisonInput,RateComparisonFindings,buildRateComparisonSnapshot } from "@hugr-datadog/shared/protocol/rate-comparison";
export const CANCELLATION_RATE_SNAPSHOT_TOOL="stripe_cancellation_rate_snapshot";
export const CancellationRateSnapshotInput=RateComparisonInput.safeExtend({
  basis:z.literal("start_cohort_cancelled_fraction"),
});
export const CancellationRateSnapshotFindings=RateComparisonFindings.extend({
  basis:z.literal("start_cohort_cancelled_fraction"),
});
export function assessCancellationRateSnapshot(raw:unknown,now:()=>Date=()=>new Date()){
  const s=CancellationRateSnapshotInput.parse(raw);
  const report=buildRateComparisonSnapshot(s,{
    tool:CANCELLATION_RATE_SNAPSHOT_TOOL,scope:{source:"supplied normalized subscription cohort counts"},
    skillPath:"packages/stripe/src/tools/tl_cancellation_spike_analysis/MIGRATION.md",subject:"cohorts",
    rules:["Population is the active subscription cohort at each window start; affected counts distinct members cancelled during that same window.","Use the same cohort definition; exclude new entrants from the numerator."],
    limitation:"Descriptive supplied cohort cancellation comparison only; no MRR, dunning, recoverability or cancellation-cause claim.",
  },now);
  // Keep each provider's published findings basis exact.
  return report.kind==="not_scored"?{...report,findings:CancellationRateSnapshotFindings.parse(report.findings)}:
    {...report,envelope:{...report.envelope,findings:CancellationRateSnapshotFindings.parse(report.envelope.findings)}};
}
