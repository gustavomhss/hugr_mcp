// Pure recurrence analysis of caller-normalized aliases. No log text or provider access.
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { compare, epochSeconds, observationId, pct, snapshotReport, type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "aws_cloudwatch_log_signature_recurrence_snapshot";
const count = z.number().int().min(0).max(24);
const event = z.strictObject({
  eventAlias: observationId,
  occurredAt: epochSeconds.nullable(),
  signatureAlias: observationId.nullable(),
  streamAlias: observationId.nullable(),
});
const context = {
  scopeAlias: observationId,
  windowStart: epochSeconds,
  windowEnd: epochSeconds,
  selectionState: z.enum(["complete", "partial"]),
  basis: z.literal("supplied_normalized_log_signatures"),
};

export const LogSignatureRecurrenceInput = z.strictObject({
  ...context,
  rows: z.array(event).max(24),
}).superRefine((value, ctx) => {
  if (value.windowStart >= value.windowEnd)
    ctx.addIssue({ code: "custom", message: "Window must have a start strictly before its end" });
  if (new Set(value.rows.map(row => row.eventAlias)).size !== value.rows.length)
    ctx.addIssue({ code: "custom", message: "Duplicate event alias" });
});
export type LogSignatureRecurrenceInputType = z.infer<typeof LogSignatureRecurrenceInput>;

const timeMembership = z.enum(["in_window", "outside_window", "unknown"]);
const recurrence = z.enum(["none_observed", "one_observed", "repeated_observed"]);
const group = z.strictObject({
  signatureAlias: observationId,
  eventIndexes: z.array(z.number().int().min(0).max(23)).min(1).max(24),
  inWindowCount: count,
  outsideWindowCount: count,
  unknownTimeCount: count,
  firstInWindow: epochSeconds.nullable(),
  lastInWindow: epochSeconds.nullable(),
  spanSeconds: z.number().int().min(0).max(4_102_444_799).nullable(),
  knownStreamCount: count,
  unknownStreamEvents: count,
  recurrence,
});

function deriveFindings(input: LogSignatureRecurrenceInputType) {
  const rows = input.rows.map(row => ({
    ...row,
    timeMembership: (row.occurredAt === null ? "unknown"
      : row.occurredAt >= input.windowStart && row.occurredAt < input.windowEnd ? "in_window" : "outside_window") as z.infer<typeof timeMembership>,
  })).sort((left, right) => {
    if (left.occurredAt === null && right.occurredAt !== null) return 1;
    if (left.occurredAt !== null && right.occurredAt === null) return -1;
    return (left.occurredAt === null ? 0 : left.occurredAt - right.occurredAt!) || compare(left.eventAlias, right.eventAlias);
  });
  const witnesses = new Map<string, number[]>();
  rows.forEach((row, index) => {
    if (row.signatureAlias !== null) {
      const indexes = witnesses.get(row.signatureAlias) ?? [];
      indexes.push(index);
      witnesses.set(row.signatureAlias, indexes);
    }
  });
  const groups = [...witnesses.entries()].sort(([left], [right]) => compare(left, right)).map(([signatureAlias, eventIndexes]) => {
    // These indexes are constructed exclusively from rows.forEach above.
    const members = eventIndexes.map(index => rows[index]!);
    const inWindow = members.filter(row => row.timeMembership === "in_window");
    const firstInWindow = inWindow.length ? inWindow[0]!.occurredAt! : null;
    const lastInWindow = inWindow.length ? inWindow[inWindow.length - 1]!.occurredAt! : null;
    return {
      signatureAlias, eventIndexes,
      inWindowCount: inWindow.length,
      outsideWindowCount: members.filter(row => row.timeMembership === "outside_window").length,
      unknownTimeCount: members.filter(row => row.timeMembership === "unknown").length,
      firstInWindow, lastInWindow,
      spanSeconds: firstInWindow === null || lastInWindow === null ? null : lastInWindow - firstInWindow,
      knownStreamCount: new Set(inWindow.flatMap(row => row.streamAlias === null ? [] : [row.streamAlias])).size,
      unknownStreamEvents: inWindow.filter(row => row.streamAlias === null).length,
      recurrence: (inWindow.length >= 2 ? "repeated_observed" : inWindow.length === 1 ? "one_observed" : "none_observed") as z.infer<typeof recurrence>,
    };
  });
  const inWindow = rows.filter(row => row.timeMembership === "in_window");
  const inWindowKnownSignature = inWindow.filter(row => row.signatureAlias !== null).length;
  const knownOutsideWindow = rows.filter(row => row.timeMembership === "outside_window").length;
  const recurrentGroups = groups.filter(value => value.recurrence === "repeated_observed");
  const recurrentEvents = recurrentGroups.reduce((total, value) => total + value.inWindowCount, 0);
  return {
    scopeAlias: input.scopeAlias, windowStart: input.windowStart, windowEnd: input.windowEnd,
    selectionState: input.selectionState, basis: input.basis,
    rows, groups,
    counts: {
      supplied: rows.length, knownInWindow: inWindow.length, knownOutsideWindow,
      unknownTime: rows.filter(row => row.timeMembership === "unknown").length,
      inWindowKnownSignature, inWindowUnknownSignature: inWindow.length - inWindowKnownSignature,
      distinctInWindowSignatures: groups.filter(value => value.inWindowCount > 0).length,
      recurrentSignatures: recurrentGroups.length, recurrentEvents,
      inWindowUnknownStream: inWindow.filter(row => row.streamAlias === null).length,
    },
    recurrenceSharePercent: inWindowKnownSignature ? pct(recurrentEvents, inWindowKnownSignature) : null,
    recurrenceResolutionFraction: rows.length ? (knownOutsideWindow + inWindowKnownSignature) / rows.length : null,
  };
}

export const LogSignatureRecurrenceFindings = z.strictObject({
  ...context,
  rows: z.array(event.extend({ timeMembership })).max(24),
  groups: z.array(group).max(24),
  counts: z.strictObject({
    supplied: count, knownInWindow: count, knownOutsideWindow: count, unknownTime: count,
    inWindowKnownSignature: count, inWindowUnknownSignature: count, distinctInWindowSignatures: count,
    recurrentSignatures: count, recurrentEvents: count, inWindowUnknownStream: count,
  }),
  recurrenceSharePercent: z.number().min(0).max(100).nullable(),
  recurrenceResolutionFraction: z.number().min(0).max(1).nullable(),
}).superRefine((value, ctx) => {
  const raw = {
    scopeAlias: value.scopeAlias, windowStart: value.windowStart, windowEnd: value.windowEnd,
    selectionState: value.selectionState, basis: value.basis,
    rows: value.rows.map(({ eventAlias, occurredAt, signatureAlias, streamAlias }) => ({ eventAlias, occurredAt, signatureAlias, streamAlias })),
  };
  const input = LogSignatureRecurrenceInput.safeParse(raw);
  if (!input.success || !isDeepStrictEqual(value, deriveFindings(input.data)))
    ctx.addIssue({ code: "custom", message: "Findings must retain the canonical observations and exact recurrence evidence" });
});
export type LogSignatureRecurrenceFindingsType = z.infer<typeof LogSignatureRecurrenceFindings>;

/** Repeated means at least two supplied event aliases with the same known signature
 * and known in-window timestamps. Unknown timestamps never establish chronology.
 */
export function assessLogSignatureRecurrence(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<LogSignatureRecurrenceFindingsType> {
  const input = LogSignatureRecurrenceInput.parse(raw);
  const findings = LogSignatureRecurrenceFindings.parse(deriveFindings(input));
  if (findings.recurrenceSharePercent === null)
    return { kind: "not_scored", reason: "insufficient_evidence", findings };
  const { counts } = findings;
  const confidence = findings.recurrenceResolutionFraction!;
  const partial = input.selectionState === "partial" || counts.unknownTime > 0
    || counts.inWindowUnknownSignature > 0 || counts.inWindowUnknownStream > 0;
  return snapshotReport({
    tool: TOOL,
    scope: { scope: input.scopeAlias, window_start: input.windowStart, window_end: input.windowEnd, source: "supplied anonymous normalized log signatures" },
    decision: {
      verdict: partial ? "partial_log_signature_recurrence" : "observed_log_signature_recurrence",
      headline: counts.recurrentEvents + " / " + counts.inWindowKnownSignature + " supplied in-window events with known signatures belong to repeated signatures.",
      score: findings.recurrenceSharePercent,
      score_semantics: "Events in repeated signatures / supplied in-window events with known signatures (%), including the first occurrence; not error rate or service health.",
      confidence, counts,
      rationale: [
        "The window is half-open. Signature aliases compare exactly and case-sensitively; repeated means at least two distinct supplied event aliases, including tied timestamps.",
        "Every row is retained. Groups reference zero-based indexes in the canonical rows; unknown times and outside-window events do not establish in-window recurrence or chronology.",
        "Confidence is resolved membership/signature observations / supplied rows: known outside-window rows plus in-window rows with known signatures. Stream gaps and caller-declared completeness remain independent.",
      ],
    },
    sources: [{ source: "supplied_normalized_log_signatures", status: partial ? "degraded" : "ok", records: counts.supplied }],
    degraded: partial ? [{
      source: "supplied_normalized_log_signatures", code: "partial_data",
      reason: "The selection is declared partial or relevant times, signatures or streams are unknown.",
      impact: "Recurrence describes the selected known in-window signatures; chronology and known-stream counts exclude unknown fields.",
      confidence_penalty: 1 - confidence,
    }] : [],
    affected: [],
    impact: "Supplied signature recurrence only; no incident onset, causal attribution, severity inference, log completeness or service health determination.",
    skillPath: "packages/aws-cloudwatch/src/tools/tl_log_error_investigation/MIGRATION.md",
    rules: [
      "Supply anonymous normalized aliases and explicit window boundaries. Alias identity, event uniqueness, normalization and selection completeness are caller assertions.",
      "Unknown times remain null. First/last times and spans describe only known in-window members, not the start or duration of an incident.",
      "No raw messages, resource identifiers, request/trace tokens, credentials, provider access or changes.",
    ],
    findings,
  }, now);
}
