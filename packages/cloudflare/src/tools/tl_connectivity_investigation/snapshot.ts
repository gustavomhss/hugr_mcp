// Bounded, supplied fleet intervals and WARP-event association evidence.
// Count differences are independent observations, never connectivity or cause verdicts.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, compare, pct, snapshotReport,
  type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "cf_fleet_interval_event_association_snapshot";
const nullableAlias = observationId.nullable();
const deviceCount = z.number().int().min(0).max(1_000_000_000).nullable();
const locationIdentity = z.enum(["matched", "mismatch", "unknown"]);
const intervalOrder = z.enum(["forward", "same_time", "reversed", "unknown"]);
const observation = z.strictObject({
  observedAt: epochSeconds.nullable(),
  connectedCount: deviceCount,
  disconnectedCount: deviceCount,
});
const interval = z.strictObject({
  alias: observationId, locationAlias: nullableAlias,
  previous: observation, current: observation,
});
const event = z.strictObject({
  alias: observationId, locationAlias: nullableAlias,
  occurredAt: epochSeconds.nullable(),
  reportedType: z.enum(["connected", "disconnected", "reauth", "other", "unknown"]),
  deviceAlias: nullableAlias,
});
const context = {
  scopeAlias: observationId, locationAlias: observationId, capturedAt: epochSeconds,
  basis: z.literal("supplied_fleet_interval_change_events"),
};
export const FleetIntervalEventAssociationInput = z.strictObject({
  ...context,
  intervals: z.strictObject({ state: sourceState, records: z.array(interval).max(8) }),
  events: z.strictObject({ state: sourceState, records: z.array(event).max(8) }),
}).superRefine((s, ctx) => {
  for (const [key, source] of [["intervals", s.intervals], ["events", s.events]] as const) {
    if (source.state === "unavailable" && source.records.length !== 0) {
      ctx.addIssue({ code: "custom", path: [key], message: "Unavailable source cannot contain observations" });
    }
    if (new Set(source.records.map(r => r.alias)).size !== source.records.length) {
      ctx.addIssue({ code: "custom", path: [key], message: "Duplicate alias in a source namespace" });
    }
  }
});
type Input = z.infer<typeof FleetIntervalEventAssociationInput>;
const offset = z.number().int().min(-4_102_444_799).max(4_102_444_799).nullable();
const countDelta = z.number().int().min(-1_000_000_000).max(1_000_000_000).nullable();
const indexes = z.array(z.number().int().min(0).max(7)).max(8);
const intervalFinding = interval.extend({
  locationIdentity,
  previousOffsetSeconds: offset,
  currentOffsetSeconds: offset,
  elapsedSeconds: offset,
  intervalOrder,
  connectedDelta: countDelta,
  disconnectedDelta: countDelta,
  disconnectedComparison: z.enum(["higher", "equal", "lower", "unknown"]),
  matchedEventIndexes: indexes,
  unresolvedEventIndexes: indexes,
  eventPresence: z.enum(["observed_match", "no_match_in_supplied_selection", "unknown"]),
});
const eventFinding = event.extend({
  locationIdentity,
  occurredOffsetSeconds: offset,
  matchedIntervalIndexes: indexes,
  unresolvedIntervalIndexes: indexes,
  association: z.enum(["matches", "does_not_match", "unknown"]),
});
const count = z.number().int().min(0).max(8);
const pairs = z.number().int().min(0).max(64);
const findingsShape = z.strictObject({
  ...context,
  intervals: z.strictObject({ state: sourceState, records: z.array(intervalFinding).max(8) }),
  events: z.strictObject({ state: sourceState, records: z.array(eventFinding).max(8) }),
  summary: z.strictObject({
    intervals: count,
    knownConnectedDeltas: count,
    knownDisconnectedDeltas: count,
    higherDisconnectedPairs: count,
    equalDisconnectedPairs: count,
    lowerDisconnectedPairs: count,
    unknownDisconnectedPairs: count,
    forwardIntervals: count,
    sameTimeIntervals: count,
    reversedIntervals: count,
    unknownTimeIntervals: count,
    events: count,
    matchedEvents: count,
    nonmatchingEvents: count,
    unknownEvents: count,
    determinateEvents: count,
    matchedPairs: pairs,
    nonmatchingPairs: pairs,
    unresolvedPairs: pairs,
  }),
  associationSharePercent: z.number().min(0).max(100).nullable(),
  associationCoverage: z.number().min(0).max(1).nullable(),
  dataQuality: sourceState,
});
type Findings = z.infer<typeof findingsShape>;
type IntervalFinding = z.infer<typeof intervalFinding>;
type EventFinding = z.infer<typeof eventFinding>;

const identity = (value: string | null, target: string): z.infer<typeof locationIdentity> =>
  value === null ? "unknown" : value === target ? "matched" : "mismatch";
const difference = (current: number | null, previous: number | null): number | null =>
  current === null || previous === null ? null : current - previous;
function order(elapsed: number | null): z.infer<typeof intervalOrder> {
  return elapsed === null ? "unknown" : elapsed > 0 ? "forward" : elapsed < 0 ? "reversed" : "same_time";
}
function classify(i: IntervalFinding, e: EventFinding): "match" | "nonmatch" | "unresolved" {
  if (i.locationIdentity === "mismatch" || e.locationIdentity === "mismatch") return "nonmatch";
  const start = i.previous.observedAt, end = i.current.observedAt, at = e.occurredAt;
  if (start !== null && end !== null && start <= end && at !== null) {
    if (at < start || at > end) return "nonmatch";
    if (i.locationIdentity === "matched" && e.locationIdentity === "matched") return "match";
  }
  return "unresolved";
}
function intervalGap(s: Input): boolean {
  return s.intervals.state !== "complete" || s.intervals.records.some(r =>
    r.locationAlias !== s.locationAlias
    || r.previous.observedAt === null || r.current.observedAt === null
    || r.previous.observedAt > r.current.observedAt
    || r.previous.observedAt > s.capturedAt || r.current.observedAt > s.capturedAt
    || r.previous.connectedCount === null || r.current.connectedCount === null
    || r.previous.disconnectedCount === null || r.current.disconnectedCount === null);
}
function eventGap(s: Input): boolean {
  return s.events.state !== "complete" || s.events.records.some(r =>
    r.locationAlias !== s.locationAlias || r.occurredAt === null || r.occurredAt > s.capturedAt
    || r.reportedType === "unknown" || r.deviceAlias === null);
}
function derive(s: Input): Findings {
  const intervals: IntervalFinding[] = [...s.intervals.records].sort((a, b) => compare(a.alias, b.alias)).map(r => {
    const elapsed = difference(r.current.observedAt, r.previous.observedAt);
    const disconnectedDelta = difference(r.current.disconnectedCount, r.previous.disconnectedCount);
    return {
      ...r,
      locationIdentity: identity(r.locationAlias, s.locationAlias),
      previousOffsetSeconds: difference(r.previous.observedAt, s.capturedAt),
      currentOffsetSeconds: difference(r.current.observedAt, s.capturedAt),
      elapsedSeconds: elapsed,
      intervalOrder: order(elapsed),
      connectedDelta: difference(r.current.connectedCount, r.previous.connectedCount),
      disconnectedDelta,
      disconnectedComparison: disconnectedDelta === null ? "unknown" : disconnectedDelta > 0 ? "higher" : disconnectedDelta < 0 ? "lower" : "equal",
      matchedEventIndexes: [], unresolvedEventIndexes: [], eventPresence: "unknown",
    };
  });
  const events: EventFinding[] = [...s.events.records].sort((a, b) => compare(a.alias, b.alias)).map(r => ({
    ...r,
    locationIdentity: identity(r.locationAlias, s.locationAlias),
    occurredOffsetSeconds: difference(r.occurredAt, s.capturedAt),
    matchedIntervalIndexes: [], unresolvedIntervalIndexes: [], association: "unknown",
  }));
  for (const [i, row] of intervals.entries()) for (const [j, eventRow] of events.entries()) {
    const relation = classify(row, eventRow);
    if (relation === "match") {
      row.matchedEventIndexes.push(j); eventRow.matchedIntervalIndexes.push(i);
    } else if (relation === "unresolved") {
      row.unresolvedEventIndexes.push(j); eventRow.unresolvedIntervalIndexes.push(i);
    }
  }
  for (const row of intervals) {
    row.eventPresence = row.matchedEventIndexes.length ? "observed_match"
      : s.events.state === "complete" && row.unresolvedEventIndexes.length === 0 ? "no_match_in_supplied_selection" : "unknown";
  }
  for (const row of events) {
    row.association = row.matchedIntervalIndexes.length ? "matches"
      : row.locationIdentity === "mismatch" || (s.intervals.state === "complete" && row.unresolvedIntervalIndexes.length === 0)
        ? "does_not_match" : "unknown";
  }
  const matchedEvents = events.filter(r => r.association === "matches").length;
  const nonmatchingEvents = events.filter(r => r.association === "does_not_match").length;
  const determinateEvents = matchedEvents + nonmatchingEvents;
  const matchedPairs = intervals.reduce((sum, r) => sum + r.matchedEventIndexes.length, 0);
  const unresolvedPairs = intervals.reduce((sum, r) => sum + r.unresolvedEventIndexes.length, 0);
  return {
    scopeAlias: s.scopeAlias, locationAlias: s.locationAlias, capturedAt: s.capturedAt, basis: s.basis,
    intervals: { state: s.intervals.state, records: intervals },
    events: { state: s.events.state, records: events },
    summary: {
      intervals: intervals.length,
      knownConnectedDeltas: intervals.filter(r => r.connectedDelta !== null).length,
      knownDisconnectedDeltas: intervals.filter(r => r.disconnectedDelta !== null).length,
      higherDisconnectedPairs: intervals.filter(r => r.disconnectedComparison === "higher").length,
      equalDisconnectedPairs: intervals.filter(r => r.disconnectedComparison === "equal").length,
      lowerDisconnectedPairs: intervals.filter(r => r.disconnectedComparison === "lower").length,
      unknownDisconnectedPairs: intervals.filter(r => r.disconnectedComparison === "unknown").length,
      forwardIntervals: intervals.filter(r => r.intervalOrder === "forward").length,
      sameTimeIntervals: intervals.filter(r => r.intervalOrder === "same_time").length,
      reversedIntervals: intervals.filter(r => r.intervalOrder === "reversed").length,
      unknownTimeIntervals: intervals.filter(r => r.intervalOrder === "unknown").length,
      events: events.length, matchedEvents, nonmatchingEvents,
      unknownEvents: events.length - determinateEvents, determinateEvents,
      matchedPairs, nonmatchingPairs: intervals.length * events.length - matchedPairs - unresolvedPairs, unresolvedPairs,
    },
    associationSharePercent: determinateEvents ? pct(matchedEvents, determinateEvents) : null,
    associationCoverage: events.length ? determinateEvents / events.length : null,
    dataQuality: s.intervals.state === "unavailable" && s.events.state === "unavailable" ? "unavailable"
      : intervalGap(s) || eventGap(s) ? "partial" : "complete",
  };
}

export const FleetIntervalEventAssociationFindings = findingsShape.superRefine((f, ctx) => {
  const parsed = FleetIntervalEventAssociationInput.safeParse({
    scopeAlias: f.scopeAlias, locationAlias: f.locationAlias, capturedAt: f.capturedAt, basis: f.basis,
    intervals: { state: f.intervals.state, records: f.intervals.records.map(({ alias, locationAlias, previous, current }) =>
      ({ alias, locationAlias, previous, current })) },
    events: { state: f.events.state, records: f.events.records.map(({ alias, locationAlias, occurredAt, reportedType, deviceAlias }) =>
      ({ alias, locationAlias, occurredAt, reportedType, deviceAlias })) },
  });
  if (!parsed.success || JSON.stringify(f) !== JSON.stringify(derive(parsed.data))) {
    ctx.addIssue({ code: "custom", message: "Findings must retain canonical observations and exact identities, temporal order, count differences, reciprocal witnesses, totals, share, coverage and quality" });
  }
});

export function assessFleetIntervalEventAssociation(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const s = FleetIntervalEventAssociationInput.parse(raw);
  const findings = FleetIntervalEventAssociationFindings.parse(derive(s));
  if (findings.associationSharePercent === null) return { kind: "not_scored", reason: "insufficient_evidence", findings };
  const partial = findings.dataQuality !== "complete";
  const coverage = findings.associationCoverage!;
  return snapshotReport({
    tool: TOOL,
    scope: { scope: s.scopeAlias, location: s.locationAlias, captured_at: s.capturedAt,
      source: "supplied fleet intervals and WARP event observations" },
    decision: {
      verdict: partial ? "partial_fleet_interval_association" : "observed_fleet_interval_association",
      headline: findings.summary.matchedEvents + " / " + findings.summary.determinateEvents
        + " determinate supplied WARP events match a supplied interval at the focal location.",
      score: findings.associationSharePercent,
      score_semantics: "Events with an observed focal-location interval association / determinate supplied events (%). A descriptive association share, not connectivity, disconnection frequency, health, incident cause or failure probability.",
      confidence: coverage,
      counts: { intervals: findings.summary.intervals, events: findings.summary.events, matched: findings.summary.matchedEvents,
        nonmatching: findings.summary.nonmatchingEvents, unknown: findings.summary.unknownEvents, determinate: findings.summary.determinateEvents },
      rationale: [
        "Exact location identities and explicitly supplied inclusive interval bounds establish association. A known incompatible location or a known time outside a valid interval excludes that pair even when another component is unknown.",
        "Known positive witnesses survive partial selections. No-match aggregation requires a complete supplied interval selection without unresolved candidates, except that a known different event location is already incompatible with the focus.",
        "Confidence is determinate / supplied event rows, not calibrated certainty. Count differences, event labels and device metadata remain independent of temporal association and cannot establish cause.",
      ],
    },
    sources: [
      { source: "supplied_fleet_intervals", status: intervalGap(s) ? "degraded" : "ok", records: s.intervals.records.length },
      { source: "supplied_warp_event_selection", status: eventGap(s) ? "degraded" : "ok", records: s.events.records.length },
    ],
    degraded: partial ? [{
      source: s.basis, code: "partial_data",
      reason: "Incomplete selections, unknown or different locations, missing counts or metadata, reversed or missing interval times and future timestamps remain visible.",
      impact: "The share describes determinate supplied associations only. Numerical coverage does not certify complete context or observed connectivity.",
      confidence_penalty: 1 - coverage,
    }] : [],
    affected: [],
    impact: "Supplied count-pair and interval-association evidence only. No reachability, network degradation, tunnel health, WARP-triggered failure, bottleneck, remediation need or financial impact is established.",
    skillPath: "packages/cloudflare/src/tools/tl_connectivity_investigation/MIGRATION.md",
    rules: [
      "Supply at most eight explicit fleet intervals and eight WARP events. Unique row aliases have independent namespaces in the two collections; all rows and reciprocal witnesses are retained.",
      "The caller supplies each previous/current pairing. The analyzer does not infer adjacent samples, merge intervals, resample counts, select a region by substring or assign a cause.",
      "Time membership uses only the supplied closed interval from previous.observedAt to current.observedAt. Both borders and a same-time point are included; reversed or missing bounds remain unresolved unless a known incompatible location excludes the pair.",
      "Connected and disconnected deltas compare the two known numeric fields independently of identities and temporal validity. A higher current count is not proof of a valid temporal increase or a connectivity incident.",
      "Complete describes only the supplied selection. No-match evidence cannot establish provider-wide absence, retention, completed paging, authorization or event delivery.",
      "Known timestamps retain signed capture offsets, including future values. Future observations remain comparable and make contextual quality partial; no hidden freshness or wall-clock filter is applied.",
      "Full typed observations and counts survive an unscored result. Empty, partial, unavailable and unresolved selections remain distinct; a missing denominator never becomes a zero score.",
      "Use consistently normalized, non-sensitive aliases. No raw hosts, network addresses, URLs, traffic payloads or credentials have dedicated input fields; syntax does not certify provenance or anonymization.",
      "No provider request, credential loading, file read, persistence, endpoint probe, network scan, rule change, executable action or remediation occurs.",
    ],
    findings,
  }, now);
}
