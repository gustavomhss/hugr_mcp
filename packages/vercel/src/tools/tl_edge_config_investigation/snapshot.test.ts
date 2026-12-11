import { describe, it, expect } from "vitest";
import type { z } from "zod";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { TOOL, EdgeConfigFingerprintInput, EdgeConfigFingerprintFindings, assessEdgeConfigFingerprint } from "./snapshot.js";

type Input = z.infer<typeof EdgeConfigFingerprintInput>;
type Findings = z.infer<typeof EdgeConfigFingerprintFindings>;
const now = () => new Date("2026-01-01T00:00:00Z");
const base = (): Input => ({
  scopeAlias: "sample", comparisonAlias: "config_reference", capturedAt: 1000,
  basis: "supplied_comparable_edge_config_metadata", selectionState: "partial",
  reference: { alias: "reference", state: "complete", digestAlias: "fingerprint_a", itemCount: 10, updatedAt: 900 },
  observations: [
    { alias: "c_unknown", state: "complete", digestAlias: null, itemCount: 0, updatedAt: 1100 },
    { alias: "b_different", state: "partial", digestAlias: "fingerprint_b", itemCount: null, updatedAt: 800 },
    { alias: "a_same", state: "complete", digestAlias: "fingerprint_a", itemCount: 12, updatedAt: null },
  ],
});
const expected = (): Findings => ({
  scopeAlias: "sample", comparisonAlias: "config_reference", capturedAt: 1000,
  basis: "supplied_comparable_edge_config_metadata", selectionState: "partial",
  reference: { alias: "reference", state: "complete", digestAlias: "fingerprint_a", itemCount: 10, updatedAt: 900, captureOffsetSeconds: -100 },
  observations: [
    { alias: "a_same", state: "complete", digestAlias: "fingerprint_a", itemCount: 12, updatedAt: null, digestComparison: "same", digestReason: "matching_digest_aliases", itemCountDelta: 2, updateOffsetSeconds: null, captureOffsetSeconds: null },
    { alias: "b_different", state: "partial", digestAlias: "fingerprint_b", itemCount: null, updatedAt: 800, digestComparison: "different", digestReason: "different_digest_aliases", itemCountDelta: null, updateOffsetSeconds: -100, captureOffsetSeconds: -200 },
    { alias: "c_unknown", state: "complete", digestAlias: null, itemCount: 0, updatedAt: 1100, digestComparison: "unknown", digestReason: "unknown_observation_digest", itemCountDelta: -10, updateOffsetSeconds: 200, captureOffsetSeconds: 100 },
  ],
  counts: { selectedObservations: 3, comparableDigests: 2, matchingDigests: 1, differingDigests: 1, unknownDigestComparisons: 1, comparableItemCounts: 2, comparableUpdateTimes: 2 },
  coverage: { state: "partial", digestComparisonFraction: 2 / 3 },
  digestDifferenceSharePercent: 50,
});
const known = (): Input["reference"] => ({ alias: "one", state: "complete", digestAlias: "fingerprint_a", itemCount: 10, updatedAt: 900 });
function assess(input: unknown = base()) {
  const result = assessEdgeConfigFingerprint(input, now);
  if (result.kind !== "validated_candidate") throw Error("Expected scored fingerprint comparison");
  const prepared = prepareQualifiedEnvelope(TOOL, result.envelope, EdgeConfigFingerprintFindings);
  if (!prepared.ok) throw Error(prepared.reason);
  return result.envelope;
}

describe(TOOL, () => {
  it("retains the full hand-calculated comparison with independent signed metadata differences", () => {
    const e = assess();
    expect(e.findings).toEqual(expected());
    expect(e.decision).toMatchObject({ verdict: "partial_edge_config_fingerprints", score: 50, confidence: 2 / 3, counts: expected().counts });
    expect(e.degraded).toHaveLength(1);
    expect(e.join.sources).toEqual([
      { source: "supplied_reference_edge_config_metadata", status: "ok", records: 1 },
      { source: "supplied_comparison_edge_config_metadata", status: "degraded", records: 3 },
    ]);
    expect(e.impact.affected_resources).toEqual([]);
    expect(e.join.edges).toEqual([]);
    expect(e.next_actions).toEqual([]);
    expect(e.memory.persisted).toBe(false);
    expect(e.onset.detected).toBe(false);
  });

  it("keeps exact digest equality independent of equal or unequal item counts and update times", () => {
    const input = {
      ...base(), selectionState: "complete",
      observations: [
        { ...known(), alias: "same", itemCount: 0, updatedAt: 1100 },
        { ...known(), alias: "different", digestAlias: "fingerprint_b" },
      ],
    };
    const e = assess(input);
    expect(e.decision).toMatchObject({ score: 50, confidence: 1, verdict: "observed_fingerprint_differences" });
    expect(e.findings.observations).toEqual([
      { ...input.observations[1], digestComparison: "different", digestReason: "different_digest_aliases", itemCountDelta: 0, updateOffsetSeconds: 0, captureOffsetSeconds: -100 },
      { ...input.observations[0], digestComparison: "same", digestReason: "matching_digest_aliases", itemCountDelta: -10, updateOffsetSeconds: 200, captureOffsetSeconds: 100 },
    ]);
    expect(e.degraded).toEqual([]);
  });

  it("retains known counts and timestamps with full typed evidence when the reference digest is unknown", () => {
    const input = base();
    input.reference = { ...input.reference, state: "partial", digestAlias: null };
    const findings: Findings = {
      scopeAlias: "sample", comparisonAlias: "config_reference", capturedAt: 1000,
      basis: "supplied_comparable_edge_config_metadata", selectionState: "partial",
      reference: { alias: "reference", state: "partial", digestAlias: null, itemCount: 10, updatedAt: 900, captureOffsetSeconds: -100 },
      observations: [
        { alias: "a_same", state: "complete", digestAlias: "fingerprint_a", itemCount: 12, updatedAt: null, digestComparison: "unknown", digestReason: "unknown_reference_digest", itemCountDelta: 2, updateOffsetSeconds: null, captureOffsetSeconds: null },
        { alias: "b_different", state: "partial", digestAlias: "fingerprint_b", itemCount: null, updatedAt: 800, digestComparison: "unknown", digestReason: "unknown_reference_digest", itemCountDelta: null, updateOffsetSeconds: -100, captureOffsetSeconds: -200 },
        { alias: "c_unknown", state: "complete", digestAlias: null, itemCount: 0, updatedAt: 1100, digestComparison: "unknown", digestReason: "unknown_both_digests", itemCountDelta: -10, updateOffsetSeconds: 200, captureOffsetSeconds: 100 },
      ],
      counts: { selectedObservations: 3, comparableDigests: 0, matchingDigests: 0, differingDigests: 0, unknownDigestComparisons: 3, comparableItemCounts: 2, comparableUpdateTimes: 2 },
      coverage: { state: "partial", digestComparisonFraction: 0 },
      digestDifferenceSharePercent: null,
    };
    expect(assessEdgeConfigFingerprint(input, now)).toEqual({ kind: "not_scored", reason: "insufficient_evidence", findings });
    expect(EdgeConfigFingerprintFindings.parse(findings)).toEqual(findings);
  });

  it("never treats two unknown digest labels as matching", () => {
    const input = { ...base(), reference: { ...known(), alias: "reference", digestAlias: null }, observations: [{ ...known(), digestAlias: null }] };
    expect(assessEdgeConfigFingerprint(input, now)).toMatchObject({ kind: "not_scored", findings: {
      observations: [{ digestComparison: "unknown", digestReason: "unknown_both_digests", itemCountDelta: 0, updateOffsetSeconds: 0 }],
      counts: { comparableDigests: 0, matchingDigests: 0, unknownDigestComparisons: 1, comparableItemCounts: 1, comparableUpdateTimes: 1 },
      digestDifferenceSharePercent: null,
    } });
  });

  it("retains each selected comparison without counting the reference or deduplicating digest labels", () => {
    const e = assess({ ...base(), selectionState: "complete", observations: [
      { ...known(), alias: "a" }, { ...known(), alias: "b" },
      { ...known(), alias: "c", digestAlias: "other" }, { ...known(), alias: "d", digestAlias: null },
    ] });
    expect(e.decision).toMatchObject({ score: 33.33, confidence: 0.75 });
    expect(e.findings.counts).toEqual({ selectedObservations: 4, comparableDigests: 3, matchingDigests: 2, differingDigests: 1, unknownDigestComparisons: 1, comparableItemCounts: 4, comparableUpdateTimes: 4 });
  });

  it("keeps unknown count and time metadata degraded without changing digest score or coverage", () => {
    for (const side of ["reference", "observation"] as const) {
      for (const field of ["itemCount", "updatedAt"] as const) {
        const input: Input = { ...base(), selectionState: "complete", observations: [known()] };
        if (side === "reference") input.reference[field] = null;
        else input.observations[0]![field] = null;
        const e = assess(input);
        expect(e.decision).toMatchObject({ score: 0, confidence: 1, verdict: "partial_edge_config_fingerprints" });
        expect(e.findings.coverage).toEqual({ state: "partial", digestComparisonFraction: 1 });
        expect(e.degraded[0]?.confidence_penalty).toBe(0);
        expect(e.findings.observations[0]?.[field === "itemCount" ? "itemCountDelta" : "updateOffsetSeconds"]).toBeNull();
      }
    }
  });

  it("retains known comparisons from partial sources without claiming complete selections", () => {
    for (const part of ["selection", "reference", "observation"] as const) {
      const input: Input = { ...base(), selectionState: "complete", observations: [known()] };
      if (part === "selection") input.selectionState = "partial";
      else if (part === "reference") input.reference.state = "partial";
      else input.observations[0]!.state = "partial";
      const e = assess(input);
      expect(e.decision).toMatchObject({ score: 0, confidence: 1, verdict: "partial_edge_config_fingerprints" });
      expect(e.degraded).toHaveLength(1);
    }
  });

  it.each(["complete", "partial", "unavailable"] as const)("retains an empty %s selection and its independent reference without a score", selectionState => {
    const result = assessEdgeConfigFingerprint({ ...base(), selectionState, observations: [] }, now);
    expect(result).toMatchObject({ kind: "not_scored", reason: "insufficient_evidence", findings: {
      selectionState, reference: expected().reference, observations: [],
      counts: { selectedObservations: 0, comparableDigests: 0, comparableItemCounts: 0, comparableUpdateTimes: 0 },
      coverage: { state: selectionState === "complete" ? "complete" : "partial", digestComparisonFraction: null },
      digestDifferenceSharePercent: null,
    } });
    expect(result).not.toHaveProperty("envelope");
    expect(result).not.toHaveProperty("decision");
  });

  it("retains unavailable rows as unknown while preserving other known comparisons", () => {
    const unavailable = { alias: "unavailable", state: "unavailable", digestAlias: null, itemCount: null, updatedAt: null };
    const e = assess({ ...base(), selectionState: "complete", observations: [known(), unavailable] });
    expect(e.decision).toMatchObject({ score: 0, confidence: 0.5 });
    expect(e.findings.observations[1]).toEqual({ ...unavailable, digestComparison: "unknown", digestReason: "unknown_observation_digest", itemCountDelta: null, updateOffsetSeconds: null, captureOffsetSeconds: null });
    expect(e.findings.counts).toMatchObject({ selectedObservations: 2, comparableDigests: 1, unknownDigestComparisons: 1 });
  });

  it("retains unavailable reference state without erasing one-sided observation metadata", () => {
    const reference = { alias: "reference", state: "unavailable", digestAlias: null, itemCount: null, updatedAt: null };
    const result = assessEdgeConfigFingerprint({ ...base(), reference, observations: [known()] }, now);
    expect(result).toMatchObject({ kind: "not_scored", findings: {
      reference: { ...reference, captureOffsetSeconds: null },
      observations: [{ ...known(), digestComparison: "unknown", digestReason: "unknown_reference_digest", itemCountDelta: null, updateOffsetSeconds: null, captureOffsetSeconds: -100 }],
      counts: { selectedObservations: 1, comparableDigests: 0, comparableItemCounts: 0, comparableUpdateTimes: 0 },
      coverage: { state: "partial", digestComparisonFraction: 0 },
    } });
  });

  it("distinguishes zero item counts from unknown fields without inferring configuration absence", () => {
    const input = { ...base(), selectionState: "complete", reference: { ...known(), alias: "reference", itemCount: 0 }, observations: [{ ...known(), itemCount: 0 }] };
    const e = assess(input);
    expect(e.decision).toMatchObject({ score: 0, confidence: 1, verdict: "observed_fingerprint_matches" });
    expect(e.findings.observations[0]).toMatchObject({ itemCount: 0, itemCountDelta: 0 });
    expect(e.findings.counts.comparableItemCounts).toBe(1);
    expect(e.degraded).toEqual([]);
    const unknown = assess({ ...input, observations: [{ ...known(), itemCount: null }] });
    expect(unknown.findings.observations[0]?.itemCountDelta).toBeNull();
    expect(unknown.findings.counts.comparableItemCounts).toBe(0);
    expect(unknown.decision).toMatchObject({ score: 0, confidence: 1 });
  });

  it("preserves both signs and extreme accepted timestamp/count differences, including times after capture", () => {
    const positive = assess({
      ...base(), selectionState: "complete", capturedAt: 1,
      reference: { ...known(), alias: "reference", updatedAt: 1, itemCount: 0 },
      observations: [{ ...known(), updatedAt: 4_102_444_800, itemCount: 1_000_000_000 }],
    });
    expect(positive.findings.observations[0]).toMatchObject({ itemCountDelta: 1_000_000_000, updateOffsetSeconds: 4_102_444_799, captureOffsetSeconds: 4_102_444_799 });
    expect(positive.findings.reference.captureOffsetSeconds).toBe(0);
    expect(positive.degraded).toEqual([]);
    const negative = assess({
      ...base(), selectionState: "complete", capturedAt: 4_102_444_800,
      reference: { ...known(), alias: "reference", updatedAt: 4_102_444_800, itemCount: 1_000_000_000 },
      observations: [{ ...known(), updatedAt: 1, itemCount: 0 }],
    });
    expect(negative.findings.observations[0]).toMatchObject({ itemCountDelta: -1_000_000_000, updateOffsetSeconds: -4_102_444_799, captureOffsetSeconds: -4_102_444_799 });
    const futureReference = assess({ ...base(), selectionState: "complete", reference: { ...known(), alias: "reference", updatedAt: 1200 }, observations: [known()] });
    expect(futureReference.findings.reference.captureOffsetSeconds).toBe(200);
    expect(futureReference.findings.observations[0]?.updateOffsetSeconds).toBe(-300);
  });

  it("uses exact case-sensitive digest labels and separate observation/digest namespaces", () => {
    const e = assess({ ...base(), selectionState: "complete", reference: { ...known(), alias: "reference", digestAlias: "Digest" }, observations: [
      { ...known(), alias: "B", digestAlias: "digest" },
      { ...known(), alias: "a", digestAlias: "reference" },
    ] });
    expect(e.findings.observations.map(r => r.alias)).toEqual(["B", "a"]);
    expect(e.decision).toMatchObject({ score: 100, confidence: 1 });
  });

  it("rejects duplicate and self-comparison aliases, excess rows and unavailable-with-data claims", () => {
    const invalid = [
      { ...base(), observations: [known(), known()] },
      { ...base(), observations: [{ ...known(), alias: "reference" }] },
      { ...base(), observations: Array.from({ length: 17 }, (_, i) => ({ ...known(), alias: "o_" + i })) },
      { ...base(), selectionState: "unavailable" },
      { ...base(), reference: { ...base().reference, state: "unavailable" } },
      { ...base(), observations: [{ ...known(), state: "unavailable" }] },
    ];
    for (const field of ["digestAlias", "itemCount", "updatedAt"] as const) {
      const unavailable = { ...known(), state: "unavailable", digestAlias: null, itemCount: null, updatedAt: null, [field]: known()[field] };
      invalid.push({ ...base(), observations: [unavailable] });
    }
    for (const input of invalid) expect(EdgeConfigFingerprintInput.safeParse(input).success).toBe(false);
  });

  it("requires bounded explicit labels, states, fields, counts and timestamps", () => {
    for (const alias of ["", "x".repeat(49), "a b", "a.b", "a/b", "a@b", "é", undefined]) {
      expect(EdgeConfigFingerprintInput.safeParse({ ...base(), scopeAlias: alias }).success).toBe(false);
      expect(EdgeConfigFingerprintInput.safeParse({ ...base(), comparisonAlias: alias }).success).toBe(false);
      expect(EdgeConfigFingerprintInput.safeParse({ ...base(), reference: { ...known(), alias } }).success).toBe(false);
      expect(EdgeConfigFingerprintInput.safeParse({ ...base(), observations: [{ ...known(), digestAlias: alias }] }).success).toBe(false);
    }
    for (const itemCount of [-1, 1.5, 1_000_000_001, Infinity, Number.NaN, "0", undefined]) {
      expect(EdgeConfigFingerprintInput.safeParse({ ...base(), reference: { ...base().reference, itemCount } }).success).toBe(false);
      expect(EdgeConfigFingerprintInput.safeParse({ ...base(), observations: [{ ...known(), itemCount }] }).success).toBe(false);
    }
    for (const value of [0, -1, 1.5, 4_102_444_801, "1000", undefined, Infinity, Number.NaN]) {
      expect(EdgeConfigFingerprintInput.safeParse({ ...base(), capturedAt: value }).success).toBe(false);
      expect(EdgeConfigFingerprintInput.safeParse({ ...base(), reference: { ...base().reference, updatedAt: value } }).success).toBe(false);
      expect(EdgeConfigFingerprintInput.safeParse({ ...base(), observations: [{ ...known(), updatedAt: value }] }).success).toBe(false);
    }
    for (const input of [
      { ...base(), basis: "live_edge_config" }, { ...base(), observations: undefined },
      { ...base(), selectionState: "absent" }, { ...base(), reference: { ...base().reference, state: "absent" } },
      { ...base(), observations: [{ ...known(), state: undefined }] },
      { ...base(), reference: { ...base().reference, digestAlias: undefined } },
    ]) expect(EdgeConfigFingerprintInput.safeParse(input).success).toBe(false);
  });

  it("rejects raw content, identity and token fields at every observation boundary", () => {
    for (const field of ["items", "rawDigest", "token", "edgeConfigId", "projectId", "url", "teamId"]) {
      expect(EdgeConfigFingerprintInput.safeParse({ ...base(), [field]: "unsupported" }).success).toBe(false);
      expect(EdgeConfigFingerprintInput.safeParse({ ...base(), reference: { ...base().reference, [field]: "unsupported" } }).success).toBe(false);
      expect(EdgeConfigFingerprintInput.safeParse({ ...base(), observations: [{ ...known(), [field]: "unsupported" }] }).success).toBe(false);
    }
  });

  it("rejects fabricated comparisons, offsets, coverage, counts, ordering and source consistency", () => {
    const f = expected();
    const invalid = [
      { ...f, reference: { ...f.reference, captureOffsetSeconds: 100 } },
      { ...f, reference: { ...f.reference, digestAlias: null } },
      { ...f, reference: { ...f.reference, state: "unavailable" } },
      { ...f, observations: [{ ...f.observations[0], digestComparison: "different" }, ...f.observations.slice(1)] },
      { ...f, observations: [{ ...f.observations[0], digestReason: "unknown_observation_digest" }, ...f.observations.slice(1)] },
      { ...f, observations: [{ ...f.observations[0], itemCountDelta: -2 }, ...f.observations.slice(1)] },
      { ...f, observations: [{ ...f.observations[0], updateOffsetSeconds: 0 }, ...f.observations.slice(1)] },
      { ...f, observations: [{ ...f.observations[0], captureOffsetSeconds: 0 }, ...f.observations.slice(1)] },
      { ...f, observations: [...f.observations].reverse() },
      { ...f, counts: { ...f.counts, comparableItemCounts: 3 } },
      { ...f, counts: { ...f.counts, comparableUpdateTimes: 3 } },
      { ...f, counts: { ...f.counts, selectedObservations: 4 } },
      { ...f, coverage: { state: "complete", digestComparisonFraction: 2 / 3 } },
      { ...f, coverage: { ...f.coverage, digestComparisonFraction: 1 } },
      { ...f, digestDifferenceSharePercent: 0 },
      { ...f, selectionState: "unavailable" },
      { ...f, hidden: true }, { ...f, counts: { ...f.counts, hidden: 0 } },
      { ...f, reference: { ...f.reference, hidden: true } },
      { ...f, observations: [{ ...f.observations[0], hidden: true }, ...f.observations.slice(1)] },
    ];
    for (const findings of invalid) expect(EdgeConfigFingerprintFindings.safeParse(findings).success).toBe(false);
  });

  it("sorts without mutating input and leaves observation semantics independent of reporting time", () => {
    const input = base();
    const before = JSON.stringify(input);
    const e = assess(input);
    expect(e.findings).toEqual(expected());
    expect(assess({ ...input, observations: [...input.observations].reverse() })).toEqual(e);
    expect(JSON.stringify(input)).toBe(before);
    const later = assessEdgeConfigFingerprint(input, () => new Date("2027-01-01T00:00:00Z"));
    if (later.kind !== "validated_candidate") throw Error("Expected scored fingerprint comparison");
    expect(later.envelope.findings).toEqual(e.findings);
    expect(later.envelope.decision).toEqual(e.decision);
    expect(later.envelope.generated_at).not.toBe(e.generated_at);
  });

  it("retains maximum-cardinality and maximum-alias scored and unscored records under the canonical cap", () => {
    const input: Input = {
      scopeAlias: "s".repeat(48), comparisonAlias: "c".repeat(48), capturedAt: 4_102_444_800,
      basis: "supplied_comparable_edge_config_metadata", selectionState: "partial",
      reference: { alias: "r".repeat(48), state: "partial", digestAlias: "q".repeat(48), itemCount: 1_000_000_000, updatedAt: 4_102_444_800 },
      observations: Array.from({ length: 16 }, (_, i) => ({
        alias: "o" + String(i).padStart(2, "0") + "x".repeat(45), state: "partial",
        digestAlias: "d" + String(i).padStart(2, "0") + "x".repeat(45), itemCount: 0, updatedAt: 1,
      })),
    };
    const scored = assess(input);
    const unscored = assessEdgeConfigFingerprint({ ...input, reference: { ...input.reference, digestAlias: null } }, now);
    if (unscored.kind !== "not_scored") throw Error("Expected full unscored fingerprint evidence");
    const unscoredRecord = { protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: unscored.findings };
    const inputBytes = Buffer.byteLength(JSON.stringify(input));
    const qualifiedBytes = Buffer.byteLength(JSON.stringify(scored));
    const unscoredBytes = Buffer.byteLength(JSON.stringify(unscoredRecord));
    console.info("HUGR_EDGE_CONFIG_FINGERPRINT_BOUND " + JSON.stringify({ tool: TOOL, observations: 16, inputBytes, qualifiedBytes, unscoredBytes, providerCalls: 0, providerCallBasis: "source_review_only" }));
    expect(qualifiedBytes).toBeLessThanOrEqual(20_000);
    expect(unscoredBytes).toBeLessThanOrEqual(20_000);
    expect(scored.findings.observations).toHaveLength(16);
    expect(unscored.findings.observations).toHaveLength(16);
    expect(scored.findings.reference.alias).toBe(input.reference.alias);
    expect(unscored.findings.reference.alias).toBe(input.reference.alias);
    expect(scored.decision).toMatchObject({ score: 100, confidence: 1 });
    expect(unscored.findings.counts).toMatchObject({ comparableDigests: 0, comparableItemCounts: 16, comparableUpdateTimes: 16 });
    expect(EdgeConfigFingerprintFindings.safeParse(unscored.findings).success).toBe(true);
    expect(unscored.findings.observations.every(r => r.itemCountDelta === -1_000_000_000 && r.updateOffsetSeconds === -4_102_444_799)).toBe(true);
  });
});
