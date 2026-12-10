import { z } from "zod";
import { observationId,epochSeconds } from "@hugr-datadog/shared/protocol/snapshot";
import { RateComparisonInput,RateComparisonFindings,buildRateComparisonSnapshot } from "@hugr-datadog/shared/protocol/rate-comparison";
export const RELEASE_RATE_SNAPSHOT_TOOL="sentry_release_error_rate_snapshot";
export const ReleaseRateSnapshotInput=RateComparisonInput.safeExtend({
  basis:z.literal("request_error_fraction"),releaseAlias:observationId,releaseAt:epochSeconds,
}).superRefine((s,ctx)=>{
  if(s.baselineEnd>s.releaseAt||s.releaseAt>s.recentStart)
    ctx.addIssue({code:"custom",message:"Release observation time must lie between baseline end and recent start"});
});
export const ReleaseRateSnapshotFindings=RateComparisonFindings.extend({basis:z.literal("request_error_fraction")});
export function assessReleaseRateSnapshot(raw:unknown,now:()=>Date=()=>new Date()){
  const s=ReleaseRateSnapshotInput.parse(raw);
  const report=buildRateComparisonSnapshot(s,{
    tool:RELEASE_RATE_SNAPSHOT_TOOL,scope:{release:s.releaseAlias,release_at:s.releaseAt,source:"supplied normalized request counts"},
    skillPath:"packages/sentry/src/tools/tl_deploy_regression_report/MIGRATION.md",subject:"comparison groups",
    rules:["Population counts distinct observed requests; affected counts requests with at least one error under the same definition, not raw issue or error event totals.","Release time locates the two windows only, not the cause or onset of errors."],
    limitation:"Descriptive pre/post release error-rate comparison only; no regression causation, rollback, deployment approval or monetary impact claim.",
  },now);
  return report.kind==="not_scored"?{...report,findings:ReleaseRateSnapshotFindings.parse(report.findings)}:
    {...report,envelope:{...report.envelope,findings:ReleaseRateSnapshotFindings.parse(report.envelope.findings)}};
}
