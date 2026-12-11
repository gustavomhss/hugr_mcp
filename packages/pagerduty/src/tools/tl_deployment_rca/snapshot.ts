// Bounded offline temporal association of anonymous common-origin offsets.
// No provider client, external lookup, causal ranking or operational action.
import { z } from "zod";
import {
  observationId, epochSeconds, pct, compare, snapshotReport, type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "pd_change_window_association_snapshot";
const MAX_SECONDS = 2_678_400;
const seconds = z.number().int().min(0).max(MAX_SECONDS);
const count = z.number().int().min(0).max(24);
const aliases = z.array(observationId).max(24);
const change = z.strictObject({ alias: observationId, offsetSeconds: seconds.nullable() });
const check = z.enum([
  "before_window", "within_before_event", "at_event", "within_after_event", "after_window",
  "unknown_event_time", "unknown_change_time", "unknown_both_times",
]);
const assessedChange = change.extend({
  signedDeltaSeconds: z.number().int().min(-MAX_SECONDS).max(MAX_SECONDS).nullable(),
  check,
});

export const ChangeWindowAssociationInput = z.strictObject({
  scopeAlias: observationId,
  capturedAt: epochSeconds,
  selectionState: z.enum(["complete", "partial"]),
  basis: z.literal("supplied_common_origin_change_offsets"),
  windowSeconds: seconds.min(1),
  eventOffsetSeconds: seconds.nullable(),
  beforeSeconds: seconds,
  afterSeconds: seconds,
  changes: z.array(change).max(24),
}).superRefine((s, ctx) => {
  if (new Set(s.changes.map(r => r.alias)).size !== s.changes.length) {
    ctx.addIssue({ code: "custom", message: "Duplicate change alias", path: ["changes"] });
  }
  if (s.beforeSeconds + s.afterSeconds > s.windowSeconds) {
    ctx.addIssue({ code: "custom", message: "Review radii must fit the supplied coordinate window" });
  }
  if (s.eventOffsetSeconds !== null && (
    s.eventOffsetSeconds > s.windowSeconds
    || s.eventOffsetSeconds - s.beforeSeconds < 0
    || s.eventOffsetSeconds + s.afterSeconds > s.windowSeconds
  )) {
    ctx.addIssue({ code: "custom", message: "Known event and inclusive review bounds must lie inside the supplied window", path: ["eventOffsetSeconds"] });
  }
  for (const [i, r] of s.changes.entries()) {
    if (r.offsetSeconds !== null && r.offsetSeconds > s.windowSeconds) {
      ctx.addIssue({ code: "custom", message: "Known change offset must lie inside the supplied window", path: ["changes", i, "offsetSeconds"] });
    }
  }
});

export const ChangeWindowAssociationFindings = z.strictObject({
  scopeAlias: observationId,
  capturedAt: epochSeconds,
  selectionState: ChangeWindowAssociationInput.shape.selectionState,
  basis: ChangeWindowAssociationInput.shape.basis,
  windowSeconds: ChangeWindowAssociationInput.shape.windowSeconds,
  eventOffsetSeconds: ChangeWindowAssociationInput.shape.eventOffsetSeconds,
  beforeSeconds: seconds,
  afterSeconds: seconds,
  reviewWindow: z.strictObject({ startOffsetSeconds: seconds, endOffsetSeconds: seconds }).nullable(),
  changes: z.array(assessedChange).max(24),
  counts: z.strictObject({
    selected: count,
    knownChangeTimes: count,
    comparable: count,
    beforeWindow: count,
    withinBeforeEvent: count,
    atEvent: count,
    withinAfterEvent: count,
    afterWindow: count,
    unknownEventTime: count,
    unknownChangeTime: count,
    unknownBothTimes: count,
    withinWindow: count,
    outsideWindow: count,
  }),
  nearestBeforeInWindowAliases: aliases,
  atEventAliases: aliases,
  nearestAfterInWindowAliases: aliases,
  coverage: z.strictObject({
    state: z.enum(["complete", "partial"]),
    comparableChangeFraction: z.number().min(0).max(1).nullable(),
  }),
  inWindowSharePercent: z.number().min(0).max(100).nullable(),
});

type Change = z.infer<typeof change>;
type AssessedChange = z.infer<typeof assessedChange>;
type Check = z.infer<typeof check>;
type Findings = z.infer<typeof ChangeWindowAssociationFindings>;

function classifyChange(
  r: Change, eventOffsetSeconds: number | null, beforeSeconds: number, afterSeconds: number,
): AssessedChange {
  if (eventOffsetSeconds === null) {
    return { ...r, signedDeltaSeconds: null, check: r.offsetSeconds === null ? "unknown_both_times" : "unknown_event_time" };
  }
  if (r.offsetSeconds === null) {
    return { ...r, signedDeltaSeconds: null, check: "unknown_change_time" };
  }
  const signedDeltaSeconds = r.offsetSeconds - eventOffsetSeconds;
  const classification: Check = signedDeltaSeconds < -beforeSeconds ? "before_window"
    : signedDeltaSeconds < 0 ? "within_before_event"
      : signedDeltaSeconds === 0 ? "at_event"
        : signedDeltaSeconds <= afterSeconds ? "within_after_event" : "after_window";
  return { ...r, signedDeltaSeconds, check: classification };
}

export function assessChangeWindowAssociation(
  raw: unknown, now: () => Date = () => new Date(),
): SnapshotReport<Findings> {
  const s = ChangeWindowAssociationInput.parse(raw);
  const changes = s.changes
    .map(r => classifyChange(r, s.eventOffsetSeconds, s.beforeSeconds, s.afterSeconds))
    .sort((a, b) => {
      if (a.offsetSeconds === null) return b.offsetSeconds === null ? compare(a.alias, b.alias) : 1;
      if (b.offsetSeconds === null) return -1;
      return a.offsetSeconds - b.offsetSeconds || compare(a.alias, b.alias);
    });
  const numberWith = (value: Check) => changes.filter(r => r.check === value).length;
  const beforeWindow = numberWith("before_window"), withinBeforeEvent = numberWith("within_before_event");
  const atEvent = numberWith("at_event"), withinAfterEvent = numberWith("within_after_event");
  const afterWindow = numberWith("after_window");
  const counts = {
    selected: changes.length,
    knownChangeTimes: changes.filter(r => r.offsetSeconds !== null).length,
    comparable: changes.filter(r => r.signedDeltaSeconds !== null).length,
    beforeWindow, withinBeforeEvent, atEvent, withinAfterEvent, afterWindow,
    unknownEventTime: numberWith("unknown_event_time"),
    unknownChangeTime: numberWith("unknown_change_time"),
    unknownBothTimes: numberWith("unknown_both_times"),
    withinWindow: withinBeforeEvent + atEvent + withinAfterEvent,
    outsideWindow: beforeWindow + afterWindow,
  };
  // Chronological order makes the last preceding and first following times nearest.
  // Only in-window rows participate, and every alias tied at that time is retained.
  const before = changes.filter(r => r.check === "within_before_event");
  const after = changes.filter(r => r.check === "within_after_event");
  const nearestBeforeDelta = before.at(-1)?.signedDeltaSeconds ?? null;
  const nearestAfterDelta = after[0]?.signedDeltaSeconds ?? null;
  const partial = s.selectionState === "partial" || s.eventOffsetSeconds === null
    || counts.knownChangeTimes < counts.selected;
  const comparableChangeFraction = counts.selected > 0 ? counts.comparable / counts.selected : null;
  const findings = ChangeWindowAssociationFindings.parse({
    scopeAlias: s.scopeAlias,
    capturedAt: s.capturedAt,
    selectionState: s.selectionState,
    basis: s.basis,
    windowSeconds: s.windowSeconds,
    eventOffsetSeconds: s.eventOffsetSeconds,
    beforeSeconds: s.beforeSeconds,
    afterSeconds: s.afterSeconds,
    reviewWindow: s.eventOffsetSeconds === null ? null : {
      startOffsetSeconds: s.eventOffsetSeconds - s.beforeSeconds,
      endOffsetSeconds: s.eventOffsetSeconds + s.afterSeconds,
    },
    changes,
    counts,
    nearestBeforeInWindowAliases: before.filter(r => r.signedDeltaSeconds === nearestBeforeDelta).map(r => r.alias).sort(compare),
    atEventAliases: changes.filter(r => r.check === "at_event").map(r => r.alias).sort(compare),
    nearestAfterInWindowAliases: after.filter(r => r.signedDeltaSeconds === nearestAfterDelta).map(r => r.alias).sort(compare),
    coverage: { state: partial ? "partial" : "complete", comparableChangeFraction },
    inWindowSharePercent: counts.comparable > 0 ? pct(counts.withinWindow, counts.comparable) : null,
  });
  if (findings.inWindowSharePercent === null) {
    return { kind: "not_scored", reason: "insufficient_evidence", findings };
  }
  const coverage = counts.comparable / counts.selected;
  return snapshotReport({
    tool: TOOL,
    scope: { scope: s.scopeAlias, captured_at: s.capturedAt, source: "supplied anonymous common-origin change and event offsets" },
    decision: {
      verdict: partial ? "partial_change_window_association" : "observed_change_window_association",
      headline: counts.withinWindow + " / " + counts.comparable + " comparable supplied changes fall inside the inclusive event review window.",
      score: findings.inWindowSharePercent,
      score_semantics: "Supplied changes inside the inclusive event review window / supplied changes with comparable known times (%). Descriptive temporal membership of the supplied selection; no cause, relevance, incident impact, health or completeness is established.",
      confidence: coverage,
      counts,
      rationale: [
        "All offsets share one operator-attested origin and seconds unit. Signed delta is change offset minus event offset; both review bounds are inclusive and equality with the event is explicit.",
        "Nearest-before and nearest-after alias sets include all ties inside the review window only. Known change chronology is retained even when the event time is unknown.",
        "Confidence is comparable changes / selected changes, not a calibrated probability. Unknown times do not enter the score; a partial selection remains degraded even with full comparison coverage.",
      ],
    },
    sources: [{ source: "supplied_common_origin_change_offsets", status: partial ? "degraded" : "ok", records: counts.selected }],
    degraded: partial ? [{
      source: "supplied_common_origin_change_offsets", code: "partial_data",
      reason: "Incomplete selection or unavailable event or change times.",
      impact: "Temporal classifications apply only to supplied comparable changes; missing observations may alter the selected share and nearest-time sets.",
      confidence_penalty: 1 - coverage,
    }] : [],
    affected: [],
    impact: "Descriptive temporal association only; supplied proximity establishes no root cause, affected resources, incident impact, service health or operational action.",
    skillPath: "packages/pagerduty/src/tools/tl_deployment_rca/MIGRATION.md",
    rules: [
      "Use at most 24 unique anonymous change aliases and relative integer seconds within one supplied window of at most 31 days; every known offset and review bound must fit that window.",
      "The operator attests a common origin and counting basis. Null means unavailable time; empty selections, unknown times and comparable observations outside the window remain distinct.",
      "No real incident or service identities, change content, commit identifiers, credentials, provider access, causal ranking or remediation execution.",
    ],
    findings,
  }, now);
}
