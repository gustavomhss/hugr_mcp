import { describe, it, expect } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import {
  assessChangeWindowAssociation, ChangeWindowAssociationInput, ChangeWindowAssociationFindings, TOOL,
} from "./snapshot.js";

const now = () => new Date("2026-01-01T00:00:00Z");
const change = (alias: string, offsetSeconds: number | null) => ({ alias, offsetSeconds });
const base = () => ({
  scopeAlias: "sample", capturedAt: 1_767_225_600, selectionState: "complete",
  basis: "supplied_common_origin_change_offsets", windowSeconds: 7200,
  eventOffsetSeconds: 3600, beforeSeconds: 600, afterSeconds: 300,
  changes: [
    change("late", 3901), change("near_b", 3540), change("missing", null),
    change("left_edge", 3000), change("same_time", 3600), change("early", 2999),
    change("right_edge", 3900), change("near_a", 3540),
  ],
});
const assess = (raw: unknown = base()) => {
  const result = assessChangeWindowAssociation(raw, now);
  if (result.kind !== "validated_candidate") throw Error("expected scored report");
  const checked = prepareQualifiedEnvelope(TOOL, result.envelope, ChangeWindowAssociationFindings);
  if (!checked.ok) throw Error(checked.reason);
  return result.envelope;
};
const unscored = (raw: unknown) => {
  const result = assessChangeWindowAssociation(raw, () => { throw Error("unscored evidence must not invoke the clock"); });
  if (result.kind !== "not_scored") throw Error("expected unscored findings");
  expect(result.reason).toBe("insufficient_evidence");
  expect(ChangeWindowAssociationFindings.parse(result.findings)).toEqual(result.findings);
  return result.findings;
};
const expectedCounts = {
  selected: 8, knownChangeTimes: 7, comparable: 7,
  beforeWindow: 1, withinBeforeEvent: 3, atEvent: 1, withinAfterEvent: 1, afterWindow: 1,
  unknownEventTime: 0, unknownChangeTime: 1, unknownBothTimes: 0,
  withinWindow: 5, outsideWindow: 2,
};
const expectedFindings = {
  scopeAlias: "sample", capturedAt: 1_767_225_600, selectionState: "complete",
  basis: "supplied_common_origin_change_offsets", windowSeconds: 7200,
  eventOffsetSeconds: 3600, beforeSeconds: 600, afterSeconds: 300,
  reviewWindow: { startOffsetSeconds: 3000, endOffsetSeconds: 3900 },
  changes: [
    { alias: "early", offsetSeconds: 2999, signedDeltaSeconds: -601, check: "before_window" },
    { alias: "left_edge", offsetSeconds: 3000, signedDeltaSeconds: -600, check: "within_before_event" },
    { alias: "near_a", offsetSeconds: 3540, signedDeltaSeconds: -60, check: "within_before_event" },
    { alias: "near_b", offsetSeconds: 3540, signedDeltaSeconds: -60, check: "within_before_event" },
    { alias: "same_time", offsetSeconds: 3600, signedDeltaSeconds: 0, check: "at_event" },
    { alias: "right_edge", offsetSeconds: 3900, signedDeltaSeconds: 300, check: "within_after_event" },
    { alias: "late", offsetSeconds: 3901, signedDeltaSeconds: 301, check: "after_window" },
    { alias: "missing", offsetSeconds: null, signedDeltaSeconds: null, check: "unknown_change_time" },
  ],
  counts: expectedCounts,
  nearestBeforeInWindowAliases: ["near_a", "near_b"], atEventAliases: ["same_time"],
  nearestAfterInWindowAliases: ["right_edge"],
  coverage: { state: "partial", comparableChangeFraction: 7 / 8 },
  inWindowSharePercent: 71.43,
};

describe(TOOL, () => {
  it("retains exact chronological evidence, window membership and the explicit denominator", () => {
    const e = assess();
    expect(e.findings).toEqual(expectedFindings);
    expect(e.decision).toMatchObject({
      verdict: "partial_change_window_association", score: 71.43, confidence: 7 / 8,
      headline: "5 / 7 comparable supplied changes fall inside the inclusive event review window.",
      counts: expectedCounts,
    });
    expect(e.decision.score_semantics).toContain("Descriptive temporal membership");
    expect(e.decision.score_semantics).toContain("no cause, relevance, incident impact, health or completeness is established");
    expect(e.join.sources).toEqual([{ source: "supplied_common_origin_change_offsets", status: "degraded", records: 8 }]);
    expect(e.degraded).toHaveLength(1);
    expect(e.degraded[0]?.confidence_penalty).toBe(1 / 8);
    expect(e.impact.affected_resources).toEqual([]);
    expect(e.impact.estimated_cost_usd).toBeNull();
    expect(e.onset.detected).toBe(false);
    expect(e.join.correlations).toEqual([]);
    expect(e.next_actions).toEqual([]);
  });

  it.each([
    { offset: 2999, delta: -601, check: "before_window", inside: 0 },
    { offset: 3000, delta: -600, check: "within_before_event", inside: 1 },
    { offset: 3599, delta: -1, check: "within_before_event", inside: 1 },
    { offset: 3600, delta: 0, check: "at_event", inside: 1 },
    { offset: 3601, delta: 1, check: "within_after_event", inside: 1 },
    { offset: 3900, delta: 300, check: "within_after_event", inside: 1 },
    { offset: 3901, delta: 301, check: "after_window", inside: 0 },
  ])("uses inclusive bounds and signed order at offset=$offset", ({ offset, delta, check, inside }) => {
    const e = assess({ ...base(), changes: [change("a", offset)] });
    expect(e.findings.changes).toEqual([{ alias: "a", offsetSeconds: offset, signedDeltaSeconds: delta, check }]);
    expect(e.findings.counts).toMatchObject({ comparable: 1, withinWindow: inside, outsideWindow: 1 - inside });
    expect(e.decision).toMatchObject({ score: inside * 100, confidence: 1, verdict: "observed_change_window_association" });
  });

  it("retains every nearest-time and at-event tie using locale-independent alias order", () => {
    const e = assess({ ...base(), changes: [
      change("after_z", 3601), change("Z", 3599), change("at_z", 3600), change("far_before", 3000),
      change("a", 3599), change("after_a", 3601), change("A", 3599), change("at_a", 3600),
      change("far_after", 3900),
    ] });
    expect(e.findings.nearestBeforeInWindowAliases).toEqual(["A", "Z", "a"]);
    expect(e.findings.nearestAfterInWindowAliases).toEqual(["after_a", "after_z"]);
    expect(e.findings.atEventAliases).toEqual(["at_a", "at_z"]);
    expect(e.findings.changes.map(r => r.alias)).toEqual([
      "far_before", "A", "Z", "a", "at_a", "at_z", "after_a", "after_z", "far_after",
    ]);
  });

  it("restricts nearest sets to the review window and returns a real scored zero", () => {
    const e = assess({ ...base(), changes: [change("a", 2999), change("b", 3901)] });
    expect(e.findings.counts).toMatchObject({ selected: 2, comparable: 2, withinWindow: 0, outsideWindow: 2 });
    expect(e.findings.nearestBeforeInWindowAliases).toEqual([]);
    expect(e.findings.nearestAfterInWindowAliases).toEqual([]);
    expect(e.findings.atEventAliases).toEqual([]);
    expect(e.decision).toMatchObject({ score: 0, confidence: 1, verdict: "observed_change_window_association" });
  });

  it("uses exact equality for a zero-radius window without treating zero offsets as missing", () => {
    const e = assess({ ...base(), windowSeconds: 1, eventOffsetSeconds: 0, beforeSeconds: 0, afterSeconds: 0,
      changes: [change("b", 1), change("a", 0), change("c", null)],
    });
    expect(e.findings.reviewWindow).toEqual({ startOffsetSeconds: 0, endOffsetSeconds: 0 });
    expect(e.findings.changes).toEqual([
      { alias: "a", offsetSeconds: 0, signedDeltaSeconds: 0, check: "at_event" },
      { alias: "b", offsetSeconds: 1, signedDeltaSeconds: 1, check: "after_window" },
      { alias: "c", offsetSeconds: null, signedDeltaSeconds: null, check: "unknown_change_time" },
    ]);
    expect(e.decision).toMatchObject({ score: 50, confidence: 2 / 3 });
    expect(e.findings.atEventAliases).toEqual(["a"]);
    expect(e.findings.nearestBeforeInWindowAliases).toEqual([]);
    expect(e.findings.nearestAfterInWindowAliases).toEqual([]);
  });

  it("accepts both extremes of the signed offset range and the full review window", () => {
    for (const item of [
      { event: 0, before: 0, after: 2_678_400, offset: 2_678_400, delta: 2_678_400, check: "within_after_event" },
      { event: 2_678_400, before: 2_678_400, after: 0, offset: 0, delta: -2_678_400, check: "within_before_event" },
    ]) {
      const e = assess({ ...base(), windowSeconds: 2_678_400, eventOffsetSeconds: item.event,
        beforeSeconds: item.before, afterSeconds: item.after, changes: [change("a", item.offset)],
      });
      expect(e.findings.reviewWindow).toEqual({ startOffsetSeconds: 0, endOffsetSeconds: 2_678_400 });
      expect(e.findings.changes[0]).toEqual({ alias: "a", offsetSeconds: item.offset, signedDeltaSeconds: item.delta, check: item.check });
      expect(e.decision.score).toBe(100);
    }
  });

  it("retains selection incompleteness even when every supplied time is comparable", () => {
    const complete = { ...base(), changes: base().changes.filter(r => r.offsetSeconds !== null) };
    const e = assess({ ...complete, selectionState: "partial" });
    expect(e.decision).toMatchObject({ verdict: "partial_change_window_association", score: 71.43, confidence: 1 });
    expect(e.findings.coverage).toEqual({ state: "partial", comparableChangeFraction: 1 });
    expect(e.join.sources[0]?.status).toBe("degraded");
    expect(e.degraded).toHaveLength(1);
    expect(e.degraded[0]?.confidence_penalty).toBe(0);
    expect(assess(complete).decision.verdict).toBe("observed_change_window_association");
    expect(assess(complete).degraded).toEqual([]);
  });

  it("retains independently known change chronology and distinct unknown reasons without an event time", () => {
    const input = { ...base(), eventOffsetSeconds: null,
      changes: [change("late", 3901), change("missing", null), change("early", 2999)],
    };
    const findings = unscored(input);
    expect(findings).toEqual({
      scopeAlias: "sample", capturedAt: 1_767_225_600, selectionState: "complete",
      basis: "supplied_common_origin_change_offsets", windowSeconds: 7200,
      eventOffsetSeconds: null, beforeSeconds: 600, afterSeconds: 300, reviewWindow: null,
      changes: [
        { alias: "early", offsetSeconds: 2999, signedDeltaSeconds: null, check: "unknown_event_time" },
        { alias: "late", offsetSeconds: 3901, signedDeltaSeconds: null, check: "unknown_event_time" },
        { alias: "missing", offsetSeconds: null, signedDeltaSeconds: null, check: "unknown_both_times" },
      ],
      counts: { selected: 3, knownChangeTimes: 2, comparable: 0,
        beforeWindow: 0, withinBeforeEvent: 0, atEvent: 0, withinAfterEvent: 0, afterWindow: 0,
        unknownEventTime: 2, unknownChangeTime: 0, unknownBothTimes: 1, withinWindow: 0, outsideWindow: 0 },
      nearestBeforeInWindowAliases: [], atEventAliases: [], nearestAfterInWindowAliases: [],
      coverage: { state: "partial", comparableChangeFraction: 0 }, inWindowSharePercent: null,
    });
    expect(unscored({ ...input, changes: [...input.changes].reverse() })).toEqual(findings);
  });

  it("keeps a known review window when all selected change times are unavailable", () => {
    const findings = unscored({ ...base(), changes: [change("b", null), change("a", null)] });
    expect(findings.reviewWindow).toEqual({ startOffsetSeconds: 3000, endOffsetSeconds: 3900 });
    expect(findings.changes).toEqual([
      { alias: "a", offsetSeconds: null, signedDeltaSeconds: null, check: "unknown_change_time" },
      { alias: "b", offsetSeconds: null, signedDeltaSeconds: null, check: "unknown_change_time" },
    ]);
    expect(findings.counts).toMatchObject({ selected: 2, knownChangeTimes: 0, comparable: 0, unknownChangeTime: 2, unknownBothTimes: 0 });
    expect(findings.coverage).toEqual({ state: "partial", comparableChangeFraction: 0 });
    expect(findings.inWindowSharePercent).toBeNull();
  });

  it("distinguishes complete empty, partial empty and unavailable reference evidence without inventing a percentage", () => {
    for (const selectionState of ["complete", "partial"] as const) {
      const findings = unscored({ ...base(), selectionState, changes: [] });
      expect(findings.selectionState).toBe(selectionState);
      expect(findings.reviewWindow).toEqual({ startOffsetSeconds: 3000, endOffsetSeconds: 3900 });
      expect(findings.changes).toEqual([]);
      expect(findings.counts).toEqual({ selected: 0, knownChangeTimes: 0, comparable: 0,
        beforeWindow: 0, withinBeforeEvent: 0, atEvent: 0, withinAfterEvent: 0, afterWindow: 0,
        unknownEventTime: 0, unknownChangeTime: 0, unknownBothTimes: 0, withinWindow: 0, outsideWindow: 0 });
      expect(findings.coverage).toEqual({ state: selectionState, comparableChangeFraction: null });
      expect(findings.inWindowSharePercent).toBeNull();
    }
    const missingReference = unscored({ ...base(), eventOffsetSeconds: null, changes: [] });
    expect(missingReference.reviewWindow).toBeNull();
    expect(missingReference.coverage).toEqual({ state: "partial", comparableChangeFraction: null });
  });

  it("rejects coordinates and radii that cannot fit the selected window", () => {
    const invalid = [
      { ...base(), windowSeconds: 0 },
      { ...base(), eventOffsetSeconds: 7201 },
      { ...base(), eventOffsetSeconds: 599 },
      { ...base(), eventOffsetSeconds: 6901 },
      { ...base(), beforeSeconds: 7201, eventOffsetSeconds: null },
      { ...base(), beforeSeconds: 4000, afterSeconds: 3201, eventOffsetSeconds: null },
      { ...base(), changes: [change("a", 7201)] },
      { ...base(), eventOffsetSeconds: null, changes: [change("a", 7201)] },
    ];
    for (const raw of invalid) expect(ChangeWindowAssociationInput.safeParse(raw).success).toBe(false);
    expect(ChangeWindowAssociationInput.safeParse({ ...base(), eventOffsetSeconds: null,
      beforeSeconds: 4000, afterSeconds: 3200 }).success).toBe(true);
  });

  it("enforces integer ranges without coercion, including capture metadata", () => {
    for (const value of [-1, 0.5, 2_678_401, "3600", Number.NaN, Number.POSITIVE_INFINITY]) {
      for (const field of ["windowSeconds", "eventOffsetSeconds", "beforeSeconds", "afterSeconds"]) {
        expect(ChangeWindowAssociationInput.safeParse({ ...base(), [field]: value }).success).toBe(false);
      }
      expect(ChangeWindowAssociationInput.safeParse({ ...base(), changes: [{ alias: "a", offsetSeconds: value }] }).success).toBe(false);
    }
    for (const value of [0, -1, 1.5, 4_102_444_801, null, "1767225600", Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(ChangeWindowAssociationInput.safeParse({ ...base(), capturedAt: value }).success).toBe(false);
    }
    for (const field of ["windowSeconds", "beforeSeconds", "afterSeconds"]) {
      expect(ChangeWindowAssociationInput.safeParse({ ...base(), [field]: null }).success).toBe(false);
    }
    expect(ChangeWindowAssociationInput.safeParse({ ...base(), capturedAt: 1 }).success).toBe(true);
    expect(ChangeWindowAssociationInput.safeParse({ ...base(), capturedAt: 4_102_444_800 }).success).toBe(true);
  });

  it("requires explicit nullable times, unique bounded aliases and strict input objects", () => {
    for (const raw of [
      { ...base(), eventOffsetSeconds: undefined },
      { ...base(), changes: [{ alias: "a" }] },
      { ...base(), changes: [{ alias: "a", offsetSeconds: undefined }] },
      { ...base(), changes: [change("a", null), change("a", 3600)] },
      { ...base(), changes: Array.from({ length: 25 }, (_, i) => change("a" + i, 3600)) },
      { ...base(), selectionState: "unavailable" },
      { ...base(), basis: "independent_clock_sources" },
      { ...base(), incidentId: "unsupported" },
      { ...base(), serviceName: "unsupported" },
      { ...base(), changes: [{ ...change("a", 3600), summary: "unsupported" }] },
      { ...base(), changes: [{ ...change("a", 3600), commit: "unsupported" }] },
    ]) expect(ChangeWindowAssociationInput.safeParse(raw).success).toBe(false);
    for (const alias of ["", "x".repeat(49), "a/b", "a b", "a.example"]) {
      expect(ChangeWindowAssociationInput.safeParse({ ...base(), scopeAlias: alias }).success).toBe(false);
      expect(ChangeWindowAssociationInput.safeParse({ ...base(), changes: [change(alias, 3600)] }).success).toBe(false);
    }
  });

  it("is invariant to row order, leaves inputs unchanged and uses now only for publication metadata", () => {
    const raw = base(), original = structuredClone(raw);
    const e = assess(raw);
    expect(raw).toEqual(original);
    expect(assess({ ...raw, changes: [...raw.changes].reverse() })).toEqual(e);
    expect(assess({ ...raw, changes: [...raw.changes.slice(3), ...raw.changes.slice(0, 3)] })).toEqual(e);
    const later = assessChangeWindowAssociation(raw, () => new Date("2027-01-01T00:00:00Z"));
    if (later.kind !== "validated_candidate") throw Error("expected scored report");
    expect(later.envelope.findings).toEqual(e.findings);
    expect(later.envelope.decision).toEqual(e.decision);
    expect(later.envelope.generated_at).toBe("2027-01-01T00:00:00.000Z");
  });

  it("keeps twenty-four maximum aliases and all nearest ties below the publication byte bound", () => {
    const changes = Array.from({ length: 24 }, (_, i) => change(
      "a" + String(i).padStart(2, "0") + "x".repeat(45),
      i < 8 ? 0 : i < 16 ? 1_339_200 : 2_678_400,
    ));
    const input = { ...base(), scopeAlias: "s".repeat(48), capturedAt: 4_102_444_800,
      windowSeconds: 2_678_400, eventOffsetSeconds: 1_339_200,
      beforeSeconds: 1_339_200, afterSeconds: 1_339_200, changes: [...changes].reverse(),
    };
    const e = assess(input);
    expect(e.findings.changes).toHaveLength(24);
    expect(e.findings.changes.every(r => r.alias.length === 48)).toBe(true);
    expect(e.findings.nearestBeforeInWindowAliases).toEqual(changes.slice(0, 8).map(r => r.alias));
    expect(e.findings.atEventAliases).toEqual(changes.slice(8, 16).map(r => r.alias));
    expect(e.findings.nearestAfterInWindowAliases).toEqual(changes.slice(16).map(r => r.alias));
    expect(e.findings.counts).toMatchObject({ selected: 24, comparable: 24, withinWindow: 24, outsideWindow: 0 });
    expect(e.decision).toMatchObject({ score: 100, confidence: 1 });
    const checked = prepareQualifiedEnvelope(TOOL, e, ChangeWindowAssociationFindings);
    if (!checked.ok) throw Error(checked.reason);
    expect(checked.utf8Bytes).toBeLessThan(20_000);
    const findings = unscored({ ...input, eventOffsetSeconds: null });
    expect(findings.changes).toHaveLength(24);
    expect(findings.counts).toMatchObject({ knownChangeTimes: 24, comparable: 0, unknownEventTime: 24 });
    const unscoredPayloadBytes = Buffer.byteLength(JSON.stringify({
      protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings,
    }));
    expect(unscoredPayloadBytes).toBeLessThan(20_000);
    // Source inspection establishes the absence of provider imports and calls;
    // this is not a network tracing measurement.
    console.info("HUGR_EVENT_CHANGE_ENVIRONMENT " + JSON.stringify({
      tool: TOOL, rows: 24, inputBytes: Buffer.byteLength(JSON.stringify(input)),
      envelopeBytes: checked.utf8Bytes, unscoredPayloadBytes,
      providerCalls: 0, providerCallsEvidence: "source_review_no_provider_imports_or_calls",
    }));
  });
});
