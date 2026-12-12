import { describe, it, expect } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import {
  TOOL, FleetIntervalEventAssociationInput, FleetIntervalEventAssociationFindings,
  assessFleetIntervalEventAssociation,
} from "./snapshot.js";

const now = () => new Date("2026-01-01T00:00:00Z");
const context = () => ({
  scopeAlias: "scope", locationAlias: "loc", capturedAt: 1000,
  basis: "supplied_fleet_interval_change_events",
});
const base = () => FleetIntervalEventAssociationInput.parse({
  ...context(),
  intervals: { state: "complete", records: [
    { alias: "b", locationAlias: "loc",
      previous: { observedAt: 200, connectedCount: 8, disconnectedCount: 4 },
      current: { observedAt: 300, connectedCount: 8, disconnectedCount: 4 } },
    { alias: "a", locationAlias: "loc",
      previous: { observedAt: 100, connectedCount: 10, disconnectedCount: 2 },
      current: { observedAt: 200, connectedCount: 8, disconnectedCount: 4 } },
  ] },
  events: { state: "complete", records: [
    { alias: "f", locationAlias: "loc", occurredAt: 400, reportedType: "connected", deviceAlias: "dev_f" },
    { alias: "d", locationAlias: "other", occurredAt: null, reportedType: "other", deviceAlias: "dev_d" },
    { alias: "b", locationAlias: "loc", occurredAt: 200, reportedType: "disconnected", deviceAlias: "dev_b" },
    { alias: "e", locationAlias: null, occurredAt: 250, reportedType: "unknown", deviceAlias: null },
    { alias: "c", locationAlias: "loc", occurredAt: 300, reportedType: "reauth", deviceAlias: "dev_c" },
    { alias: "a", locationAlias: "loc", occurredAt: 100, reportedType: "connected", deviceAlias: "dev_a" },
  ] },
});
// Complete handwritten oracle: the shared boundary at 200 belongs to both
// explicitly supplied closed intervals. Foreign d excludes despite unknown time.
const expected = () => ({
  ...context(),
  intervals: { state: "complete", records: [
    { alias: "a", locationAlias: "loc",
      previous: { observedAt: 100, connectedCount: 10, disconnectedCount: 2 },
      current: { observedAt: 200, connectedCount: 8, disconnectedCount: 4 },
      locationIdentity: "matched", previousOffsetSeconds: -900, currentOffsetSeconds: -800,
      elapsedSeconds: 100, intervalOrder: "forward", connectedDelta: -2, disconnectedDelta: 2,
      disconnectedComparison: "higher", matchedEventIndexes: [0, 1], unresolvedEventIndexes: [],
      eventPresence: "observed_match" },
    { alias: "b", locationAlias: "loc",
      previous: { observedAt: 200, connectedCount: 8, disconnectedCount: 4 },
      current: { observedAt: 300, connectedCount: 8, disconnectedCount: 4 },
      locationIdentity: "matched", previousOffsetSeconds: -800, currentOffsetSeconds: -700,
      elapsedSeconds: 100, intervalOrder: "forward", connectedDelta: 0, disconnectedDelta: 0,
      disconnectedComparison: "equal", matchedEventIndexes: [1, 2], unresolvedEventIndexes: [4],
      eventPresence: "observed_match" },
  ] },
  events: { state: "complete", records: [
    { alias: "a", locationAlias: "loc", occurredAt: 100, reportedType: "connected", deviceAlias: "dev_a",
      locationIdentity: "matched", occurredOffsetSeconds: -900, matchedIntervalIndexes: [0], unresolvedIntervalIndexes: [], association: "matches" },
    { alias: "b", locationAlias: "loc", occurredAt: 200, reportedType: "disconnected", deviceAlias: "dev_b",
      locationIdentity: "matched", occurredOffsetSeconds: -800, matchedIntervalIndexes: [0, 1], unresolvedIntervalIndexes: [], association: "matches" },
    { alias: "c", locationAlias: "loc", occurredAt: 300, reportedType: "reauth", deviceAlias: "dev_c",
      locationIdentity: "matched", occurredOffsetSeconds: -700, matchedIntervalIndexes: [1], unresolvedIntervalIndexes: [], association: "matches" },
    { alias: "d", locationAlias: "other", occurredAt: null, reportedType: "other", deviceAlias: "dev_d",
      locationIdentity: "mismatch", occurredOffsetSeconds: null, matchedIntervalIndexes: [], unresolvedIntervalIndexes: [], association: "does_not_match" },
    { alias: "e", locationAlias: null, occurredAt: 250, reportedType: "unknown", deviceAlias: null,
      locationIdentity: "unknown", occurredOffsetSeconds: -750, matchedIntervalIndexes: [], unresolvedIntervalIndexes: [1], association: "unknown" },
    { alias: "f", locationAlias: "loc", occurredAt: 400, reportedType: "connected", deviceAlias: "dev_f",
      locationIdentity: "matched", occurredOffsetSeconds: -600, matchedIntervalIndexes: [], unresolvedIntervalIndexes: [], association: "does_not_match" },
  ] },
  summary: {
    intervals: 2, knownConnectedDeltas: 2, knownDisconnectedDeltas: 2,
    higherDisconnectedPairs: 1, equalDisconnectedPairs: 1, lowerDisconnectedPairs: 0, unknownDisconnectedPairs: 0,
    forwardIntervals: 2, sameTimeIntervals: 0, reversedIntervals: 0, unknownTimeIntervals: 0,
    events: 6, matchedEvents: 3, nonmatchingEvents: 2, unknownEvents: 1, determinateEvents: 5,
    matchedPairs: 4, nonmatchingPairs: 7, unresolvedPairs: 1,
  },
  associationSharePercent: 60, associationCoverage: 5 / 6, dataQuality: "partial",
});
const expectedUnscored = () => ({
  ...context(),
  intervals: { state: "complete", records: [
    { alias: "a", locationAlias: "loc",
      previous: { observedAt: 100, connectedCount: 10, disconnectedCount: 2 },
      current: { observedAt: 200, connectedCount: 8, disconnectedCount: 4 },
      locationIdentity: "matched", previousOffsetSeconds: -900, currentOffsetSeconds: -800,
      elapsedSeconds: 100, intervalOrder: "forward", connectedDelta: -2, disconnectedDelta: 2,
      disconnectedComparison: "higher", matchedEventIndexes: [], unresolvedEventIndexes: [],
      eventPresence: "no_match_in_supplied_selection" },
    { alias: "b", locationAlias: "loc",
      previous: { observedAt: 200, connectedCount: 8, disconnectedCount: 4 },
      current: { observedAt: 300, connectedCount: 8, disconnectedCount: 4 },
      locationIdentity: "matched", previousOffsetSeconds: -800, currentOffsetSeconds: -700,
      elapsedSeconds: 100, intervalOrder: "forward", connectedDelta: 0, disconnectedDelta: 0,
      disconnectedComparison: "equal", matchedEventIndexes: [], unresolvedEventIndexes: [0],
      eventPresence: "unknown" },
  ] },
  events: { state: "complete", records: [
    { alias: "e", locationAlias: null, occurredAt: 250, reportedType: "unknown", deviceAlias: null,
      locationIdentity: "unknown", occurredOffsetSeconds: -750,
      matchedIntervalIndexes: [], unresolvedIntervalIndexes: [1], association: "unknown" },
  ] },
  summary: {
    intervals: 2, knownConnectedDeltas: 2, knownDisconnectedDeltas: 2,
    higherDisconnectedPairs: 1, equalDisconnectedPairs: 1, lowerDisconnectedPairs: 0, unknownDisconnectedPairs: 0,
    forwardIntervals: 2, sameTimeIntervals: 0, reversedIntervals: 0, unknownTimeIntervals: 0,
    events: 1, matchedEvents: 0, nonmatchingEvents: 0, unknownEvents: 1, determinateEvents: 0,
    matchedPairs: 0, nonmatchingPairs: 1, unresolvedPairs: 1,
  },
  associationSharePercent: null, associationCoverage: 0, dataQuality: "partial",
});
function single() {
  const s = base();
  s.intervals.records = [s.intervals.records[1]!];
  s.events.records = [s.events.records[5]!];
  return s;
}
function scored(raw: unknown = base()) {
  const r = assessFleetIntervalEventAssociation(raw, now);
  if (r.kind !== "validated_candidate") throw Error("Expected determinate supplied event associations");
  const checked = prepareQualifiedEnvelope(TOOL, r.envelope, FleetIntervalEventAssociationFindings);
  if (!checked.ok) throw Error(checked.reason);
  expect(checked.envelope).toEqual(r.envelope);
  return r.envelope;
}
function unscored(raw: unknown) {
  const r = assessFleetIntervalEventAssociation(raw, now);
  if (r.kind !== "not_scored") throw Error("Expected absent association denominator");
  expect(FleetIntervalEventAssociationFindings.safeParse(r.findings).success).toBe(true);
  return r;
}
function findings(raw: unknown) {
  const r = assessFleetIntervalEventAssociation(raw, now);
  return r.kind === "validated_candidate" ? r.envelope.findings : r.findings;
}

describe(TOOL, () => {
  it("matches the complete handwritten oracle with shared-border and reciprocal witnesses", () => {
    const e = scored();
    expect(e.findings).toEqual(expected());
    expect(e.decision).toMatchObject({ score: 60, confidence: 5 / 6, verdict: "partial_fleet_interval_association" });
    expect(e.impact.affected_resources).toEqual([]);
    expect(e.impact.blast_radius.operational_impact_known).toBe(false);
    expect(e.next_actions).toEqual([]);
    expect(e.memory.persisted).toBe(false);
    expect(e.onset.detected).toBe(false);
  });

  it("retains the complete handwritten unscored observations, independent deltas and all unknown witnesses", () => {
    const s = base();
    s.events.records = s.events.records.filter(e => e.alias === "e");
    expect(unscored(s)).toEqual({ kind: "not_scored", reason: "insufficient_evidence", findings: expectedUnscored() });
  });

  it.each([
    [99, "does_not_match", 0], [100, "matches", 100],
    [200, "matches", 100], [201, "does_not_match", 0],
  ])("uses the supplied closed interval for event time %s", (at, association, score) => {
    const s = single(); s.events.records[0]!.occurredAt = at as number;
    const e = scored(s);
    expect(e.findings.events.records[0]!.association).toBe(association);
    expect(e.decision).toMatchObject({ score, confidence: 1 });
    expect(e.findings.intervals.records[0]!.matchedEventIndexes).toEqual(score ? [0] : []);
    expect(e.findings.events.records[0]!.matchedIntervalIndexes).toEqual(score ? [0] : []);
    expect(e.findings.dataQuality).toBe("complete");
  });

  it("accepts a same-time point without inventing a positive elapsed duration", () => {
    const s = single();
    s.intervals.records[0]!.previous.observedAt = 200;
    s.events.records[0]!.occurredAt = 200;
    const e = scored(s);
    expect(e.findings.intervals.records[0]).toMatchObject({
      elapsedSeconds: 0, intervalOrder: "same_time", disconnectedDelta: 2, disconnectedComparison: "higher",
      matchedEventIndexes: [0],
    });
    expect(e.findings.summary).toMatchObject({ sameTimeIntervals: 1, forwardIntervals: 0 });
    expect(e.findings.dataQuality).toBe("complete");
    expect(e.decision.score).toBe(100);
  });

  it("retains reversed interval times and known count differences without temporal membership", () => {
    const s = single(); const i = s.intervals.records[0]!;
    i.previous.observedAt = 200; i.current.observedAt = 100;
    s.events.records[0]!.occurredAt = 150;
    const r = unscored(s);
    expect(r.findings.intervals.records[0]).toMatchObject({
      previousOffsetSeconds: -800, currentOffsetSeconds: -900, elapsedSeconds: -100, intervalOrder: "reversed",
      connectedDelta: -2, disconnectedDelta: 2, disconnectedComparison: "higher",
      matchedEventIndexes: [], unresolvedEventIndexes: [0],
    });
    expect(r.findings.summary).toMatchObject({ reversedIntervals: 1, higherDisconnectedPairs: 1, unresolvedPairs: 1 });
    expect(r.findings.events.records[0]!.unresolvedIntervalIndexes).toEqual([0]);
    expect(r.findings.dataQuality).toBe("partial");
  });

  it.each(["previous", "current"] as const)("does not infer an interval from only its %s counterpart", missing => {
    const s = single(); s.intervals.records[0]![missing].observedAt = null;
    s.events.records[0]!.occurredAt = 1;
    const r = unscored(s);
    expect(r.findings.intervals.records[0]).toMatchObject({
      elapsedSeconds: null, intervalOrder: "unknown", connectedDelta: -2, disconnectedDelta: 2,
      disconnectedComparison: "higher", unresolvedEventIndexes: [0],
    });
    expect(r.findings.events.records[0]!.association).toBe("unknown");
  });

  it.each([
    ["other", null, null, null, null, "does_not_match"],
    [null, "other", null, null, null, "does_not_match"],
    [null, null, 100, 200, 99, "does_not_match"],
    ["loc", null, 100, 200, 201, "does_not_match"],
    ["loc", null, 100, 200, 150, "unknown"],
    [null, "loc", 100, 200, 150, "unknown"],
    ["loc", "loc", 100, 200, null, "unknown"],
    [null, null, 200, 100, 1, "unknown"],
    ["LOC", "loc", null, null, null, "does_not_match"],
  ])("keeps independent known exclusions for interval location=%s event location=%s and times=%s/%s/%s",
    (intervalLocation, eventLocation, start, end, at, association) => {
      const s = single(); const i = s.intervals.records[0]!; const e = s.events.records[0]!;
      i.locationAlias = intervalLocation as string | null; e.locationAlias = eventLocation as string | null;
      i.previous.observedAt = start as number | null; i.current.observedAt = end as number | null; e.occurredAt = at as number | null;
      const f = findings(s);
      expect(f.events.records[0]!.association).toBe(association);
      expect(f.intervals.records[0]!.unresolvedEventIndexes).toEqual(association === "unknown" ? [0] : []);
      expect(f.events.records[0]!.unresolvedIntervalIndexes).toEqual(association === "unknown" ? [0] : []);
      expect(f.intervals.records[0]).toMatchObject({ connectedDelta: -2, disconnectedDelta: 2, disconnectedComparison: "higher" });
      expect(f.associationSharePercent).toBe(association === "unknown" ? null : 0);
    });

  it("retains positive and unresolved witnesses together under partial selections", () => {
    const s = base(); s.intervals.state = "partial"; s.events.state = "partial";
    const e = scored(s);
    expect(e.findings.events.records[1]).toMatchObject({ matchedIntervalIndexes: [0, 1], association: "matches" });
    expect(e.findings.events.records[4]).toMatchObject({ unresolvedIntervalIndexes: [1], association: "unknown" });
    expect(e.findings.events.records[5]!.association).toBe("unknown");
    expect(e.findings.intervals.records[1]).toMatchObject({ matchedEventIndexes: [1, 2], unresolvedEventIndexes: [4], eventPresence: "observed_match" });
    expect(e.findings.summary).toMatchObject({ matchedEvents: 3, nonmatchingEvents: 1, unknownEvents: 2 });
    expect(e.decision).toMatchObject({ score: 75, confidence: 4 / 6 });
  });

  it("does not claim event absence for an incomplete event selection", () => {
    const s = single(); s.events.state = "partial"; s.events.records[0]!.occurredAt = 300;
    const e = scored(s);
    expect(e.findings.intervals.records[0]).toMatchObject({ matchedEventIndexes: [], unresolvedEventIndexes: [], eventPresence: "unknown" });
    expect(e.findings.events.records[0]!.association).toBe("does_not_match");
    expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
    expect(e.findings.dataQuality).toBe("partial");
  });

  it.each(["complete", "partial", "unavailable"] as const)("distinguishes an empty %s interval selection", state => {
    const s = single(); s.intervals = { state, records: [] };
    const f = findings(s);
    expect(f.intervals).toEqual({ state, records: [] });
    expect(f.events.records[0]!.association).toBe(state === "complete" ? "does_not_match" : "unknown");
    expect(f.associationSharePercent).toBe(state === "complete" ? 0 : null);
    expect(f.associationCoverage).toBe(state === "complete" ? 1 : 0);
    expect(f.summary).toMatchObject({ matchedPairs: 0, nonmatchingPairs: 0, unresolvedPairs: 0 });
  });

  it.each(["complete", "partial", "unavailable"] as const)("retains count pairs with an empty %s event selection", state => {
    const s = base(); s.events = { state, records: [] };
    const f = unscored(s).findings;
    expect(f.events).toEqual({ state, records: [] });
    expect(f.intervals.records.map(i => i.disconnectedDelta)).toEqual([2, 0]);
    expect(f.intervals.records.map(i => i.eventPresence)).toEqual(Array(2).fill(state === "complete" ? "no_match_in_supplied_selection" : "unknown"));
    expect(f.associationSharePercent).toBeNull();
    expect(f.associationCoverage).toBeNull();
  });

  it("keeps a known different event location excluded when all intervals are unavailable", () => {
    const s = single(); s.intervals = { state: "unavailable", records: [] };
    s.events.records[0]!.locationAlias = "other"; s.events.records[0]!.occurredAt = null;
    const e = scored(s);
    expect(e.findings.events.records[0]).toMatchObject({ locationIdentity: "mismatch", occurredOffsetSeconds: null, association: "does_not_match" });
    expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
    expect(e.findings.dataQuality).toBe("partial");
  });

  it("keeps a complete empty interval domain distinct even when event metadata is unknown", () => {
    const s = single(); s.intervals.records = [];
    Object.assign(s.events.records[0]!, { locationAlias: null, occurredAt: null, reportedType: "unknown", deviceAlias: null });
    const e = scored(s);
    expect(e.findings.events.records[0]).toMatchObject({ locationIdentity: "unknown", association: "does_not_match", unresolvedIntervalIndexes: [] });
    expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
    expect(e.findings.dataQuality).toBe("partial");
  });

  it("distinguishes complete empty evidence from two unavailable sources without fabricating a score", () => {
    const s = single(); s.intervals.records = []; s.events.records = [];
    expect(unscored(s).findings).toMatchObject({ dataQuality: "complete", associationSharePercent: null, associationCoverage: null });
    s.intervals.state = "unavailable"; s.events.state = "unavailable";
    expect(unscored(s).findings).toMatchObject({ dataQuality: "unavailable", associationSharePercent: null, associationCoverage: null });
  });

  it("keeps count gaps and numeric differences independent from a known event association", () => {
    for (const side of ["previous", "current"] as const) for (const key of ["connectedCount", "disconnectedCount"] as const) {
      const s = single(); s.intervals.records[0]![side][key] = null;
      const e = scored(s);
      expect(e.decision).toMatchObject({ score: 100, confidence: 1 });
      expect(e.findings.intervals.records[0]!.connectedDelta).toBe(key === "connectedCount" ? null : -2);
      expect(e.findings.intervals.records[0]!.disconnectedDelta).toBe(key === "disconnectedCount" ? null : 2);
      expect(e.findings.dataQuality).toBe("partial");
    }
  });

  it("preserves both count extremes and lower numeric comparisons without applying a spike threshold", () => {
    const s = single(); const i = s.intervals.records[0]!;
    i.previous.connectedCount = 0; i.current.connectedCount = 1_000_000_000;
    i.previous.disconnectedCount = 1_000_000_000; i.current.disconnectedCount = 0;
    const e = scored(s);
    expect(e.findings.intervals.records[0]).toMatchObject({
      connectedDelta: 1_000_000_000, disconnectedDelta: -1_000_000_000, disconnectedComparison: "lower",
    });
    expect(e.findings.summary).toMatchObject({ lowerDisconnectedPairs: 1, higherDisconnectedPairs: 0 });
    expect(e.decision.score).toBe(100);
  });

  it("retains future evidence in otherwise determinate associations and degrades only context", () => {
    const s = single(); s.capturedAt = 100;
    s.intervals.records[0]!.previous.observedAt = 110; s.intervals.records[0]!.current.observedAt = 120;
    s.events.records[0]!.occurredAt = 115;
    const e = scored(s);
    expect(e.findings.intervals.records[0]).toMatchObject({ previousOffsetSeconds: 10, currentOffsetSeconds: 20, elapsedSeconds: 10 });
    expect(e.findings.events.records[0]).toMatchObject({ occurredOffsetSeconds: 15, association: "matches" });
    expect(e.decision).toMatchObject({ score: 100, confidence: 1 });
    expect(e.findings.dataQuality).toBe("partial");
    expect(e.degraded[0]!.confidence_penalty).toBe(0);
  });

  it("does not use event labels or device metadata to supply or erase temporal membership", () => {
    for (const reportedType of ["connected", "disconnected", "reauth", "other", "unknown"] as const) {
      const s = single(); s.events.records[0]!.reportedType = reportedType;
      const e = scored(s);
      expect(e.decision.score).toBe(100);
      expect(e.findings.dataQuality).toBe(reportedType === "unknown" ? "partial" : "complete");
    }
    const s = single(); s.events.records[0]!.deviceAlias = null;
    const e = scored(s);
    expect(e.findings.events.records[0]).toMatchObject({ deviceAlias: null, association: "matches" });
    expect(e.findings.dataQuality).toBe("partial");
  });

  it("counts an event once while retaining every explicit duplicate-time interval witness", () => {
    const s = single();
    s.intervals.records.push({ ...structuredClone(s.intervals.records[0]!), alias: "second" });
    const e = scored(s);
    expect(e.findings.events.records[0]!.matchedIntervalIndexes).toEqual([0, 1]);
    expect(e.findings.summary).toMatchObject({ intervals: 2, events: 1, matchedEvents: 1, matchedPairs: 2 });
    expect(e.decision.score).toBe(100);
  });

  it("sorts ASCII aliases, keeps namespaces independent, avoids mutation and ignores the report clock for analysis", () => {
    const s = base(); const before = JSON.stringify(s); const e = scored(s);
    expect(scored({ ...s, intervals: { ...s.intervals, records: [...s.intervals.records].reverse() },
      events: { ...s.events, records: [...s.events.records].reverse() } })).toEqual(e);
    expect(JSON.stringify(s)).toBe(before);
    const later = assessFleetIntervalEventAssociation(s, () => new Date("2027-01-01T00:00:00Z"));
    if (later.kind !== "validated_candidate") throw Error("Expected scored association");
    expect(later.envelope.findings).toEqual(e.findings);
    expect(later.envelope.decision).toEqual(e.decision);
    const ordered = single();
    ordered.intervals.records = ["a", "A", "_", "0"].map(alias => ({ ...structuredClone(ordered.intervals.records[0]!), alias }));
    ordered.events.records[0]!.alias = "A";
    expect(scored(ordered).findings.intervals.records.map(i => i.alias)).toEqual(["0", "A", "_", "a"]);
  });

  it("rejects duplicate aliases, contradictory unavailable selections and excessive collections", () => {
    const s = single();
    for (const input of [
      { ...s, intervals: { ...s.intervals, records: [s.intervals.records[0], s.intervals.records[0]] } },
      { ...s, events: { ...s.events, records: [s.events.records[0], s.events.records[0]] } },
      { ...s, intervals: { ...s.intervals, state: "unavailable" } },
      { ...s, events: { ...s.events, state: "unavailable" } },
      { ...s, intervals: { ...s.intervals, records: Array.from({ length: 9 }, (_, n) => ({ ...s.intervals.records[0], alias: "i" + n })) } },
      { ...s, events: { ...s.events, records: Array.from({ length: 9 }, (_, n) => ({ ...s.events.records[0], alias: "e" + n })) } },
    ]) expect(FleetIntervalEventAssociationInput.safeParse(input).success).toBe(false);
  });

  it("rejects extra fields at each boundary and requires all source and observation fields", () => {
    const s = single();
    for (const input of [
      { ...s, rawHost: "unaccepted" },
      { ...s, intervals: { ...s.intervals, payload: "unaccepted" } },
      { ...s, events: { ...s.events, payload: "unaccepted" } },
      { ...s, intervals: { ...s.intervals, records: [{ ...s.intervals.records[0], targetAddress: "unaccepted" }] } },
      { ...s, intervals: { ...s.intervals, records: [{ ...s.intervals.records[0], previous: { ...s.intervals.records[0]!.previous, raw: "unaccepted" } }] } },
      { ...s, intervals: { ...s.intervals, records: [{ ...s.intervals.records[0], current: { ...s.intervals.records[0]!.current, raw: "unaccepted" } }] } },
      { ...s, events: { ...s.events, records: [{ ...s.events.records[0], credential: "unaccepted" }] } },
      { ...s, basis: "inferred_connectivity" },
      { ...s, intervals: undefined }, { ...s, events: undefined },
      { ...s, intervals: { records: [] } }, { ...s, events: { state: "complete" } },
      { ...s, intervals: { ...s.intervals, records: [{ ...s.intervals.records[0], previous: undefined }] } },
      { ...s, events: { ...s.events, records: [{ ...s.events.records[0], deviceAlias: undefined }] } },
      { ...s, events: { ...s.events, records: [{ ...s.events.records[0], reportedType: "CONNECTED" }] } },
    ]) expect(FleetIntervalEventAssociationInput.safeParse(input).success).toBe(false);
  });

  it("enforces alias, timestamp, count and source-state domains without coercion", () => {
    for (const bad of ["", "x".repeat(49), "a.b", "a/b", "a b", "é", undefined]) {
      const s = single();
      for (const input of [
        { ...s, scopeAlias: bad }, { ...s, locationAlias: bad },
        { ...s, intervals: { ...s.intervals, records: [{ ...s.intervals.records[0], alias: bad }] } },
        { ...s, intervals: { ...s.intervals, records: [{ ...s.intervals.records[0], locationAlias: bad }] } },
        { ...s, events: { ...s.events, records: [{ ...s.events.records[0], alias: bad }] } },
        { ...s, events: { ...s.events, records: [{ ...s.events.records[0], locationAlias: bad }] } },
        { ...s, events: { ...s.events, records: [{ ...s.events.records[0], deviceAlias: bad }] } },
      ]) expect(FleetIntervalEventAssociationInput.safeParse(input).success).toBe(false);
    }
    for (const bad of [0, -1, 1.5, 4_102_444_801, Infinity, NaN, "1000", undefined]) {
      const s = single();
      expect(FleetIntervalEventAssociationInput.safeParse({ ...s, capturedAt: bad }).success).toBe(false);
      for (const side of ["previous", "current"] as const) {
        expect(FleetIntervalEventAssociationInput.safeParse({ ...s, intervals: { ...s.intervals, records: [
          { ...s.intervals.records[0], [side]: { ...s.intervals.records[0]![side], observedAt: bad } },
        ] } }).success).toBe(false);
      }
      expect(FleetIntervalEventAssociationInput.safeParse({ ...s, events: { ...s.events, records: [{ ...s.events.records[0], occurredAt: bad }] } }).success).toBe(false);
    }
    for (const bad of [-1, 1.5, 1_000_000_001, Infinity, NaN, "1", undefined]) {
      for (const side of ["previous", "current"] as const) for (const key of ["connectedCount", "disconnectedCount"] as const) {
        const s = single();
        expect(FleetIntervalEventAssociationInput.safeParse({ ...s, intervals: { ...s.intervals, records: [
          { ...s.intervals.records[0], [side]: { ...s.intervals.records[0]![side], [key]: bad } },
        ] } }).success).toBe(false);
      }
    }
    for (const key of ["intervals", "events"] as const) {
      const s = single();
      expect(FleetIntervalEventAssociationInput.safeParse({ ...s, [key]: { ...s[key], state: "missing" } }).success).toBe(false);
    }
  });

  it("rejects forged derived values, noncanonical order and asymmetric or duplicated witnesses", () => {
    const f = expected();
    for (const key of Object.keys(f.summary) as Array<keyof typeof f.summary>) {
      expect(FleetIntervalEventAssociationFindings.safeParse({ ...f, summary: { ...f.summary, [key]: f.summary[key] + 1 } }).success).toBe(false);
    }
    for (const input of [
      { ...f, associationSharePercent: 61 }, { ...f, associationCoverage: 1 }, { ...f, dataQuality: "complete" },
      { ...f, intervals: { ...f.intervals, records: [...f.intervals.records].reverse() } },
      { ...f, events: { ...f.events, records: [...f.events.records].reverse() } },
      { ...f, intervals: { ...f.intervals, records: [{ ...f.intervals.records[0], locationIdentity: "mismatch" }, f.intervals.records[1]] } },
      { ...f, intervals: { ...f.intervals, records: [{ ...f.intervals.records[0], previousOffsetSeconds: 100 }, f.intervals.records[1]] } },
      { ...f, intervals: { ...f.intervals, records: [{ ...f.intervals.records[0], currentOffsetSeconds: null }, f.intervals.records[1]] } },
      { ...f, intervals: { ...f.intervals, records: [{ ...f.intervals.records[0], elapsedSeconds: 0 }, f.intervals.records[1]] } },
      { ...f, intervals: { ...f.intervals, records: [{ ...f.intervals.records[0], intervalOrder: "same_time" }, f.intervals.records[1]] } },
      { ...f, intervals: { ...f.intervals, records: [{ ...f.intervals.records[0], connectedDelta: 2 }, f.intervals.records[1]] } },
      { ...f, intervals: { ...f.intervals, records: [{ ...f.intervals.records[0], disconnectedDelta: -2 }, f.intervals.records[1]] } },
      { ...f, intervals: { ...f.intervals, records: [{ ...f.intervals.records[0], disconnectedComparison: "lower" }, f.intervals.records[1]] } },
      { ...f, intervals: { ...f.intervals, records: [{ ...f.intervals.records[0], matchedEventIndexes: [0, 0, 1] }, f.intervals.records[1]] } },
      { ...f, intervals: { ...f.intervals, records: [f.intervals.records[0], { ...f.intervals.records[1], unresolvedEventIndexes: [] }] } },
      { ...f, intervals: { ...f.intervals, records: [{ ...f.intervals.records[0], eventPresence: "unknown" }, f.intervals.records[1]] } },
      { ...f, events: { ...f.events, records: [{ ...f.events.records[0], matchedIntervalIndexes: [] }, ...f.events.records.slice(1)] } },
      { ...f, events: { ...f.events, records: [{ ...f.events.records[0], occurredOffsetSeconds: null }, ...f.events.records.slice(1)] } },
      { ...f, events: { ...f.events, records: [{ ...f.events.records[0], association: "unknown" }, ...f.events.records.slice(1)] } },
      { ...f, intervals: { ...f.intervals, state: "unavailable" } },
      { ...f, unexpected: true },
      { ...f, events: { ...f.events, records: [{ ...f.events.records[0], raw: "unaccepted" }, ...f.events.records.slice(1)] } },
    ]) expect(FleetIntervalEventAssociationFindings.safeParse(input).success).toBe(false);
  });

  it("retains the entire 8-by-8 domain at numeric, alias and timestamp limits within the canonical cap", () => {
    const id = (prefix: string, n: number) => (prefix + String(n).padStart(2, "0")).padEnd(48, "x");
    const max = 4_102_444_800;
    const denseInput = FleetIntervalEventAssociationInput.parse({
      scopeAlias: "s".repeat(48), locationAlias: "l".repeat(48), capturedAt: 1,
      basis: "supplied_fleet_interval_change_events",
      intervals: { state: "complete", records: Array.from({ length: 8 }, (_, i) => ({
        alias: id("interval", i), locationAlias: "l".repeat(48),
        previous: { observedAt: 1, connectedCount: 1_000_000_000, disconnectedCount: 0 },
        current: { observedAt: max, connectedCount: 0, disconnectedCount: 1_000_000_000 },
      })) },
      events: { state: "complete", records: Array.from({ length: 8 }, (_, i) => ({
        alias: id("event", i), locationAlias: "l".repeat(48), occurredAt: max,
        reportedType: "disconnected", deviceAlias: id("device", i),
      })) },
    });
    const dense = scored(denseInput);
    expect(dense.findings.intervals.records.every(r => r.matchedEventIndexes.length === 8)).toBe(true);
    expect(dense.findings.events.records.every(r => r.matchedIntervalIndexes.length === 8)).toBe(true);
    expect(dense.findings.summary).toMatchObject({ matchedPairs: 64, nonmatchingPairs: 0, unresolvedPairs: 0, higherDisconnectedPairs: 8 });
    expect(dense.decision).toMatchObject({ score: 100, confidence: 1 });
    expect(dense.findings.intervals.records[0]).toMatchObject({
      previousOffsetSeconds: 0, currentOffsetSeconds: 4_102_444_799, elapsedSeconds: 4_102_444_799,
      connectedDelta: -1_000_000_000, disconnectedDelta: 1_000_000_000,
    });
    const pastInput = structuredClone(denseInput); pastInput.capturedAt = max;
    for (const e of pastInput.events.records) e.occurredAt = 1;
    const pastDense = scored(pastInput);
    expect(pastDense.findings.intervals.records[0]!.previousOffsetSeconds).toBe(-4_102_444_799);
    expect(pastDense.findings.events.records[0]!.occurredOffsetSeconds).toBe(-4_102_444_799);
    expect(pastDense.findings.dataQuality).toBe("complete");

    const sparseInput = structuredClone(denseInput);
    sparseInput.intervals.records.forEach((r, i) => { r.locationAlias = id("elsewhere", i); });
    const sparse = scored(sparseInput);
    expect(sparse.findings.summary).toMatchObject({ matchedPairs: 0, nonmatchingPairs: 64, unresolvedPairs: 0, higherDisconnectedPairs: 8 });
    expect(sparse.decision).toMatchObject({ score: 0, confidence: 1 });

    const mixedInput = structuredClone(denseInput); mixedInput.intervals.state = "partial"; mixedInput.events.state = "partial";
    mixedInput.intervals.records[1]!.locationAlias = null;
    mixedInput.intervals.records[2]!.locationAlias = id("elsewhere", 2);
    mixedInput.intervals.records[2]!.previous.observedAt = null;
    mixedInput.intervals.records[2]!.current.observedAt = null;
    mixedInput.intervals.records[3]!.previous.observedAt = max; mixedInput.intervals.records[3]!.current.observedAt = 1;
    mixedInput.intervals.records[4]!.previous.observedAt = max;
    mixedInput.intervals.records[5]!.previous.observedAt = null;
    mixedInput.intervals.records[6]!.previous.disconnectedCount = null;
    mixedInput.intervals.records[7]!.previous.observedAt = max;
    mixedInput.intervals.records[7]!.previous.disconnectedCount = 1_000_000_000;
    mixedInput.intervals.records[7]!.current.disconnectedCount = 0;
    mixedInput.intervals.records[7]!.previous.connectedCount = 0;
    mixedInput.intervals.records[7]!.current.connectedCount = 1_000_000_000;
    mixedInput.events.records[1]!.locationAlias = null;
    mixedInput.events.records[2]!.locationAlias = id("elsewhere", 2); mixedInput.events.records[2]!.occurredAt = null;
    mixedInput.events.records[3]!.occurredAt = null;
    mixedInput.events.records[4]!.occurredAt = 1;
    mixedInput.events.records[5]!.locationAlias = null; mixedInput.events.records[5]!.occurredAt = 1;
    mixedInput.events.records[6]!.reportedType = "unknown"; mixedInput.events.records[6]!.deviceAlias = null;
    mixedInput.events.records[7]!.reportedType = "other";
    const mixed = scored(mixedInput);
    expect(mixed.findings.summary).toMatchObject({
      matchedEvents: 4, nonmatchingEvents: 1, unknownEvents: 3, determinateEvents: 5,
      matchedPairs: 14, nonmatchingPairs: 19, unresolvedPairs: 31,
      higherDisconnectedPairs: 6, lowerDisconnectedPairs: 1, unknownDisconnectedPairs: 1,
    });
    expect(mixed.decision).toMatchObject({ score: 80, confidence: 5 / 8 });

    const unknownInput = structuredClone(denseInput); unknownInput.intervals.state = "partial";
    for (const e of unknownInput.events.records) e.locationAlias = null;
    const unresolved = unscored(unknownInput);
    expect(unresolved.findings.summary).toMatchObject({ matchedPairs: 0, nonmatchingPairs: 0, unresolvedPairs: 64, higherDisconnectedPairs: 8, determinateEvents: 0 });
    expect(unresolved.findings.intervals.records.every(r => r.unresolvedEventIndexes.length === 8)).toBe(true);
    expect(unresolved.findings.events.records.every(r => r.unresolvedIntervalIndexes.length === 8)).toBe(true);
    const bytes = (v: unknown) => Buffer.byteLength(JSON.stringify(v), "utf8");
    const outer = { protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: unresolved.findings };
    const marker = {
      tool: TOOL, intervals: 8, events: 8, pairDomain: 64, aliasLength: 48,
      inputBytes: bytes(denseInput), denseBytes: bytes(dense), pastDenseBytes: bytes(pastDense),
      sparseBytes: bytes(sparse), mixedBytes: bytes(mixed), unscoredBytes: bytes(outer),
      providerCalls: 0, providerCallBasis: "source_review_only",
    };
    console.info("HUGR_FLEET_INTERVAL_EVENT_ASSOCIATION_BOUND " + JSON.stringify(marker));
    for (const result of [dense, pastDense, sparse, mixed]) expect(bytes(result)).toBeLessThanOrEqual(20_000);
    expect(bytes(outer)).toBeLessThanOrEqual(20_000);
    for (const f of [dense.findings, pastDense.findings, sparse.findings, mixed.findings, unresolved.findings]) {
      expect(f.intervals.records).toHaveLength(8); expect(f.events.records).toHaveLength(8);
    }
  });
});
