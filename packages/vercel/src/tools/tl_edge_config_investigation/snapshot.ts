// Pure comparison of explicitly selected, caller-normalized Edge Config metadata.
// No provider client, project join, secret material or operational action.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, pct, compare, snapshotReport,
  type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "vercel_edge_config_fingerprint_snapshot";
const observation = z.strictObject({
  alias: observationId,
  state: sourceState,
  digestAlias: observationId.nullable(),
  itemCount: z.number().int().min(0).max(1_000_000_000).nullable(),
  updatedAt: epochSeconds.nullable(),
});
const inputShape = {
  scopeAlias: observationId,
  comparisonAlias: observationId,
  capturedAt: epochSeconds,
  basis: z.literal("supplied_comparable_edge_config_metadata"),
  selectionState: sourceState,
  reference: observation,
  observations: z.array(observation).max(16),
};

export const EdgeConfigFingerprintInput = z.strictObject(inputShape).superRefine((s, ctx) => {
  if (s.selectionState === "unavailable" && s.observations.length > 0) {
    ctx.addIssue({ code: "custom", path: ["observations"], message: "Unavailable selection must be empty" });
  }
  if (new Set([s.reference.alias, ...s.observations.map(r => r.alias)]).size !== s.observations.length + 1) {
    ctx.addIssue({ code: "custom", path: ["observations"], message: "Observation aliases must be unique and exclude the reference alias" });
  }
  for (const r of [s.reference, ...s.observations]) {
    if (r.state === "unavailable" && (r.digestAlias !== null || r.itemCount !== null || r.updatedAt !== null)) {
      ctx.addIssue({ code: "custom", message: "Unavailable observation must retain null metadata fields" });
    }
  }
});
type Input = z.infer<typeof EdgeConfigFingerprintInput>;
type Observation = z.infer<typeof observation>;

const signedSeconds = z.number().int().min(-4_102_444_799).max(4_102_444_799).nullable();
const referenceFinding = observation.extend({ captureOffsetSeconds: signedSeconds });
const comparisonFinding = observation.extend({
  digestComparison: z.enum(["same", "different", "unknown"]),
  digestReason: z.enum([
    "matching_digest_aliases", "different_digest_aliases", "unknown_reference_digest",
    "unknown_observation_digest", "unknown_both_digests",
  ]),
  itemCountDelta: z.number().int().min(-1_000_000_000).max(1_000_000_000).nullable(),
  updateOffsetSeconds: signedSeconds,
  captureOffsetSeconds: signedSeconds,
});
const count = z.number().int().min(0).max(16);
const findingsShape = z.strictObject({
  ...inputShape,
  reference: referenceFinding,
  observations: z.array(comparisonFinding).max(16),
  counts: z.strictObject({
    selectedObservations: count,
    comparableDigests: count,
    matchingDigests: count,
    differingDigests: count,
    unknownDigestComparisons: count,
    comparableItemCounts: count,
    comparableUpdateTimes: count,
  }),
  coverage: z.strictObject({
    state: z.enum(["complete", "partial"]),
    digestComparisonFraction: z.number().min(0).max(1).nullable(),
  }),
  digestDifferenceSharePercent: z.number().min(0).max(100).nullable(),
});
type Findings = z.infer<typeof findingsShape>;
type Comparison = z.infer<typeof comparisonFinding>;

function complete(r: Observation): boolean {
  return r.state === "complete" && r.digestAlias !== null && r.itemCount !== null && r.updatedAt !== null;
}

function derive(s: Input): Findings {
  const reference = {
    ...s.reference,
    captureOffsetSeconds: s.reference.updatedAt === null ? null : s.reference.updatedAt - s.capturedAt,
  };
  const observations: Comparison[] = [...s.observations].sort((a, b) => compare(a.alias, b.alias)).map(r => {
    let digestComparison: Comparison["digestComparison"] = "unknown";
    let digestReason: Comparison["digestReason"];
    if (reference.digestAlias === null && r.digestAlias === null) digestReason = "unknown_both_digests";
    else if (reference.digestAlias === null) digestReason = "unknown_reference_digest";
    else if (r.digestAlias === null) digestReason = "unknown_observation_digest";
    else {
      digestComparison = reference.digestAlias === r.digestAlias ? "same" : "different";
      digestReason = digestComparison === "same" ? "matching_digest_aliases" : "different_digest_aliases";
    }
    return {
      ...r, digestComparison, digestReason,
      itemCountDelta: r.itemCount === null || reference.itemCount === null ? null : r.itemCount - reference.itemCount,
      updateOffsetSeconds: r.updatedAt === null || reference.updatedAt === null ? null : r.updatedAt - reference.updatedAt,
      captureOffsetSeconds: r.updatedAt === null ? null : r.updatedAt - s.capturedAt,
    };
  });
  const selectedObservations = observations.length;
  const matchingDigests = observations.filter(r => r.digestComparison === "same").length;
  const differingDigests = observations.filter(r => r.digestComparison === "different").length;
  const comparableDigests = matchingDigests + differingDigests;
  const partial = s.selectionState !== "complete" || !complete(s.reference) || s.observations.some(r => !complete(r));
  return {
    ...s, reference, observations,
    counts: {
      selectedObservations, comparableDigests, matchingDigests, differingDigests,
      unknownDigestComparisons: selectedObservations - comparableDigests,
      comparableItemCounts: observations.filter(r => r.itemCountDelta !== null).length,
      comparableUpdateTimes: observations.filter(r => r.updateOffsetSeconds !== null).length,
    },
    coverage: {
      state: partial ? "partial" : "complete",
      digestComparisonFraction: selectedObservations ? comparableDigests / selectedObservations : null,
    },
    digestDifferenceSharePercent: comparableDigests ? pct(differingDigests, comparableDigests) : null,
  };
}

function original(r: Observation): Observation {
  return { alias: r.alias, state: r.state, digestAlias: r.digestAlias, itemCount: r.itemCount, updatedAt: r.updatedAt };
}

export const EdgeConfigFingerprintFindings = findingsShape.superRefine((f, ctx) => {
  const parsed = EdgeConfigFingerprintInput.safeParse({
    scopeAlias: f.scopeAlias, comparisonAlias: f.comparisonAlias, capturedAt: f.capturedAt,
    basis: f.basis, selectionState: f.selectionState,
    reference: original(f.reference), observations: f.observations.map(original),
  });
  if (!parsed.success || JSON.stringify(f) !== JSON.stringify(derive(parsed.data))) {
    ctx.addIssue({ code: "custom", message: "Findings must retain sorted observations and exact comparisons, signed offsets, counts and coverage" });
  }
});

export function assessEdgeConfigFingerprint(
  raw: unknown, now: () => Date = () => new Date(),
): SnapshotReport<Findings> {
  const s = EdgeConfigFingerprintInput.parse(raw);
  const findings = EdgeConfigFingerprintFindings.parse(derive(s));
  if (findings.digestDifferenceSharePercent === null) {
    return { kind: "not_scored", reason: "insufficient_evidence", findings };
  }
  const coverage = findings.coverage.digestComparisonFraction!;
  const partial = findings.coverage.state === "partial";
  return snapshotReport({
    tool: TOOL,
    scope: {
      scope: s.scopeAlias, comparison: s.comparisonAlias, captured_at: s.capturedAt,
      reference: s.reference.alias, source: "supplied comparable Edge Config metadata observations",
    },
    decision: {
      verdict: partial ? "partial_edge_config_fingerprints" : findings.counts.differingDigests ? "observed_fingerprint_differences" : "observed_fingerprint_matches",
      headline: findings.counts.differingDigests + " / " + findings.counts.comparableDigests + " comparable supplied digest observations differ from the designated reference.",
      score: findings.digestDifferenceSharePercent,
      score_semantics: "Different known digest aliases / comparable selected digest pairs (%). Metadata comparison only; not propagation health, rollback need, content correctness, project impact or security.",
      confidence: coverage,
      counts: findings.counts,
      rationale: [
        "The caller explicitly designates the reference and comparison set. Exact digest-label equality is the only fingerprint comparison; unknown labels never establish equality or difference.",
        "Confidence is comparable digest pairs / selected non-reference observations. Independent item-count or timestamp evidence does not change this denominator or substitute for an unknown reference digest.",
        "Item-count deltas and update-time offsets are signed observation arithmetic. Equal counts do not establish equal content, and timestamps do not establish propagation, freshness, causation or rollback need.",
      ],
    },
    sources: [
      { source: "supplied_reference_edge_config_metadata", status: complete(s.reference) ? "ok" : "degraded", records: s.reference.state === "unavailable" ? 0 : 1 },
      { source: "supplied_comparison_edge_config_metadata", status: s.selectionState === "complete" && s.observations.every(complete) ? "ok" : "degraded", records: s.observations.length },
    ],
    degraded: partial ? [{
      source: "supplied_edge_config_metadata", code: "partial_data",
      reason: "Incomplete selections, partial or unavailable sources, or unknown digest/count/time fields remain visible.",
      impact: "Only known digest pairs enter the share. Metadata may remain incomplete with full digest coverage; no missing configuration or project relationship is inferred.",
      confidence_penalty: 1 - coverage,
    }] : [],
    affected: [],
    impact: "Supplied metadata fingerprints and independent signed differences only. No affected projects, configuration contents, propagation state, actual deployment behavior, rollback target, token state or security posture is established.",
    skillPath: "packages/vercel/src/tools/tl_edge_config_investigation/MIGRATION.md",
    rules: [
      "Supply one designated reference and at most 16 distinct comparison observations under one explicit comparison alias. Comparable scope and stable digest-label meanings are caller assertions.",
      "All observations retain independent source state and nullable digest, item count and update time. Unavailable observations require null metadata; a known zero item count is not absence of a configuration.",
      "Complete describes the supplied selection or metadata only, not verified provider coverage. A missing observation, unknown digest or unavailable source never proves absence.",
      "Capture offsets are updatedAt minus capturedAt, and update offsets are observation minus reference. Positive capture offsets retain reported timestamps after capture without a freshness or validity verdict.",
      "No raw configuration items, tokens, secret values, URLs, project/team identifiers, provider credentials or actual digest material as dedicated fields. Alias syntax alone cannot verify anonymization or provenance.",
      "No provider calls, file reads, project joins, persistence, token rotation, rollback, deployment or mutation is performed.",
    ],
    findings,
  }, now);
}
