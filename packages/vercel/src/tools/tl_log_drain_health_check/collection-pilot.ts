import { projection } from "../../offline/collection-projection.js";
import { LogDrainEvidenceInput, assessLogDrainEvidenceSnapshot } from "./snapshot.js";

export const { request, policy, read, review } = projection(
  "fixture:vercel/drain-review", LogDrainEvidenceInput, assessLogDrainEvidenceSnapshot, "continuous delivery unknown",
  ({ counts, selectionState }) =>
    `${selectionState} selection, positive ${counts.positiveProbes}, failed ${counts.probeFailures}, ` +
    `disabled ${counts.disabled}, no sources ${counts.noSources}, unresolved ${counts.unresolved}`,
  input => input.scopeAlias, input => input.capturedAt,
);
