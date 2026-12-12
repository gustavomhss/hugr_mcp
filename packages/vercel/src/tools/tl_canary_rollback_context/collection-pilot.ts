import { projection } from "../../offline/collection-projection.js";
import { ReleaseTargetReferenceInput, assessReleaseTargetReference } from "./snapshot.js";

export const { request, policy, read, review } = projection(
  "fixture:vercel/release-targets", ReleaseTargetReferenceInput, assessReleaseTargetReference, "routing unknown",
  ({ counts, currentStageResolution, coverage }) => {
    const setting = currentStageResolution.trafficPercent;
    return `${coverage.state} evidence, supported ${counts.supportedReferences}, gaps/mismatches ${counts.gapOrMismatchReferences}, ` +
      `unknown ${counts.unknownReferences}, current setting ${setting === null ? "unknown" : setting + "%"}`;
  },
  input => input.projectAlias, input => input.capturedAt,
);
