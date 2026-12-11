import { describe, it, expect } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import {
  assessRelatedReferenceOverlap, RelatedReferenceOverlapInput, RelatedReferenceOverlapFindings, TOOL,
} from "./snapshot.js";

const now = () => new Date("2026-01-01T00:00:00Z");
const row = (alias: string, findingAliases: string[] = [], findingGroupAliases: string[] = [], state = "complete") => ({
  alias, state, findingAliases, findingGroupAliases,
});
const base = () => ({
  scopeAlias: "sample", capturedAt: 500, selectionState: "complete",
  basis: "supplied_selected_investigation_related_references",
  investigations: [
    row("d", [], [], "unavailable"),
    row("b", ["shared", "f3"], ["shared", "g2"], "partial"),
    row("a", ["shared", "f1"], ["shared"]),
    row("c"),
  ],
});
const expectedFindings = () => ({
  scopeAlias: "sample", capturedAt: 500, selectionState: "complete",
  basis: "supplied_selected_investigation_related_references",
  investigations: [
    row("a", ["f1", "shared"], ["shared"]),
    row("b", ["f3", "shared"], ["g2", "shared"], "partial"), row("c"), row("d", [], [], "unavailable"),
  ],
  references: [
    { kind: "finding", alias: "f1", investigationAliases: ["a"], observedInvestigationCount: 1 },
    { kind: "finding", alias: "f3", investigationAliases: ["b"], observedInvestigationCount: 1 },
    { kind: "finding", alias: "shared", investigationAliases: ["a", "b"], observedInvestigationCount: 2 },
    { kind: "finding_group", alias: "g2", investigationAliases: ["b"], observedInvestigationCount: 1 },
    { kind: "finding_group", alias: "shared", investigationAliases: ["a", "b"], observedInvestigationCount: 2 },
  ],
  pairs: [
    { leftAlias: "a", rightAlias: "b", state: "partial", observedFindingOverlapCount: 1, observedFindingGroupOverlapCount: 1, observedReferenceOverlapCount: 2 },
    { leftAlias: "a", rightAlias: "c", state: "complete", observedFindingOverlapCount: 0, observedFindingGroupOverlapCount: 0, observedReferenceOverlapCount: 0 },
    { leftAlias: "a", rightAlias: "d", state: "unavailable", observedFindingOverlapCount: null, observedFindingGroupOverlapCount: null, observedReferenceOverlapCount: null },
    { leftAlias: "b", rightAlias: "c", state: "partial", observedFindingOverlapCount: 0, observedFindingGroupOverlapCount: 0, observedReferenceOverlapCount: 0 },
    { leftAlias: "b", rightAlias: "d", state: "unavailable", observedFindingOverlapCount: null, observedFindingGroupOverlapCount: null, observedReferenceOverlapCount: null },
    { leftAlias: "c", rightAlias: "d", state: "unavailable", observedFindingOverlapCount: null, observedFindingGroupOverlapCount: null, observedReferenceOverlapCount: null },
  ],
  coverage: { state: "partial", completeObservationListFraction: 0.5 },
  counts: {
    selectedInvestigations: 4, completeObservationLists: 2, partialObservationLists: 1, unavailableObservationLists: 1,
    observedReferenceOccurrences: 7, distinctFindingReferences: 3, distinctFindingGroupReferences: 2,
    distinctReferences: 5, repeatedReferences: 2, pairs: 6, completePairs: 1, partialPairs: 2, unavailablePairs: 3,
  },
  observedRepeatedReferenceSharePercent: 40,
});
const assess = (raw: unknown = base()) => {
  const report = assessRelatedReferenceOverlap(raw, now);
  if (report.kind !== "validated_candidate") throw Error("expected scored report");
  const checked = prepareQualifiedEnvelope(TOOL, report.envelope, RelatedReferenceOverlapFindings);
  if (!checked.ok) throw Error(checked.reason);
  return report.envelope;
};
const unscored = (raw: unknown) => {
  const report = assessRelatedReferenceOverlap(raw, now);
  if (report.kind !== "not_scored") throw Error("expected unscored report");
  expect(report.reason).toBe("insufficient_evidence");
  expect(report).not.toHaveProperty("envelope");
  expect(RelatedReferenceOverlapFindings.safeParse(report.findings).success).toBe(true);
  return report.findings;
};
const bounded = () => {
  const findings = Array.from({ length: 18 }, (_, i) => "f" + String(i).padStart(2, "0") + "x".repeat(45));
  const groups = Array.from({ length: 6 }, (_, i) => "g" + String(i).padStart(2, "0") + "x".repeat(45));
  return {
    ...base(), scopeAlias: "s".repeat(48), capturedAt: 4_102_444_800,
    investigations: Array.from({ length: 6 }, (_, i) => row(
      "i" + String(i).padStart(2, "0") + "x".repeat(45),
      i < 2 ? [...findings] : i === 2 ? findings.slice(0, 10) : [],
      i < 3 ? [...groups] : [], i === 0 ? "partial" : "complete",
    )),
  };
};

describe(TOOL, () => {
  it("preserves typed reference lists, derives a deduplicated reverse union and reports compact witnessed pair counts", () => {
    const e = assess();
    expect(e.decision).toMatchObject({ score: 40, confidence: 0.5, verdict: "partial_reference_overlap" });
    expect(e.findings).toEqual(expectedFindings());
    expect(e.impact.affected_resources).toEqual([]);
    expect(e.next_actions).toEqual([]);
    expect(e.join.edges).toEqual([]);
    expect(e.join.correlations).toEqual([]);
    expect(e.degraded).toHaveLength(1);
  });

  it("never joins a finding alias to an identically named finding-group alias", () => {
    const e = assess({ ...base(), investigations: [row("right", [], ["same"]), row("left", ["same"])] });
    expect(e.decision).toMatchObject({ score: 0, confidence: 1, verdict: "observed_reference_overlap" });
    expect(e.findings.references).toEqual([
      { kind: "finding", alias: "same", investigationAliases: ["left"], observedInvestigationCount: 1 },
      { kind: "finding_group", alias: "same", investigationAliases: ["right"], observedInvestigationCount: 1 },
    ]);
    expect(e.findings.pairs).toEqual([
      { leftAlias: "left", rightAlias: "right", state: "complete", observedFindingOverlapCount: 0, observedFindingGroupOverlapCount: 0, observedReferenceOverlapCount: 0 },
    ]);
    expect(e.findings.counts).toMatchObject({ distinctReferences: 2, repeatedReferences: 0, observedReferenceOccurrences: 2 });
  });

  it("counts a reference once in the union even when it recurs in every investigation", () => {
    const e = assess({ ...base(), investigations: [row("c", ["f"]), row("a", ["f"]), row("b", ["f"])] });
    expect(e.findings.references).toEqual([
      { kind: "finding", alias: "f", investigationAliases: ["a", "b", "c"], observedInvestigationCount: 3 },
    ]);
    expect(e.findings.counts).toMatchObject({ distinctReferences: 1, repeatedReferences: 1, observedReferenceOccurrences: 3, pairs: 3 });
    expect(e.decision.score).toBe(100);
    expect(e.findings.pairs.map(p => p.observedReferenceOverlapCount)).toEqual([1, 1, 1]);
  });

  it("keeps pair overlap null whenever either observation is unavailable", () => {
    const e = assess();
    const pairs = e.findings.pairs.filter(p => p.state === "unavailable");
    expect(pairs).toHaveLength(3);
    for (const p of pairs) expect(p).toMatchObject({
      observedFindingOverlapCount: null, observedFindingGroupOverlapCount: null, observedReferenceOverlapCount: null,
    });
    expect(e.findings.investigations.find(r => r.alias === "d")).toEqual(row("d", [], [], "unavailable"));
  });

  it("reports available partial pair counts while preserving their partial state", () => {
    const e = assess();
    expect(e.findings.pairs.filter(p => p.state === "partial")).toEqual([
      { leftAlias: "a", rightAlias: "b", state: "partial", observedFindingOverlapCount: 1, observedFindingGroupOverlapCount: 1, observedReferenceOverlapCount: 2 },
      { leftAlias: "b", rightAlias: "c", state: "partial", observedFindingOverlapCount: 0, observedFindingGroupOverlapCount: 0, observedReferenceOverlapCount: 0 },
    ]);
  });

  it("scores positive partial-only unions descriptively with zero complete-list fraction", () => {
    for (const second of ["x", "y"]) {
      const e = assess({ ...base(), investigations: [row("a", ["x"], [], "partial"), row("b", [second], [], "partial")] });
      expect(e.decision).toMatchObject({ score: second === "x" ? 100 : 0, confidence: 0, verdict: "partial_reference_overlap" });
      expect(e.findings.coverage).toEqual({ state: "partial", completeObservationListFraction: 0 });
      expect(e.findings.pairs[0]?.state).toBe("partial");
    }
  });

  it("scores a single nonempty observation at zero without inventing a pair", () => {
    const e = assess({ ...base(), investigations: [row("a", ["f"], ["g"])] });
    expect(e.decision).toMatchObject({ score: 0, confidence: 1, verdict: "observed_reference_overlap" });
    expect(e.findings.pairs).toEqual([]);
    expect(e.findings.counts).toMatchObject({ selectedInvestigations: 1, distinctReferences: 2, repeatedReferences: 0, pairs: 0 });
  });

  it("keeps partial selection distinct from complete individual reference lists", () => {
    const e = assess({ ...base(), selectionState: "partial", investigations: [row("a", ["f"]), row("b", ["f"])] });
    expect(e.decision).toMatchObject({ score: 100, confidence: 1, verdict: "partial_reference_overlap" });
    expect(e.findings.coverage).toEqual({ state: "partial", completeObservationListFraction: 1 });
    expect(e.findings.pairs[0]?.state).toBe("complete");
    expect(e.degraded[0]?.confidence_penalty).toBe(0);
  });

  it("retains a known-empty union without inventing a score", () => {
    const f = unscored({ ...base(), investigations: [row("b"), row("a")] });
    expect(f.investigations).toEqual([row("a"), row("b")]);
    expect(f.references).toEqual([]);
    expect(f.observedRepeatedReferenceSharePercent).toBeNull();
    expect(f.coverage).toEqual({ state: "complete", completeObservationListFraction: 1 });
    expect(f.pairs).toEqual([
      { leftAlias: "a", rightAlias: "b", state: "complete", observedFindingOverlapCount: 0, observedFindingGroupOverlapCount: 0, observedReferenceOverlapCount: 0 },
    ]);
  });

  it("retains every unavailable observation and null pair counts when the union is unavailable", () => {
    const f = unscored({ ...base(), investigations: [row("b", [], [], "unavailable"), row("a", [], [], "unavailable")] });
    expect(f.investigations).toEqual([row("a", [], [], "unavailable"), row("b", [], [], "unavailable")]);
    expect(f.references).toEqual([]);
    expect(f.counts).toMatchObject({ completeObservationLists: 0, unavailableObservationLists: 2, distinctReferences: 0, unavailablePairs: 1 });
    expect(f.coverage).toEqual({ state: "partial", completeObservationListFraction: 0 });
    expect(f.observedRepeatedReferenceSharePercent).toBeNull();
    expect(f.pairs).toEqual([
      { leftAlias: "a", rightAlias: "b", state: "unavailable", observedFindingOverlapCount: null, observedFindingGroupOverlapCount: null, observedReferenceOverlapCount: null },
    ]);
  });

  it("preserves complete-empty, partial-empty and unavailable rows together in unscored evidence", () => {
    const f = unscored({ ...base(), investigations: [row("c", [], [], "unavailable"), row("b", [], [], "partial"), row("a")] });
    expect(f.investigations).toEqual([row("a"), row("b", [], [], "partial"), row("c", [], [], "unavailable")]);
    expect(f.counts).toMatchObject({ selectedInvestigations: 3, completeObservationLists: 1, partialObservationLists: 1, unavailableObservationLists: 1, pairs: 3, completePairs: 0, partialPairs: 1, unavailablePairs: 2 });
    expect(f.pairs.map(p => [p.state, p.observedReferenceOverlapCount])).toEqual([["partial", 0], ["unavailable", null], ["unavailable", null]]);
    expect(f.coverage.completeObservationListFraction).toBe(1 / 3);
  });

  it("rejects duplicate investigations, duplicate typed list entries and nonempty unavailable observations", () => {
    for (const investigations of [
      [row("a"), row("a")], [row("a", ["f", "f"])], [row("a", [], ["g", "g"])],
      [row("a", ["f"], [], "unavailable")], [row("a", [], ["g"], "unavailable")],
    ]) expect(RelatedReferenceOverlapInput.safeParse({ ...base(), investigations }).success).toBe(false);
  });

  it("enforces investigation, global typed-reference, group-reference and occurrence bounds", () => {
    const max = bounded();
    const sixtyFive = {
      ...max, investigations: max.investigations.map((r, i) => i === 3
        ? { ...r, findingAliases: [max.investigations[0]!.findingAliases[0]!] } : r),
    };
    expect(sixtyFive.investigations.reduce((n, r) => n + r.findingAliases.length + r.findingGroupAliases.length, 0)).toBe(65);
    for (const invalid of [
      { ...base(), investigations: [] },
      { ...base(), investigations: Array.from({ length: 7 }, (_, i) => row("i" + i)) },
      { ...base(), investigations: [row("a", Array.from({ length: 24 }, (_, i) => "f" + i)), row("b", [], ["g"])] },
      { ...base(), investigations: [row("a", [], ["g0", "g1", "g2", "g3", "g4", "g5"]), row("b", [], ["g6"])] },
      { ...base(), investigations: [row("a", Array.from({ length: 25 }, (_, i) => "f" + i))] },
      { ...base(), investigations: [row("a", [], Array.from({ length: 7 }, (_, i) => "g" + i))] },
      sixtyFive,
    ]) expect(RelatedReferenceOverlapInput.safeParse(invalid).success).toBe(false);
    expect(RelatedReferenceOverlapInput.safeParse({
      ...base(), investigations: [row("a", Array.from({ length: 24 }, (_, i) => "f" + i))],
    }).success).toBe(true);
  });

  it("rejects unsupported provider fields, invalid states, raw identities and malformed scalar values", () => {
    for (const invalid of [
      { ...base(), graphArn: "unsupported" },
      { ...base(), investigations: [{ ...row("a"), indicatorDetail: {} }] },
      { ...base(), investigations: [row("a", [], [], "unknown")] },
      { ...base(), basis: "inferred_finding_group_membership" }, { ...base(), selectionState: "unavailable" },
      { ...base(), capturedAt: 0 }, { ...base(), capturedAt: 1.5 }, { ...base(), capturedAt: 4_102_444_801 },
      { ...base(), capturedAt: Number.NaN }, { ...base(), capturedAt: Number.POSITIVE_INFINITY },
      { ...base(), scopeAlias: "raw scope name" }, { ...base(), scopeAlias: "x".repeat(49) },
      { ...base(), investigations: [row("x".repeat(49))] },
      { ...base(), investigations: [row("a", ["arn:aws:guardduty:example"])] },
      { ...base(), investigations: [row("a", [], ["https://example.invalid"])] },
      { ...base(), investigations: [row("a", ["x".repeat(49)])] },
      { ...base(), investigations: [row("a", [], ["x".repeat(49)])] },
    ]) expect(RelatedReferenceOverlapInput.safeParse(invalid).success).toBe(false);
  });

  it("validates the typed findings boundary without accepting fabricated unavailable-pair zeros", () => {
    const f = expectedFindings();
    expect(RelatedReferenceOverlapFindings.safeParse(f).success).toBe(true);
    for (const invalid of [
      { ...f, unexpected: true },
      { ...f, pairs: [{ ...f.pairs[2]!, observedFindingOverlapCount: 0 }] },
      { ...f, pairs: [{ ...f.pairs[0]!, observedReferenceOverlapCount: 1 }] },
      { ...f, pairs: [{ ...f.pairs[0]!, observedFindingOverlapCount: null }] },
    ]) expect(RelatedReferenceOverlapFindings.safeParse(invalid).success).toBe(false);
  });

  it("normalizes row and list permutations without mutating supplied evidence", () => {
    const s = bounded();
    const original = structuredClone(s);
    const expected = assess(s);
    const reversed = {
      ...s, investigations: [...s.investigations].reverse().map(r => ({
        ...r, findingAliases: [...r.findingAliases].reverse(), findingGroupAliases: [...r.findingGroupAliases].reverse(),
      })),
    };
    expect(assess(reversed)).toEqual(expected);
    expect(s).toEqual(original);
  });

  it("keeps all maximum-bound reference witnesses and pair counts under the canonical payload cap", () => {
    const s = bounded();
    const e = assess(s);
    expect(e.findings.counts).toMatchObject({
      selectedInvestigations: 6, distinctReferences: 24, distinctFindingGroupReferences: 6,
      observedReferenceOccurrences: 64, repeatedReferences: 24, pairs: 15,
    });
    expect(e.findings.investigations).toHaveLength(6);
    expect(e.findings.references).toHaveLength(24);
    expect(e.findings.references.reduce((n, r) => n + r.investigationAliases.length, 0)).toBe(64);
    const checked = prepareQualifiedEnvelope(TOOL, e, RelatedReferenceOverlapFindings);
    if (!checked.ok) throw Error(checked.reason);
    expect(checked.utf8Bytes).toBeLessThan(20_000);
    const empty = unscored({
      ...s, investigations: s.investigations.map(r => ({ ...r, state: "unavailable", findingAliases: [], findingGroupAliases: [] })),
    });
    const unscoredBytes = new TextEncoder().encode(JSON.stringify({
      protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: empty,
    })).byteLength;
    expect(empty.investigations).toHaveLength(6);
    expect(empty.pairs).toHaveLength(15);
    expect(unscoredBytes).toBeLessThan(20_000);
    console.log("HUGR_ACTION_ROTATION_REFERENCE " + JSON.stringify({
      tool: TOOL, qualifiedBytes: checked.utf8Bytes, unscoredBytes,
      providerCalls: 0, providerCallsBasis: "source-reviewed; not an instrumented network trace",
    }));
  });
});
