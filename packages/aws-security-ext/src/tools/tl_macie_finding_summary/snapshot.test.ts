import { describe, it, expect } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import {
  assessMacieBucketFindingThreshold, MacieBucketFindingThresholdInput,
  MacieBucketFindingThresholdFindings, TOOL,
} from "./snapshot.js";

const now = () => new Date("2026-01-01T00:00:00Z");
const base = () => ({
  scopeAlias: "sample", capturedAt: 500, selectionState: "complete",
  basis: "supplied_selected_bucket_finding_observations", findingsState: "complete", minSeverity: "medium",
  buckets: [{ alias: "c", threshold: 1 }, { alias: "b", threshold: 2 }, { alias: "a", threshold: 2 }],
  findings: [
    { alias: "f4", bucketAlias: null, severity: "high" },
    { alias: "f3", bucketAlias: "b", severity: "low" },
    { alias: "f2", bucketAlias: "a", severity: "medium" },
    { alias: "f1", bucketAlias: "a", severity: "high" },
  ],
});
const expected = () => ({
  scopeAlias: "sample", capturedAt: 500, selectionState: "complete",
  basis: "supplied_selected_bucket_finding_observations", findingsState: "complete", minSeverity: "medium",
  findings: [
    { alias: "f1", bucketAlias: "a", severity: "high", attribution: "selected_bucket", severityCheck: "meets" },
    { alias: "f2", bucketAlias: "a", severity: "medium", attribution: "selected_bucket", severityCheck: "meets" },
    { alias: "f3", bucketAlias: "b", severity: "low", attribution: "selected_bucket", severityCheck: "below" },
    { alias: "f4", bucketAlias: null, severity: "high", attribution: "unknown", severityCheck: "meets" },
  ],
  buckets: [
    { alias: "a", threshold: 2, knownMatchingFindings: 2, possibleAdditionalSuppliedFindings: 1, maximumMatchingFindings: 3, thresholdState: "reached" },
    { alias: "b", threshold: 2, knownMatchingFindings: 0, possibleAdditionalSuppliedFindings: 1, maximumMatchingFindings: 1, thresholdState: "below" },
    { alias: "c", threshold: 1, knownMatchingFindings: 0, possibleAdditionalSuppliedFindings: 1, maximumMatchingFindings: 1, thresholdState: "indeterminate" },
  ],
  coverage: { state: "partial", determinateBucketFraction: 2 / 3 },
  counts: {
    selectedBuckets: 3, suppliedFindings: 4, selectedBucketAttributedFindings: 3,
    outsideSelectionFindings: 0, unknownBucketFindings: 1, knownSeverityFindings: 4,
    unknownSeverityFindings: 0, observedQualifyingFindings: 3,
    determinateBuckets: 2, reachedThresholdBuckets: 1, belowThresholdBuckets: 1, indeterminateBuckets: 1,
  },
  reachedThresholdSharePercent: 50,
});
const assess = (raw: unknown = base()) => {
  const r = assessMacieBucketFindingThreshold(raw, now);
  if (r.kind !== "validated_candidate") throw Error("expected scored report");
  const checked = prepareQualifiedEnvelope(TOOL, r.envelope, MacieBucketFindingThresholdFindings);
  if (!checked.ok) throw Error(checked.reason);
  return r.envelope;
};
const unscored = (raw: unknown) => {
  const r = assessMacieBucketFindingThreshold(raw, now);
  if (r.kind !== "not_scored") throw Error("expected unscored report");
  expect(r.reason).toBe("insufficient_evidence");
  expect(r).not.toHaveProperty("envelope");
  expect(MacieBucketFindingThresholdFindings.safeParse(r.findings).success).toBe(true);
  expect(r.findings.reachedThresholdSharePercent).toBeNull();
  return r.findings;
};

describe(TOOL, () => {
  it("preserves supplied attribution and separates reached, below and indeterminate thresholds", () => {
    const e = assess();
    expect(e.findings).toEqual(expected());
    expect(e.decision).toMatchObject({ score: 50, confidence: 2 / 3, verdict: "partial_bucket_threshold_evidence" });
    expect(e.impact.affected_resources).toEqual([]);
    expect(e.next_actions).toEqual([]);
    expect(e.join.edges).toEqual([]);
    expect(e.join.correlations).toEqual([]);
    expect(e.degraded).toHaveLength(1);
  });

  it("uses inclusive severity and count thresholds", () => {
    const findings = ["low", "medium", "high"].map((severity, i) => ({ alias: "f" + i, bucketAlias: "a", severity }));
    for (const [minSeverity, known] of [["low", 3], ["medium", 2], ["high", 1]] as const) {
      const e = assess({ ...base(), minSeverity, findings, buckets: [{ alias: "a", threshold: known }] });
      expect(e.findings.buckets[0]).toMatchObject({ knownMatchingFindings: known, maximumMatchingFindings: known, thresholdState: "reached" });
      expect(e.decision).toMatchObject({ score: 100, confidence: 1, verdict: "observed_bucket_threshold_evidence" });
      expect(e.degraded).toEqual([]);
    }
  });

  it("retains unknown severity in the assigned bucket without increasing known counts", () => {
    const f = unscored({
      ...base(), buckets: [{ alias: "a", threshold: 1 }],
      findings: [{ alias: "f", bucketAlias: "a", severity: null }],
    });
    expect(f.findings).toEqual([{ alias: "f", bucketAlias: "a", severity: null, attribution: "selected_bucket", severityCheck: "unknown" }]);
    expect(f.buckets).toEqual([{ alias: "a", threshold: 1, knownMatchingFindings: 0, possibleAdditionalSuppliedFindings: 1, maximumMatchingFindings: 1, thresholdState: "indeterminate" }]);
    expect(f.counts).toMatchObject({ unknownSeverityFindings: 1, unknownBucketFindings: 0, determinateBuckets: 0 });
  });

  it("treats unknown bucket and severity as one possible finding per bucket, not two", () => {
    const f = unscored({
      ...base(), buckets: [{ alias: "a", threshold: 1 }, { alias: "b", threshold: 1 }],
      findings: [{ alias: "f", bucketAlias: null, severity: null }],
    });
    expect(f.buckets.map(r => [r.knownMatchingFindings, r.possibleAdditionalSuppliedFindings, r.maximumMatchingFindings])).toEqual([[0, 1, 1], [0, 1, 1]]);
    expect(f.counts).toMatchObject({ unknownSeverityFindings: 1, unknownBucketFindings: 1, suppliedFindings: 1 });
  });

  it("does not count unknown-attribution findings below the supplied minimum as possible matches", () => {
    const e = assess({ ...base(), findings: [{ alias: "f", bucketAlias: null, severity: "low" }] });
    expect(e.decision.score).toBe(0);
    expect(e.findings.buckets.every(r => r.thresholdState === "below" && r.maximumMatchingFindings === 0)).toBe(true);
    expect(e.findings.counts.unknownBucketFindings).toBe(1);
    expect(e.findings.coverage.state).toBe("partial");
  });

  it("retains findings assigned outside the selected buckets without contaminating their counts", () => {
    const e = assess({
      ...base(), findings: [{ alias: "f", bucketAlias: "outside", severity: "high" }, { alias: "u", bucketAlias: "outside", severity: null }],
    });
    expect(e.findings.findings.map(r => r.attribution)).toEqual(["outside_selection", "outside_selection"]);
    expect(e.findings.counts).toMatchObject({ outsideSelectionFindings: 2, selectedBucketAttributedFindings: 0, observedQualifyingFindings: 1 });
    expect(e.findings.buckets.every(r => r.maximumMatchingFindings === 0)).toBe(true);
    expect(e.decision.score).toBe(0);
  });

  it("preserves reached thresholds under partial evidence while withholding below claims", () => {
    const e = assess({ ...base(), findingsState: "partial" });
    expect(e.findings.buckets.map(r => [r.thresholdState, r.maximumMatchingFindings])).toEqual([["reached", null], ["indeterminate", null], ["indeterminate", null]]);
    expect(e.decision).toMatchObject({ score: 100, confidence: 1 / 3 });
    expect(e.findings.counts).toMatchObject({ determinateBuckets: 1, belowThresholdBuckets: 0 });
  });

  it("scores complete empty observations as measured zero threshold reach", () => {
    const e = assess({ ...base(), findings: [] });
    expect(e.decision).toMatchObject({ score: 0, confidence: 1, verdict: "observed_bucket_threshold_evidence" });
    expect(e.findings.counts).toMatchObject({ suppliedFindings: 0, determinateBuckets: 3, belowThresholdBuckets: 3 });
    expect(e.findings.buckets.every(r => r.maximumMatchingFindings === 0 && r.thresholdState === "below")).toBe(true);
  });

  it("retains partial-empty and unavailable observations as distinct unscored evidence", () => {
    const outcomes = ["partial", "unavailable"].map(findingsState => unscored({ ...base(), findingsState, findings: [] }));
    expect(outcomes.map(r => r.findingsState)).toEqual(["partial", "unavailable"]);
    for (const f of outcomes) {
      expect(f.counts).toMatchObject({ suppliedFindings: 0, determinateBuckets: 0, indeterminateBuckets: 3 });
      expect(f.buckets.every(r => r.maximumMatchingFindings === null && r.thresholdState === "indeterminate")).toBe(true);
    }
  });

  it("does not derive a finite upper bound from a high threshold with a partial list", () => {
    const f = unscored({ ...base(), findingsState: "partial", buckets: [{ alias: "a", threshold: 1_000_000 }] });
    expect(f.buckets[0]).toMatchObject({ knownMatchingFindings: 2, maximumMatchingFindings: null, thresholdState: "indeterminate" });
  });

  it("can prove below from a complete list despite unresolved attribution when every possibility is below the threshold", () => {
    const e = assess({ ...base(), buckets: [{ alias: "a", threshold: 10 }] });
    expect(e.findings.buckets[0]).toMatchObject({ knownMatchingFindings: 2, possibleAdditionalSuppliedFindings: 1, maximumMatchingFindings: 3, thresholdState: "below" });
    expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
    expect(e.findings.coverage.state).toBe("partial");
  });

  it("keeps a partial bucket selection distinct from fully observed individual threshold decisions", () => {
    const e = assess({ ...base(), selectionState: "partial", findings: [] });
    expect(e.decision).toMatchObject({ score: 0, confidence: 1, verdict: "partial_bucket_threshold_evidence" });
    expect(e.degraded[0]?.confidence_penalty).toBe(0);
    expect(e.findings.selectionState).toBe("partial");
  });

  it("rejects duplicate identities and contradictory unavailable evidence", () => {
    for (const invalid of [
      { ...base(), buckets: [{ alias: "a", threshold: 1 }, { alias: "a", threshold: 2 }] },
      { ...base(), findings: [{ alias: "f", bucketAlias: "a", severity: "low" }, { alias: "f", bucketAlias: "b", severity: "high" }] },
      { ...base(), findingsState: "unavailable" },
    ]) expect(MacieBucketFindingThresholdInput.safeParse(invalid).success).toBe(false);
  });

  it("rejects unsupported provider fields, raw identities and invalid scalars", () => {
    for (const invalid of [
      { ...base(), region: "unsupported" }, { ...base(), scopeAlias: "raw bucket name" },
      { ...base(), scopeAlias: "x".repeat(49) }, { ...base(), capturedAt: 0 },
      { ...base(), capturedAt: 1.5 }, { ...base(), capturedAt: 4_102_444_801 },
      { ...base(), capturedAt: Number.NaN }, { ...base(), capturedAt: Number.POSITIVE_INFINITY },
      { ...base(), basis: "live_macie_data" }, { ...base(), minSeverity: "critical" },
      { ...base(), selectionState: "unavailable" }, { ...base(), findingsState: "unknown" },
      { ...base(), buckets: [{ alias: "a", threshold: 0 }] },
      { ...base(), buckets: [{ alias: "a", threshold: 1.5 }] },
      { ...base(), buckets: [{ alias: "a", threshold: 1_000_001 }] },
      { ...base(), buckets: [{ alias: "a", threshold: Number.POSITIVE_INFINITY }] },
      { ...base(), buckets: [{ alias: "a", threshold: 1, arn: "unsupported" }] },
      { ...base(), findings: [{ alias: "arn:aws:macie2:raw", bucketAlias: "a", severity: "high" }] },
      { ...base(), findings: [{ alias: "f", bucketAlias: "https://example.invalid", severity: "high" }] },
      { ...base(), findings: [{ alias: "f", bucketAlias: "a", severity: "High" }] },
      { ...base(), findings: [{ alias: "f", bucketAlias: "a", severity: "high", raw: {} }] },
      { ...base(), findings: [{ alias: "f", severity: "high" }] },
    ]) expect(MacieBucketFindingThresholdInput.safeParse(invalid).success).toBe(false);
  });

  it("enforces the input row limits", () => {
    for (const invalid of [
      { ...base(), buckets: [] },
      { ...base(), buckets: Array.from({ length: 13 }, (_, i) => ({ alias: "b" + i, threshold: 1 })) },
      { ...base(), findings: Array.from({ length: 25 }, (_, i) => ({ alias: "f" + i, bucketAlias: "a", severity: "high" })) },
    ]) expect(MacieBucketFindingThresholdInput.safeParse(invalid).success).toBe(false);
  });

  it("validates retained upper bounds and threshold states without silently accepting fabricated below results", () => {
    const f = expected();
    expect(MacieBucketFindingThresholdFindings.safeParse(f).success).toBe(true);
    for (const invalid of [
      { ...f, unexpected: true },
      { ...f, buckets: [{ ...f.buckets[0]!, maximumMatchingFindings: 4 }] },
      { ...f, buckets: [{ ...f.buckets[1]!, thresholdState: "reached" }] },
      { ...f, buckets: [{ ...f.buckets[2]!, thresholdState: "below" }] },
      { ...f, buckets: [{ ...f.buckets[2]!, maximumMatchingFindings: null }] },
      { ...f, findingsState: "partial" },
    ]) expect(MacieBucketFindingThresholdFindings.safeParse(invalid).success).toBe(false);
  });

  it("sorts findings and selected buckets deterministically without mutating the input", () => {
    const s = base();
    const original = structuredClone(s);
    expect(assess({ ...s, findings: [...s.findings].reverse(), buckets: [...s.buckets].reverse() })).toEqual(assess(s));
    expect(s).toEqual(original);
  });

  it("retains every maximum-bound row and bucket under the canonical payload cap", () => {
    const alias = (prefix: string, i: number) => prefix + String(i).padStart(2, "0") + "x".repeat(45);
    const s = {
      ...base(), scopeAlias: "s".repeat(48), capturedAt: 4_102_444_800,
      buckets: Array.from({ length: 12 }, (_, i) => ({ alias: alias("b", i), threshold: 1_000_000 })),
      findings: Array.from({ length: 24 }, (_, i) => ({ alias: alias("f", i), bucketAlias: alias("b", i % 12), severity: "medium" })),
    };
    const e = assess(s);
    expect(e.findings.findings).toHaveLength(24);
    expect(e.findings.buckets).toHaveLength(12);
    expect(e.findings.counts).toMatchObject({ suppliedFindings: 24, selectedBuckets: 12, belowThresholdBuckets: 12 });
    const checked = prepareQualifiedEnvelope(TOOL, e, MacieBucketFindingThresholdFindings);
    if (!checked.ok) throw Error(checked.reason);
    expect(checked.utf8Bytes).toBeLessThan(20_000);
    const u = unscored({ ...s, findingsState: "partial" });
    expect(u.findings).toHaveLength(24);
    expect(u.buckets).toHaveLength(12);
    const unscoredBytes = new TextEncoder().encode(JSON.stringify({ protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: u })).byteLength;
    expect(unscoredBytes).toBeLessThan(20_000);
    console.log("HUGR_MACIE_THRESHOLDS " + JSON.stringify({
      tool: TOOL, qualifiedBytes: checked.utf8Bytes, unscoredBytes,
      providerCalls: 0, providerCallsBasis: "source-reviewed; not an instrumented network trace",
    }));
  });
});
