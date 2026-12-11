// Pure selection of supplied normalized log events. No messages or provider access.
import { z } from "zod";
import { compare, epochSeconds, observationId, pct, snapshotReport, type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "aws_cloudwatch_log_event_selection_snapshot";
const count = z.number().int().min(0).max(24);
const severity = z.enum(["debug", "info", "warning", "error", "critical"]);
const criterion = z.enum(["match", "mismatch", "unknown"]);
const selectorCriterion = z.enum(["match", "mismatch", "unknown", "not_requested"]);
const selection = z.enum(["matched", "excluded", "indeterminate"]);
const event = z.strictObject({
  eventAlias: observationId,
  occurredAt: epochSeconds.nullable(),
  streamAlias: observationId.nullable(),
  categoryAlias: observationId.nullable(),
  severity: severity.nullable(),
});
const context = {
  scopeAlias: observationId,
  windowStart: epochSeconds,
  windowEnd: epochSeconds,
  selectionState: z.enum(["complete", "partial"]),
  basis: z.literal("supplied_normalized_log_events"),
  categoryFilter: observationId.nullable(),
  minimumSeverity: severity.nullable(),
};

export const LogEventSelectionInput = z.strictObject({
  ...context,
  rows: z.array(event).max(24),
}).superRefine((value, ctx) => {
  if (value.windowStart >= value.windowEnd)
    ctx.addIssue({ code: "custom", message: "Window must have a start strictly before its end" });
  if (new Set(value.rows.map(row => row.eventAlias)).size !== value.rows.length)
    ctx.addIssue({ code: "custom", message: "Duplicate event alias" });
});

type Event = z.infer<typeof event>;
type Input = z.infer<typeof LogEventSelectionInput>;
const severityRank: Record<z.infer<typeof severity>, number> = {
  debug: 0, info: 1, warning: 2, error: 3, critical: 4,
};

function classify(row: Event, filters: Pick<Input, "windowStart" | "windowEnd" | "categoryFilter" | "minimumSeverity">) {
  const timeCheck = row.occurredAt === null ? "unknown"
    : row.occurredAt >= filters.windowStart && row.occurredAt < filters.windowEnd ? "match" : "mismatch";
  const categoryCheck = filters.categoryFilter === null ? "not_requested"
    : row.categoryAlias === null ? "unknown" : row.categoryAlias === filters.categoryFilter ? "match" : "mismatch";
  const severityCheck = filters.minimumSeverity === null ? "not_requested"
    : row.severity === null ? "unknown" : severityRank[row.severity] >= severityRank[filters.minimumSeverity] ? "match" : "mismatch";
  const checks = [timeCheck, categoryCheck, severityCheck];
  const selection = checks.includes("mismatch") ? "excluded"
    : checks.includes("unknown") ? "indeterminate" : "matched";
  return { ...row, timeCheck, categoryCheck, severityCheck, selection } as const;
}

const findingRow = event.extend({ timeCheck: criterion, categoryCheck: selectorCriterion, severityCheck: selectorCriterion, selection });
export const LogEventSelectionFindings = z.strictObject({
  ...context,
  rows: z.array(findingRow).max(24),
  counts: z.strictObject({
    supplied: count, knownInWindow: count, knownOutsideWindow: count, unknownTime: count,
    matched: count, excluded: count, indeterminate: count,
    resolvedInWindow: count, inWindowExcluded: count,
    matchedKnownStream: count, matchedUnknownStream: count, matchedDistinctKnownStreams: count,
  }),
  matchedEventAliases: z.array(observationId).max(24),
  indeterminateEventAliases: z.array(observationId).max(24),
  matchedStreamCounts: z.array(z.strictObject({ streamAlias: observationId, count: count.min(1) })).max(24),
  queryYieldPercent: z.number().min(0).max(100).nullable(),
  selectionResolutionFraction: z.number().min(0).max(1).nullable(),
}).superRefine((value, ctx) => {
  if (value.windowStart >= value.windowEnd || new Set(value.rows.map(row => row.eventAlias)).size !== value.rows.length)
    ctx.addIssue({ code: "custom", message: "Invalid findings window or duplicate event alias" });
  for (const row of value.rows) {
    const expected = classify(row, value);
    if (row.timeCheck !== expected.timeCheck || row.categoryCheck !== expected.categoryCheck
      || row.severityCheck !== expected.severityCheck || row.selection !== expected.selection)
      ctx.addIssue({ code: "custom", message: "Event selection contradicts supplied observations and filters" });
  }
});
type Findings = z.infer<typeof LogEventSelectionFindings>;

/** Known mismatches resolve exclusion even with other unknown criteria.
 * Only known in-window, resolved selector decisions enter query yield.
 * Global selection resolution is a separate descriptive fraction.
 */
export function assessLogEventSelection(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const input = LogEventSelectionInput.parse(raw);
  const rows = input.rows.map(row => classify(row, input)).sort((left, right) => {
    if (left.occurredAt === null && right.occurredAt !== null) return 1;
    if (left.occurredAt !== null && right.occurredAt === null) return -1;
    return (left.occurredAt === null ? 0 : left.occurredAt - right.occurredAt!) || compare(left.eventAlias, right.eventAlias);
  });
  const matched = rows.filter(row => row.selection === "matched");
  const indeterminate = rows.filter(row => row.selection === "indeterminate");
  const excluded = rows.length - matched.length - indeterminate.length;
  const inWindowExcluded = rows.filter(row => row.timeCheck === "match" && row.selection === "excluded").length;
  const resolvedInWindow = matched.length + inWindowExcluded;
  const streams = new Map<string, number>();
  for (const row of matched) if (row.streamAlias !== null) streams.set(row.streamAlias, (streams.get(row.streamAlias) ?? 0) + 1);
  const matchedStreamCounts = [...streams.entries()].sort(([left], [right]) => compare(left, right))
    .map(([streamAlias, count]) => ({ streamAlias, count }));
  const matchedKnownStream = matched.filter(row => row.streamAlias !== null).length;
  const counts = {
    supplied: rows.length,
    knownInWindow: rows.filter(row => row.timeCheck === "match").length,
    knownOutsideWindow: rows.filter(row => row.timeCheck === "mismatch").length,
    unknownTime: rows.filter(row => row.timeCheck === "unknown").length,
    matched: matched.length, excluded, indeterminate: indeterminate.length,
    resolvedInWindow, inWindowExcluded,
    matchedKnownStream, matchedUnknownStream: matched.length - matchedKnownStream,
    matchedDistinctKnownStreams: streams.size,
  };
  const findings = LogEventSelectionFindings.parse({
    scopeAlias: input.scopeAlias, windowStart: input.windowStart, windowEnd: input.windowEnd,
    selectionState: input.selectionState, basis: input.basis,
    categoryFilter: input.categoryFilter, minimumSeverity: input.minimumSeverity,
    rows, counts,
    matchedEventAliases: matched.map(row => row.eventAlias),
    indeterminateEventAliases: indeterminate.map(row => row.eventAlias),
    matchedStreamCounts,
    queryYieldPercent: resolvedInWindow ? pct(matched.length, resolvedInWindow) : null,
    selectionResolutionFraction: rows.length ? (matched.length + excluded) / rows.length : null,
  });
  if (findings.queryYieldPercent === null) return { kind: "not_scored", reason: "insufficient_evidence", findings };
  const confidence = findings.selectionResolutionFraction!;
  const partial = input.selectionState === "partial" || counts.indeterminate > 0;
  return snapshotReport({
    tool: TOOL,
    scope: { scope: input.scopeAlias, window_start: input.windowStart, window_end: input.windowEnd, source: "supplied anonymous normalized log events" },
    decision: {
      verdict: partial ? "partial_log_event_selection" : "observed_log_event_selection",
      headline: counts.matched + " / " + counts.resolvedInWindow + " resolved supplied in-window events match the requested selectors.",
      score: findings.queryYieldPercent,
      score_semantics: "Matched / resolved supplied in-window events (%); query yield only, not error rate, log completeness or service health.",
      confidence, counts,
      rationale: [
        "The time window is half-open. Category matching is exact and case-sensitive; severity follows debug < info < warning < error < critical.",
        "A known mismatch excludes an event even when another criterion is unknown. Unknown values do not satisfy a requested selector; unrequested selectors do not require values.",
        "Query yield uses only known in-window rows with resolved selector decisions. Confidence is resolved selections / supplied rows, not source completeness or a statistical probability.",
      ],
    },
    sources: [{ source: "supplied_normalized_log_events", status: partial ? "degraded" : "ok", records: rows.length }],
    degraded: partial ? [{
      source: "supplied_normalized_log_events", code: "partial_data",
      reason: "The declared selection is partial or some supplied event selections are indeterminate.",
      impact: "Query yield covers only resolved supplied in-window events; missing observations are not inferred.",
      confidence_penalty: 1 - confidence,
    }] : [],
    affected: [],
    impact: "Descriptive event selection only; no log completeness, incident onset, causal attribution or service health determination.",
    skillPath: "packages/aws-cloudwatch/src/tools/tl_filter_log_events/MIGRATION.md",
    rules: [
      "Supply normalized anonymous events and explicit half-open window boundaries; aliases and selection completeness are caller assertions.",
      "Retain every supplied row and each criterion result. Unknown is not a match, a lower severity or an empty stream.",
      "No log messages, request or trace tokens, resource identifiers, AWS filter syntax, provider access or changes.",
    ],
    findings,
    nextAction: partial ? {
      action: "Review missing observations and the declared selection scope.",
      why: "Supplied events alone do not establish source completeness or the absence of other matching events.",
    } : undefined,
  }, now);
}
