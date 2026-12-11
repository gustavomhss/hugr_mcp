import { describe, expect, it } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { assessLogEventSelection, LogEventSelectionInput, LogEventSelectionFindings, TOOL } from "./snapshot.js";

const now = () => new Date("2026-01-01T00:00:00Z");
type Severity = "debug" | "info" | "warning" | "error" | "critical";
const row = (eventAlias: string, occurredAt: number | null, streamAlias: string | null, categoryAlias: string | null, severity: Severity | null) =>
  ({ eventAlias, occurredAt, streamAlias, categoryAlias, severity });
const base = () => ({
  scopeAlias: "selected_logs", windowStart: 100, windowEnd: 200,
  selectionState: "complete" as const, basis: "supplied_normalized_log_events" as const,
  categoryFilter: "request", minimumSeverity: "warning" as const,
  rows: [
    row("event_h", null, "stream_h", "other", null),
    row("event_f", 200, "stream_f", "request", "critical"),
    row("event_b", 120, null, "request", "critical"),
    row("event_d", 140, "stream_d", null, "info"),
    row("event_g", null, null, "request", "error"),
    row("event_a", 100, "stream_a", "request", "warning"),
    row("event_e", 150, null, "request", null),
    row("event_c", 130, "stream_c", "other", "error"),
  ],
});
const mixedCounts = {
  supplied: 8, knownInWindow: 5, knownOutsideWindow: 1, unknownTime: 2,
  matched: 2, excluded: 4, indeterminate: 2, resolvedInWindow: 4, inWindowExcluded: 2,
  matchedKnownStream: 1, matchedUnknownStream: 1, matchedDistinctKnownStreams: 1,
};
const emptyCounts = {
  supplied: 0, knownInWindow: 0, knownOutsideWindow: 0, unknownTime: 0,
  matched: 0, excluded: 0, indeterminate: 0, resolvedInWindow: 0, inWindowExcluded: 0,
  matchedKnownStream: 0, matchedUnknownStream: 0, matchedDistinctKnownStreams: 0,
};
const expectedMixedFindings = () => ({
  scopeAlias: "selected_logs", windowStart: 100, windowEnd: 200,
  selectionState: "complete", basis: "supplied_normalized_log_events",
  categoryFilter: "request", minimumSeverity: "warning",
  rows: [
    { ...row("event_a", 100, "stream_a", "request", "warning"), timeCheck: "match", categoryCheck: "match", severityCheck: "match", selection: "matched" },
    { ...row("event_b", 120, null, "request", "critical"), timeCheck: "match", categoryCheck: "match", severityCheck: "match", selection: "matched" },
    { ...row("event_c", 130, "stream_c", "other", "error"), timeCheck: "match", categoryCheck: "mismatch", severityCheck: "match", selection: "excluded" },
    { ...row("event_d", 140, "stream_d", null, "info"), timeCheck: "match", categoryCheck: "unknown", severityCheck: "mismatch", selection: "excluded" },
    { ...row("event_e", 150, null, "request", null), timeCheck: "match", categoryCheck: "match", severityCheck: "unknown", selection: "indeterminate" },
    { ...row("event_f", 200, "stream_f", "request", "critical"), timeCheck: "mismatch", categoryCheck: "match", severityCheck: "match", selection: "excluded" },
    { ...row("event_g", null, null, "request", "error"), timeCheck: "unknown", categoryCheck: "match", severityCheck: "match", selection: "indeterminate" },
    { ...row("event_h", null, "stream_h", "other", null), timeCheck: "unknown", categoryCheck: "mismatch", severityCheck: "unknown", selection: "excluded" },
  ],
  counts: mixedCounts,
  matchedEventAliases: ["event_a", "event_b"],
  indeterminateEventAliases: ["event_e", "event_g"],
  matchedStreamCounts: [{ streamAlias: "stream_a", count: 1 }],
  queryYieldPercent: 50, selectionResolutionFraction: 0.75,
});
const scored = (raw: unknown = base()) => {
  const result = assessLogEventSelection(raw, now);
  if (result.kind !== "validated_candidate") throw Error("Expected scored event selection");
  const checked = prepareQualifiedEnvelope(TOOL, result.envelope, LogEventSelectionFindings);
  if (!checked.ok) throw Error(checked.reason);
  return result.envelope;
};

describe("offline normalized log event selection", () => {
  it("retains all observations and criterion evidence with two independently counted denominators", () => {
    const envelope = scored();
    expect(envelope.findings).toEqual(expectedMixedFindings());
    expect(envelope.decision).toEqual({
      verdict: "partial_log_event_selection",
      headline: "2 / 4 resolved supplied in-window events match the requested selectors.",
      score: 50,
      score_semantics: "Matched / resolved supplied in-window events (%); query yield only, not error rate, log completeness or service health.",
      confidence: 0.75, counts: mixedCounts,
      rationale: [
        "The time window is half-open. Category matching is exact and case-sensitive; severity follows debug < info < warning < error < critical.",
        "A known mismatch excludes an event even when another criterion is unknown. Unknown values do not satisfy a requested selector; unrequested selectors do not require values.",
        "Query yield uses only known in-window rows with resolved selector decisions. Confidence is resolved selections / supplied rows, not source completeness or a statistical probability.",
      ],
    });
    expect(envelope.join.sources).toEqual([{ source: "supplied_normalized_log_events", status: "degraded", records: 8 }]);
    expect(envelope.degraded[0]).toMatchObject({ code: "partial_data", confidence_penalty: 0.25 });
  });

  it("uses inclusive start and exclusive end without treating outside events as a yield denominator", () => {
    const envelope = scored({ ...base(), categoryFilter: null, minimumSeverity: null, rows: [
      row("before", 99, null, null, null), row("start", 100, null, null, null),
      row("last", 199, null, null, null), row("end", 200, null, null, null),
    ] });
    expect(envelope.findings.rows.map(value => [value.eventAlias, value.timeCheck, value.selection])).toEqual([
      ["before", "mismatch", "excluded"], ["start", "match", "matched"],
      ["last", "match", "matched"], ["end", "mismatch", "excluded"],
    ]);
    expect(envelope.findings.counts).toMatchObject({ matched: 2, excluded: 2, knownInWindow: 2, knownOutsideWindow: 2, resolvedInWindow: 2 });
    expect(envelope.decision).toMatchObject({ score: 100, confidence: 1, verdict: "observed_log_event_selection" });
  });

  it("orders the five normalized severities and includes threshold equality while preserving unknown severity", () => {
    const levels: Array<Severity | null> = ["debug", "info", "warning", "error", "critical", null];
    const envelope = scored({ ...base(), categoryFilter: null, rows: levels.map((value, index) => row("event_" + index, 100 + index, null, null, value)) });
    expect(envelope.findings.rows.map(value => [value.severityCheck, value.selection])).toEqual([
      ["mismatch", "excluded"], ["mismatch", "excluded"], ["match", "matched"],
      ["match", "matched"], ["match", "matched"], ["unknown", "indeterminate"],
    ]);
    expect(envelope.findings.rows.every(value => value.categoryCheck === "not_requested")).toBe(true);
    expect(envelope.decision).toMatchObject({ score: 60, confidence: 5 / 6 });
  });

  it("compares categories exactly and preserves unknown checks after a known mismatch resolves exclusion", () => {
    const envelope = scored({ ...base(), rows: [
      row("exact", 100, null, "request", "warning"),
      row("different_case", 101, null, "Request", "warning"),
      row("unknown_category_below_severity", 102, null, null, "debug"),
      row("unknown_time_other_category", null, null, "other", null),
      row("outside_unknown_selectors", 200, null, null, null),
    ] });
    expect(envelope.findings.rows.map(value => [value.eventAlias, value.timeCheck, value.categoryCheck, value.severityCheck, value.selection])).toEqual([
      ["exact", "match", "match", "match", "matched"],
      ["different_case", "match", "mismatch", "match", "excluded"],
      ["unknown_category_below_severity", "match", "unknown", "mismatch", "excluded"],
      ["outside_unknown_selectors", "mismatch", "unknown", "unknown", "excluded"],
      ["unknown_time_other_category", "unknown", "mismatch", "unknown", "excluded"],
    ]);
    expect(envelope.findings.counts).toMatchObject({ supplied: 5, excluded: 4, resolvedInWindow: 3, inWindowExcluded: 2, unknownTime: 1 });
    expect(envelope.decision).toMatchObject({ score: 33.33, confidence: 1, verdict: "observed_log_event_selection" });
  });

  it("does not require unrequested category or severity and keeps an unknown matched stream separate", () => {
    const envelope = scored({ ...base(), categoryFilter: null, minimumSeverity: null, rows: [row("one", 100, null, null, null)] });
    expect(envelope.findings.rows).toEqual([{
      ...row("one", 100, null, null, null), timeCheck: "match", categoryCheck: "not_requested", severityCheck: "not_requested", selection: "matched",
    }]);
    expect(envelope.findings.counts).toMatchObject({ matched: 1, matchedKnownStream: 0, matchedUnknownStream: 1, matchedDistinctKnownStreams: 0 });
    expect(envelope.findings.matchedStreamCounts).toEqual([]);
    expect(envelope.degraded).toEqual([]);
  });

  it("returns a valid zero yield for resolved in-window exclusions", () => {
    const envelope = scored({ ...base(), rows: [row("excluded", 150, null, "other", null)] });
    expect(envelope.findings).toMatchObject({ queryYieldPercent: 0, selectionResolutionFraction: 1, matchedEventAliases: [], indeterminateEventAliases: [] });
    expect(envelope.findings.counts).toMatchObject({ matched: 0, excluded: 1, resolvedInWindow: 1, inWindowExcluded: 1 });
    expect(envelope.decision).toMatchObject({ score: 0, confidence: 1, verdict: "observed_log_event_selection" });
  });

  it("retains a known empty selection with null yield and resolution fraction", () => {
    const result = assessLogEventSelection({ ...base(), rows: [] }, now);
    expect(result).toEqual({
      kind: "not_scored", reason: "insufficient_evidence",
      findings: {
        scopeAlias: "selected_logs", windowStart: 100, windowEnd: 200,
        selectionState: "complete", basis: "supplied_normalized_log_events", categoryFilter: "request", minimumSeverity: "warning",
        rows: [], counts: emptyCounts, matchedEventAliases: [], indeterminateEventAliases: [], matchedStreamCounts: [],
        queryYieldPercent: null, selectionResolutionFraction: null,
      },
    });
  });

  it("does not score all-outside or all-unknown selections and preserves their different resolution fractions", () => {
    const outside = assessLogEventSelection({ ...base(), rows: [row("outside", 200, null, null, null)] }, now);
    const unknown = assessLogEventSelection({ ...base(), rows: [row("unknown", null, null, null, null)] }, now);
    expect(outside.kind).toBe("not_scored");
    expect(unknown.kind).toBe("not_scored");
    if (outside.kind !== "not_scored" || unknown.kind !== "not_scored") throw Error("Expected unscored observations");
    expect(outside.findings).toMatchObject({ queryYieldPercent: null, selectionResolutionFraction: 1, counts: { knownOutsideWindow: 1, excluded: 1, resolvedInWindow: 0 } });
    expect(unknown.findings).toMatchObject({ queryYieldPercent: null, selectionResolutionFraction: 0, counts: { unknownTime: 1, indeterminate: 1, resolvedInWindow: 0 } });
    expect(unknown.findings.rows[0]).toMatchObject({ timeCheck: "unknown", categoryCheck: "unknown", severityCheck: "unknown", selection: "indeterminate" });
  });

  it("keeps complete analytical evidence when known exclusions and unknown selectors still provide no yield denominator", () => {
    const input = { ...base(), selectionState: "partial", rows: [
      row("event_u2", null, "stream_u2", "other", null),
      row("event_u3", 200, "stream_u3", "request", "error"),
      row("event_u1", 150, null, null, "critical"),
    ] };
    const result = assessLogEventSelection(input, now);
    expect(result).toEqual({
      kind: "not_scored", reason: "insufficient_evidence",
      findings: {
        scopeAlias: "selected_logs", windowStart: 100, windowEnd: 200,
        selectionState: "partial", basis: "supplied_normalized_log_events", categoryFilter: "request", minimumSeverity: "warning",
        rows: [
          { ...row("event_u1", 150, null, null, "critical"), timeCheck: "match", categoryCheck: "unknown", severityCheck: "match", selection: "indeterminate" },
          { ...row("event_u3", 200, "stream_u3", "request", "error"), timeCheck: "mismatch", categoryCheck: "match", severityCheck: "match", selection: "excluded" },
          { ...row("event_u2", null, "stream_u2", "other", null), timeCheck: "unknown", categoryCheck: "mismatch", severityCheck: "unknown", selection: "excluded" },
        ],
        counts: { ...emptyCounts, supplied: 3, knownInWindow: 1, knownOutsideWindow: 1, unknownTime: 1, excluded: 2, indeterminate: 1 },
        matchedEventAliases: [], indeterminateEventAliases: ["event_u1"], matchedStreamCounts: [],
        queryYieldPercent: null, selectionResolutionFraction: 2 / 3,
      },
    });
    if (result.kind !== "not_scored") throw Error("Expected unscored event findings");
    expect(LogEventSelectionFindings.parse(JSON.parse(JSON.stringify(result.findings)))).toEqual(result.findings);
    expect(result).not.toHaveProperty("envelope");
    expect(result.findings).not.toHaveProperty("score");
    expect(assessLogEventSelection({ ...input, rows: [...input.rows].reverse() }, now)).toEqual(result);
  });

  it("honors declared partial selection even when every supplied selection is resolvable", () => {
    const envelope = scored({ ...base(), selectionState: "partial", rows: [row("one", 100, null, "request", "warning")] });
    expect(envelope.decision).toMatchObject({ score: 100, confidence: 1, verdict: "partial_log_event_selection" });
    expect(envelope.degraded).toHaveLength(1);
    expect(envelope.degraded[0]).toMatchObject({ code: "partial_data", confidence_penalty: 0 });
  });

  it("groups matched streams without deduplicating tied events and sorts output independently of input order", () => {
    const input = { ...base(), categoryFilter: null, minimumSeverity: null, rows: [
      row("d", 110, "z_stream", null, null), row("b", 100, "a_stream", null, null),
      row("c", 100, "a_stream", null, null), row("a", 100, null, null, null),
      row("f", null, null, null, null), row("e", null, null, null, null),
    ] };
    const original = JSON.parse(JSON.stringify(input));
    const envelope = scored(input);
    expect(envelope.findings.rows.map(value => value.eventAlias)).toEqual(["a", "b", "c", "d", "e", "f"]);
    expect(envelope.findings.matchedStreamCounts).toEqual([{ streamAlias: "a_stream", count: 2 }, { streamAlias: "z_stream", count: 1 }]);
    expect(envelope.findings.counts).toMatchObject({ matched: 4, matchedKnownStream: 3, matchedUnknownStream: 1, matchedDistinctKnownStreams: 2 });
    for (const rows of [[...input.rows].reverse(), [...input.rows.slice(2), ...input.rows.slice(0, 2)]])
      expect(scored({ ...input, rows })).toEqual(envelope);
    expect(input).toEqual(original);
  });

  it("rejects malformed bounds, aliases, selectors and omitted explicit unknowns", () => {
    const value = row("one", 100, "stream", "request", "warning");
    for (const input of [
      { ...base(), windowEnd: 100 }, { ...base(), windowStart: 201 }, { ...base(), windowStart: 0 },
      { ...base(), windowEnd: 4_102_444_801 }, { ...base(), windowStart: 100.5 },
      { ...base(), windowStart: NaN }, { ...base(), windowEnd: Infinity },
      { ...base(), scopeAlias: "" }, { ...base(), scopeAlias: "s".repeat(49) },
      { ...base(), categoryFilter: "category/path" }, { ...base(), categoryFilter: "c".repeat(49) },
      { ...base(), minimumSeverity: "fatal" }, { ...base(), basis: "live_logs" }, { ...base(), selectionState: "unavailable" },
      { ...base(), categoryFilter: undefined }, { ...base(), minimumSeverity: undefined },
      { ...base(), rows: [value, { ...value, occurredAt: 150 }] },
      { ...base(), rows: [{ ...value, eventAlias: "e".repeat(49) }] },
      { ...base(), rows: [{ ...value, streamAlias: "s".repeat(49) }] },
      { ...base(), rows: [{ ...value, categoryAlias: "c".repeat(49) }] },
      { ...base(), rows: [{ ...value, occurredAt: 0 }] },
      { ...base(), rows: [{ ...value, occurredAt: 100.5 }] },
      { ...base(), rows: [{ ...value, occurredAt: 4_102_444_801 }] },
      { ...base(), rows: [{ ...value, occurredAt: NaN }] },
      { ...base(), rows: [{ ...value, severity: "ERROR" }] },
      ...["occurredAt", "streamAlias", "categoryAlias", "severity"].map(key => ({ ...base(), rows: [{ ...value, [key]: undefined }] })),
      { ...base(), rows: Array.from({ length: 25 }, (_, index) => ({ ...value, eventAlias: "e" + index })) },
    ]) {
      expect(LogEventSelectionInput.safeParse(input).success).toBe(false);
      expect(() => assessLogEventSelection(input, now)).toThrow();
    }
  });

  it("rejects unsupported raw-message, provider and query fields rather than dropping them", () => {
    for (const input of [
      ...["logGroupName", "filter_pattern", "log_stream_names", "hours", "limit", "credentials"].map(key => ({ ...base(), [key]: "unsupported" })),
      ...["message", "logStreamName", "requestId", "traceId", "eventId"].map(key => ({ ...base(), rows: [{ ...base().rows[0], [key]: "unsupported" }] })),
    ]) expect(LogEventSelectionInput.safeParse(input).success).toBe(false);
    const findings = expectedMixedFindings();
    expect(LogEventSelectionFindings.safeParse({ ...findings, rawMessages: [] }).success).toBe(false);
    for (const key of ["timeCheck", "categoryCheck", "severityCheck", "selection"]) {
      const changed = key === "selection" ? "excluded" : "unknown";
      expect(LogEventSelectionFindings.safeParse({ ...findings, rows: [{ ...findings.rows[0], [key]: changed }, ...findings.rows.slice(1)] }).success).toBe(false);
    }
  });

  it("does not infer operational impact, onset or executable changes", () => {
    const envelope = scored();
    expect(envelope.impact.affected_resources).toEqual([]);
    expect(envelope.impact.affected_count).toBe(0);
    expect(envelope.impact.estimated_cost_usd).toBeNull();
    expect(envelope.impact.cost_model).toBeNull();
    expect(envelope.impact.blast_radius).toEqual({ operational_impact_known: false });
    expect(envelope.onset.detected).toBe(false);
    expect(envelope.join.edges).toEqual([]);
    expect(envelope.next_actions).toHaveLength(1);
    expect(envelope.next_actions[0]).toMatchObject({ command: "", api_call: "", mutating: false });
  });

  it("preserves real 24-row maximum-alias evidence including mixed unknowns and mismatches below the publication bound", () => {
    const alias = (prefix: string, index: number) => prefix + String(index).padStart(2, "0") + "x".repeat(45);
    const maximumRows = Array.from({ length: 24 }, (_, index) => row(alias("e", index), 4_102_444_700 + index, alias("s", index), "c".repeat(48), "critical"));
    const maximum = {
      ...base(), scopeAlias: "s".repeat(48), windowStart: 4_102_444_700, windowEnd: 4_102_444_800,
      selectionState: "partial", categoryFilter: null, minimumSeverity: null, rows: maximumRows,
    };
    const allMatched = scored(maximum);
    expect(allMatched.findings.rows).toEqual(maximumRows.map(value => ({ ...value, timeCheck: "match", categoryCheck: "not_requested", severityCheck: "not_requested", selection: "matched" })));
    expect(allMatched.findings.matchedEventAliases).toEqual(maximumRows.map(value => value.eventAlias));
    expect(allMatched.findings.matchedStreamCounts).toEqual(maximumRows.map(value => ({ streamAlias: value.streamAlias, count: 1 })));
    expect(allMatched.findings.counts).toMatchObject({ supplied: 24, matched: 24, resolvedInWindow: 24, matchedDistinctKnownStreams: 24 });
    const mixedRows = maximumRows.map((value, index) => {
      if (index % 6 === 1) return { ...value, streamAlias: null };
      if (index % 6 === 2) return { ...value, occurredAt: maximum.windowEnd, categoryAlias: null, severity: null };
      if (index % 6 === 3) return { ...value, occurredAt: null };
      if (index % 6 === 4) return { ...value, categoryAlias: "d".repeat(48), severity: null };
      if (index % 6 === 5) return { ...value, categoryAlias: null, severity: "debug" as const };
      return value;
    });
    const mixedInput = { ...maximum, categoryFilter: "c".repeat(48), minimumSeverity: "warning", rows: mixedRows };
    const mixed = scored(mixedInput);
    expect(mixed.findings.rows).toHaveLength(24);
    expect(mixed.findings.counts).toEqual({
      supplied: 24, knownInWindow: 16, knownOutsideWindow: 4, unknownTime: 4,
      matched: 8, excluded: 12, indeterminate: 4, resolvedInWindow: 16, inWindowExcluded: 8,
      matchedKnownStream: 4, matchedUnknownStream: 4, matchedDistinctKnownStreams: 4,
    });
    expect(mixed.decision).toMatchObject({ score: 50, confidence: 5 / 6 });
    for (const fixture of [{ variant: "maximum_matched", input: maximum, envelope: allMatched }, { variant: "maximum_mixed", input: mixedInput, envelope: mixed }]) {
      expect(fixture.envelope).toEqual(scored({ ...fixture.input, rows: [...fixture.input.rows].reverse() }));
      expect(fixture.envelope).not.toHaveProperty("truncated");
      const checked = prepareQualifiedEnvelope(TOOL, fixture.envelope, LogEventSelectionFindings, 20_000);
      if (!checked.ok) throw Error(checked.reason);
      expect(checked.utf8Bytes).toBeLessThan(20_000);
      // providerCalls is a source-reviewed literal, not an instrumented network trace.
      console.info("HUGR_EVENT_CHANGE_ENVIRONMENT " + JSON.stringify({
        tool: TOOL, variant: fixture.variant, rows: 24, inputBytes: Buffer.byteLength(JSON.stringify(fixture.input)),
        envelopeBytes: checked.utf8Bytes, providerCalls: 0,
      }));
    }
    const unscored = assessLogEventSelection({ ...maximum, categoryFilter: "c".repeat(48), minimumSeverity: "critical", rows: maximumRows.map(value => ({ ...value, occurredAt: null })) }, now);
    if (unscored.kind !== "not_scored") throw Error("Expected maximum unscored observations");
    expect(unscored.findings.rows).toHaveLength(24);
    expect(unscored.findings.indeterminateEventAliases).toEqual(maximumRows.map(value => value.eventAlias));
    expect(unscored.findings).toMatchObject({ queryYieldPercent: null, selectionResolutionFraction: 0 });
    expect(LogEventSelectionFindings.parse(JSON.parse(JSON.stringify(unscored.findings)))).toEqual(unscored.findings);
    const unscoredBytes = Buffer.byteLength(JSON.stringify({ protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: unscored.findings }));
    expect(unscoredBytes).toBeLessThan(20_000);
  });
});
