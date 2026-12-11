import { describe, expect, it } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { assessLogSignatureRecurrence, LogSignatureRecurrenceInput, LogSignatureRecurrenceFindings, TOOL } from "./snapshot.js";

const now = () => new Date("2026-01-01T00:00:00Z");
const row = (eventAlias: string, occurredAt: number | null, signatureAlias: string | null, streamAlias: string | null) =>
  ({ eventAlias, occurredAt, signatureAlias, streamAlias });
const context = {
  scopeAlias: "selected_logs", windowStart: 100, windowEnd: 200,
  selectionState: "complete" as const, basis: "supplied_normalized_log_signatures" as const,
};
const scoredInput = () => ({ ...context, rows: [
  row("event_a", 100, "failure", "stream_a"),
  row("event_b", 120, "failure", "stream_b"),
  row("event_c", 150, "singleton", "stream_a"),
] });
const scoredFindings = () => ({
  ...context,
  rows: scoredInput().rows.map(value => ({ ...value, timeMembership: "in_window" })),
  groups: [
    { signatureAlias: "failure", eventIndexes: [0, 1], inWindowCount: 2, outsideWindowCount: 0, unknownTimeCount: 0,
      firstInWindow: 100, lastInWindow: 120, spanSeconds: 20, knownStreamCount: 2, unknownStreamEvents: 0, recurrence: "repeated_observed" },
    { signatureAlias: "singleton", eventIndexes: [2], inWindowCount: 1, outsideWindowCount: 0, unknownTimeCount: 0,
      firstInWindow: 150, lastInWindow: 150, spanSeconds: 0, knownStreamCount: 1, unknownStreamEvents: 0, recurrence: "one_observed" },
  ],
  counts: { supplied: 3, knownInWindow: 3, knownOutsideWindow: 0, unknownTime: 0,
    inWindowKnownSignature: 3, inWindowUnknownSignature: 0, distinctInWindowSignatures: 2,
    recurrentSignatures: 1, recurrentEvents: 2, inWindowUnknownStream: 0 },
  recurrenceSharePercent: 66.67, recurrenceResolutionFraction: 1,
});
const unscoredInput = () => ({ ...context, rows: [
  row("event_a", null, "failure", null),
  row("event_b", 200, "failure", "stream_a"),
  row("event_c", 150, null, "stream_b"),
] });
const unscoredFindings = () => ({
  ...context,
  rows: [
    { ...row("event_c", 150, null, "stream_b"), timeMembership: "in_window" },
    { ...row("event_b", 200, "failure", "stream_a"), timeMembership: "outside_window" },
    { ...row("event_a", null, "failure", null), timeMembership: "unknown" },
  ],
  groups: [{ signatureAlias: "failure", eventIndexes: [1, 2], inWindowCount: 0, outsideWindowCount: 1, unknownTimeCount: 1,
    firstInWindow: null, lastInWindow: null, spanSeconds: null, knownStreamCount: 0, unknownStreamEvents: 0, recurrence: "none_observed" }],
  counts: { supplied: 3, knownInWindow: 1, knownOutsideWindow: 1, unknownTime: 1,
    inWindowKnownSignature: 0, inWindowUnknownSignature: 1, distinctInWindowSignatures: 0,
    recurrentSignatures: 0, recurrentEvents: 0, inWindowUnknownStream: 0 },
  recurrenceSharePercent: null, recurrenceResolutionFraction: 1 / 3,
});
const emptyCounts = { supplied: 0, knownInWindow: 0, knownOutsideWindow: 0, unknownTime: 0,
  inWindowKnownSignature: 0, inWindowUnknownSignature: 0, distinctInWindowSignatures: 0,
  recurrentSignatures: 0, recurrentEvents: 0, inWindowUnknownStream: 0 };
const scored = (input: unknown = scoredInput()) => {
  const result = assessLogSignatureRecurrence(input, now);
  if (result.kind !== "validated_candidate") throw Error("Expected scored signature recurrence");
  const checked = prepareQualifiedEnvelope(TOOL, result.envelope, LogSignatureRecurrenceFindings, 20_000);
  if (!checked.ok) throw Error(checked.reason);
  return result.envelope;
};

describe("offline log signature recurrence", () => {
  it("retains exact observations, groups and witnesses with a repeated-signature share", () => {
    const envelope = scored();
    expect(envelope.findings).toEqual(scoredFindings());
    expect(envelope.decision).toMatchObject({
      verdict: "observed_log_signature_recurrence", score: 66.67, confidence: 1,
      headline: "2 / 3 supplied in-window events with known signatures belong to repeated signatures.",
      counts: scoredFindings().counts,
    });
    expect(envelope.join.sources).toEqual([{ source: "supplied_normalized_log_signatures", status: "ok", records: 3 }]);
    expect(envelope.degraded).toEqual([]);
  });

  it("preserves mixed valid but unscorable evidence without a decision or invented timestamp", () => {
    const result = assessLogSignatureRecurrence(unscoredInput(), () => { throw Error("Must not request current time for unscored observations"); });
    expect(result).toEqual({ kind: "not_scored", reason: "insufficient_evidence", findings: unscoredFindings() });
    expect(LogSignatureRecurrenceFindings.parse(unscoredFindings())).toEqual(unscoredFindings());
  });

  it("uses inclusive window start and exclusive end for recurrence, chronology and streams", () => {
    const envelope = scored({ ...context, rows: [
      row("before", 99, "same", "outside_a"), row("start", 100, "same", "inside"),
      row("last", 199, "same", "inside"), row("end", 200, "same", "outside_b"),
      row("unknown", null, "same", "unknown_time"),
    ] });
    expect(envelope.findings.rows.map(value => [value.eventAlias, value.timeMembership])).toEqual([
      ["before", "outside_window"], ["start", "in_window"], ["last", "in_window"], ["end", "outside_window"], ["unknown", "unknown"],
    ]);
    expect(envelope.findings.groups).toEqual([{ signatureAlias: "same", eventIndexes: [0, 1, 2, 3, 4],
      inWindowCount: 2, outsideWindowCount: 2, unknownTimeCount: 1,
      firstInWindow: 100, lastInWindow: 199, spanSeconds: 99,
      knownStreamCount: 1, unknownStreamEvents: 0, recurrence: "repeated_observed" }]);
    expect(envelope.decision).toMatchObject({ score: 100, confidence: 4 / 5, verdict: "partial_log_signature_recurrence" });
  });

  it("counts distinct event aliases at tied timestamps without inventing elapsed recurrence", () => {
    const envelope = scored({ ...context, rows: [row("b", 100, "same", "stream"), row("a", 100, "same", "stream")] });
    expect(envelope.findings.rows.map(value => value.eventAlias)).toEqual(["a", "b"]);
    expect(envelope.findings.groups[0]).toMatchObject({ recurrence: "repeated_observed", firstInWindow: 100, lastInWindow: 100, spanSeconds: 0, knownStreamCount: 1 });
    expect(envelope.decision.score).toBe(100);
  });

  it("keeps exact case-sensitive signatures distinct and reports a measured zero for known singletons", () => {
    const envelope = scored({ ...context, rows: [row("a", 100, "error", "stream"), row("b", 101, "Error", "stream")] });
    expect(envelope.findings.groups.map(value => [value.signatureAlias, value.eventIndexes, value.recurrence])).toEqual([
      ["Error", [1], "one_observed"], ["error", [0], "one_observed"],
    ]);
    expect(envelope.decision).toMatchObject({ score: 0, confidence: 1 });
    expect(envelope.findings.counts).toMatchObject({ inWindowKnownSignature: 2, distinctInWindowSignatures: 2, recurrentSignatures: 0, recurrentEvents: 0 });
  });

  it("does not turn unknown timestamps or outside-window matches into a repeated signature", () => {
    const envelope = scored({ ...context, rows: [
      row("known", 100, "same", "stream"), row("unknown", null, "same", "stream"), row("outside", 200, "same", "stream"),
    ] });
    expect(envelope.findings.groups[0]).toEqual({ signatureAlias: "same", eventIndexes: [0, 1, 2], inWindowCount: 1,
      outsideWindowCount: 1, unknownTimeCount: 1, firstInWindow: 100, lastInWindow: 100, spanSeconds: 0,
      knownStreamCount: 1, unknownStreamEvents: 0, recurrence: "one_observed" });
    expect(envelope.decision).toMatchObject({ score: 0, confidence: 2 / 3 });
  });

  it("retains unknown signatures as separate rows without an invented common group or denominator", () => {
    const envelope = scored({ ...context, rows: [
      row("known", 100, "same", "stream"), row("unknown_a", 110, null, "stream"), row("unknown_b", 120, null, "stream"),
    ] });
    expect(envelope.findings.groups).toHaveLength(1);
    expect(envelope.findings.groups[0].eventIndexes).toEqual([0]);
    expect(envelope.findings.rows).toHaveLength(3);
    expect(envelope.findings.counts).toMatchObject({ inWindowKnownSignature: 1, inWindowUnknownSignature: 2 });
    expect(envelope.decision).toMatchObject({ score: 0, confidence: 1 / 3 });
  });

  it("keeps stream uncertainty independent from fully resolved signature recurrence", () => {
    const envelope = scored({ ...context, rows: [row("a", 100, "same", null), row("b", 101, "same", null)] });
    expect(envelope.findings.groups[0]).toMatchObject({ recurrence: "repeated_observed", knownStreamCount: 0, unknownStreamEvents: 2 });
    expect(envelope.findings.counts.inWindowUnknownStream).toBe(2);
    expect(envelope.decision).toMatchObject({ score: 100, confidence: 1, verdict: "partial_log_signature_recurrence" });
    expect(envelope.degraded[0]).toMatchObject({ code: "partial_data", confidence_penalty: 0 });
  });

  it("excludes known-outside unknown fields without reducing recurrence resolution", () => {
    const envelope = scored({ ...context, rows: [row("known", 100, "same", "stream"), row("outside", 200, null, null)] });
    expect(envelope.findings.counts).toMatchObject({ supplied: 2, knownOutsideWindow: 1, inWindowUnknownSignature: 0, inWindowUnknownStream: 0 });
    expect(envelope.decision).toMatchObject({ score: 0, confidence: 1, verdict: "observed_log_signature_recurrence" });
  });

  it("retains known empty input with null score and null resolution rather than a fabricated zero", () => {
    expect(assessLogSignatureRecurrence({ ...context, rows: [] }, now)).toEqual({ kind: "not_scored", reason: "insufficient_evidence", findings: {
      ...context, rows: [], groups: [], counts: emptyCounts, recurrenceSharePercent: null, recurrenceResolutionFraction: null,
    } });
  });

  it("retains all-outside observations as unscored even when membership is fully resolved", () => {
    const result = assessLogSignatureRecurrence({ ...context, rows: [row("before", 99, "same", "a"), row("after", 200, "same", "b")] }, now);
    expect(result.kind).toBe("not_scored");
    if (result.kind !== "not_scored") throw Error("Expected unscored");
    expect(result.findings).toMatchObject({ recurrenceSharePercent: null, recurrenceResolutionFraction: 1,
      counts: { supplied: 2, knownInWindow: 0, knownOutsideWindow: 2, recurrentEvents: 0 },
      groups: [{ recurrence: "none_observed", firstInWindow: null, lastInWindow: null, spanSeconds: null, knownStreamCount: 0 }],
    });
  });

  it("retains every wholly unknown-time member without borrowing timestamps from the clock", () => {
    const result = assessLogSignatureRecurrence({ ...context, rows: [row("a", null, "same", "a"), row("b", null, "same", "b")] }, now);
    expect(result.kind).toBe("not_scored");
    if (result.kind !== "not_scored") throw Error("Expected unscored");
    expect(result.findings.rows.every(value => value.occurredAt === null && value.timeMembership === "unknown")).toBe(true);
    expect(result.findings.groups[0]).toMatchObject({ eventIndexes: [0, 1], unknownTimeCount: 2, recurrence: "none_observed", firstInWindow: null, lastInWindow: null, spanSeconds: null });
    expect(result.findings).toMatchObject({ recurrenceSharePercent: null, recurrenceResolutionFraction: 0 });
  });

  it("marks a caller-declared partial selection without changing the supplied population", () => {
    const complete = scored();
    const partial = scored({ ...scoredInput(), selectionState: "partial" });
    expect(partial.findings).toEqual({ ...complete.findings, selectionState: "partial" });
    expect(partial.decision).toEqual({ ...complete.decision, verdict: "partial_log_signature_recurrence" });
    expect(partial.join.sources[0].status).toBe("degraded");
  });

  it("is permutation-invariant, leaves input unchanged and uses the clock only for envelope generation", () => {
    const input = { ...context, rows: [row("z", null, "unknown", null), ...scoredInput().rows, row("a", 100, "failure", "stream_a")] };
    const original = structuredClone(input);
    const expected = scored(input);
    for (const rows of [[...input.rows].reverse(), [...input.rows.slice(2), ...input.rows.slice(0, 2)]])
      expect(scored({ ...input, rows })).toEqual(expected);
    expect(input).toEqual(original);
    const later = assessLogSignatureRecurrence(input, () => new Date("2030-01-01T00:00:00Z"));
    expect(later.kind).toBe("validated_candidate");
    if (later.kind !== "validated_candidate") throw Error("Expected scored");
    expect(later.envelope).toEqual({ ...expected, generated_at: "2030-01-01T00:00:00.000Z" });
  });

  it("rejects malformed bounds, aliases, duplicates, omitted unknowns and oversized selections", () => {
    const value = scoredInput().rows[0];
    const invalid = [
      { ...scoredInput(), windowStart: 200 }, { ...scoredInput(), windowEnd: 99 },
      ...[0, -1, 100.1, NaN, Infinity, 4_102_444_801].map(windowStart => ({ ...scoredInput(), windowStart })),
      { ...scoredInput(), scopeAlias: "" }, { ...scoredInput(), scopeAlias: "s".repeat(49) },
      { ...scoredInput(), scopeAlias: "logs/private" }, { ...scoredInput(), scopeAlias: "é" },
      { ...scoredInput(), selectionState: "unavailable" }, { ...scoredInput(), basis: "live_logs" },
      { ...scoredInput(), rows: [value, { ...value, occurredAt: 110 }] },
      { ...scoredInput(), rows: Array.from({ length: 25 }, (_, index) => ({ ...value, eventAlias: "e" + index })) },
      ...["eventAlias", "signatureAlias", "streamAlias"].flatMap(key => ["", "x".repeat(49), "raw message", "request/path"].map(alias => ({ ...scoredInput(), rows: [{ ...value, [key]: alias }] }))),
      ...["occurredAt", "signatureAlias", "streamAlias"].map(key => ({ ...scoredInput(), rows: [{ ...value, [key]: undefined }] })),
      ...[0, -1, 1.5, NaN, Infinity, 4_102_444_801].map(occurredAt => ({ ...scoredInput(), rows: [{ ...value, occurredAt }] })),
    ];
    for (const input of invalid) {
      expect(LogSignatureRecurrenceInput.safeParse(input).success).toBe(false);
      expect(() => assessLogSignatureRecurrence(input, now)).toThrow();
    }
  });

  it("rejects raw-message, provider, query and operational identifier fields without silently dropping them", () => {
    for (const input of [
      ...["log_group_name", "error_pattern", "hours", "limit", "credentials", "region"].map(key => ({ ...scoredInput(), [key]: "unsupported" })),
      ...["message", "rawSignature", "requestId", "traceId", "eventId", "logStreamName"].map(key => ({ ...scoredInput(), rows: [{ ...scoredInput().rows[0], [key]: "unsupported" }] })),
    ]) expect(LogSignatureRecurrenceInput.safeParse(input).success).toBe(false);
  });

  it("rejects contradictory findings, lost witnesses, altered counters and chronology", () => {
    const f = scoredFindings();
    const contradictions = [
      { ...f, rawMessages: [] }, { ...f, windowStart: 200 },
      { ...f, recurrenceSharePercent: 0 }, { ...f, recurrenceResolutionFraction: 0 },
      { ...f, counts: { ...f.counts, recurrentEvents: 1 } },
      { ...f, rows: [{ ...f.rows[0], timeMembership: "unknown" }, ...f.rows.slice(1)] },
      { ...f, rows: [f.rows[1], f.rows[0], f.rows[2]] },
      { ...f, groups: [{ ...f.groups[0], eventIndexes: [0] }, f.groups[1]] },
      { ...f, groups: [{ ...f.groups[0], eventIndexes: [0, 0] }, f.groups[1]] },
      { ...f, groups: [{ ...f.groups[0], eventIndexes: [0, 23] }, f.groups[1]] },
      { ...f, groups: [{ ...f.groups[0], spanSeconds: 0 }, f.groups[1]] },
      { ...f, groups: [{ ...f.groups[0], lastInWindow: 150 }, f.groups[1]] },
      { ...f, groups: [{ ...f.groups[0], knownStreamCount: 1 }, f.groups[1]] },
      { ...f, groups: [{ ...f.groups[0], recurrence: "one_observed" }, f.groups[1]] },
      { ...f, groups: [f.groups[0], f.groups[0]] }, { ...f, groups: [f.groups[1], f.groups[0]] },
    ];
    for (const findings of contradictions)
      expect(LogSignatureRecurrenceFindings.safeParse(findings).success).toBe(false);
    // Object-key order is irrelevant; evidence order and index witnesses are not.
    const reorder = (value: unknown): unknown => Array.isArray(value) ? value.map(reorder)
      : value !== null && typeof value === "object" ? Object.fromEntries(Object.entries(value).reverse().map(([key, item]) => [key, reorder(item)])) : value;
    expect(LogSignatureRecurrenceFindings.parse(reorder(f))).toEqual(f);
  });

  it("does not claim impact, onset, causality, persistent memory or executable changes", () => {
    const envelope = scored();
    expect(envelope.impact.affected_resources).toEqual([]);
    expect(envelope.impact.estimated_cost_usd).toBeNull();
    expect(envelope.impact.cost_model).toBeNull();
    expect(envelope.impact.blast_radius).toEqual({ operational_impact_known: false });
    expect(envelope.onset.detected).toBe(false);
    expect(envelope.join.edges).toEqual([]);
    expect(envelope.memory.persisted).toBe(false);
    expect(envelope.next_actions).toEqual([]);
  });

  it("retains maximum 24-row and 48-character evidence within the unchanged publication limit", () => {
    const alias = (prefix: string, index: number) => prefix + String(index).padStart(2, "0") + "x".repeat(45);
    const maximumRows = Array.from({ length: 24 }, (_, index) => row(alias("e", index), 4_102_444_700 + index, alias("g", index), alias("s", index)));
    const maximum = { ...context, scopeAlias: "s".repeat(48), windowStart: 1, windowEnd: 4_102_444_800,
      selectionState: "partial", rows: maximumRows };
    const variants = [
      { variant: "maximum_distinct", input: maximum },
      { variant: "maximum_recurrent", input: { ...maximum, rows: maximumRows.map((value, index) => ({ ...value, signatureAlias: alias("g", Math.floor(index / 2)) })) } },
      { variant: "maximum_mixed", input: { ...maximum, rows: maximumRows.map((value, index) => index % 4 === 0 ? { ...value, occurredAt: null }
        : index % 4 === 1 ? { ...value, occurredAt: 4_102_444_800 } : index % 4 === 2 ? { ...value, signatureAlias: null, streamAlias: null } : value) } },
    ];
    for (const fixture of variants) {
      const envelope = scored(fixture.input);
      const checked = prepareQualifiedEnvelope(TOOL, envelope, LogSignatureRecurrenceFindings, 20_000);
      if (!checked.ok) throw Error(checked.reason);
      expect(envelope.findings.rows).toHaveLength(24);
      expect(envelope.findings.rows.map(({ timeMembership: _, ...value }) => value).sort((a, b) => a.eventAlias.localeCompare(b.eventAlias)))
        .toEqual([...fixture.input.rows].sort((a, b) => a.eventAlias.localeCompare(b.eventAlias)));
      expect(envelope).toEqual(scored({ ...fixture.input, rows: [...fixture.input.rows].reverse() }));
      expect(checked.utf8Bytes).toBeLessThan(20_000);
      console.info("HUGR_LOG_SIGNATURE_RECURRENCE " + JSON.stringify({
        tool: TOOL, variant: fixture.variant, rows: 24, envelopeBytes: checked.utf8Bytes,
      }));
    }
    const unscored = assessLogSignatureRecurrence({ ...maximum, rows: maximumRows.map(value => ({ ...value, occurredAt: null })) }, now);
    if (unscored.kind !== "not_scored") throw Error("Expected maximum unscored");
    expect(unscored.findings.rows).toHaveLength(24);
    expect(unscored.findings.groups).toHaveLength(24);
    expect(unscored.findings.groups.every(value => value.recurrence === "none_observed" && value.firstInWindow === null && value.unknownTimeCount === 1)).toBe(true);
    const record = { protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: unscored.findings };
    const bytes = Buffer.byteLength(JSON.stringify(record), "utf8");
    expect(bytes).toBeLessThan(20_000);
    expect(LogSignatureRecurrenceFindings.parse(JSON.parse(JSON.stringify(unscored.findings)))).toEqual(unscored.findings);
    console.info("HUGR_LOG_SIGNATURE_RECURRENCE " + JSON.stringify({ tool: TOOL, variant: "maximum_unscored", rows: 24, recordBytes: bytes }));
  });
});
