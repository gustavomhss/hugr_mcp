import { projection } from "../../offline/collection-projection.js";
import { EdgeConfigFingerprintInput, assessEdgeConfigFingerprint } from "./snapshot.js";

export const { request, policy, read, review } = projection(
  "fixture:vercel/edge-comparison", EdgeConfigFingerprintInput, assessEdgeConfigFingerprint, "propagation unknown",
  ({ observations, coverage }) => {
    const comparisons = observations.map(o =>
      `${o.alias} ${o.digestComparison}/${o.itemCountDelta ?? "unknown"}/${o.updateOffsetSeconds ?? "unknown"}`);
    return `${coverage.state} metadata (digest/items delta/time delta s): ${comparisons.join(", ") || "none supplied"}`;
  },
  input => input.comparisonAlias, input => input.capturedAt,
);
