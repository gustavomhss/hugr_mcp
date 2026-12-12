import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { TOOL, RadarPeriodComparisonInput, RadarPeriodComparisonFindings, assessRadarPeriodComparison } from "./snapshot.js";
type Input = z.infer<typeof RadarPeriodComparisonInput>;
type Findings = z.infer<typeof RadarPeriodComparisonFindings>;
type Source = Input["series"][number]["previous"];
const now = () => new Date("2026-01-01T00:00:00Z");
const unavailable = (): Source => ({ state: "unavailable", seriesAlias: null, dimension: "unknown", filterAlias: null, unitAlias: null, normalization: "unknown", observedAt: null, windowStart: null, windowEnd: null, records: [] });
const base = (): Input => ({ scopeAlias: "scope", capturedAt: 1000, basis: "supplied_radar_period_comparisons", previousPeriod: { start: 100, end: 200 }, currentPeriod: { start: 300, end: 500 },
  series: [{ alias: "layer3", dimension: "l3_vector", filterAlias: "selected_filters", unitAlias: "bytes_basis",
    previous: { state: "complete", seriesAlias: "layer3", dimension: "l3_vector", filterAlias: "selected_filters", unitAlias: "bytes_basis", normalization: "percentage", observedAt: 990, windowStart: 100, windowEnd: 200,
      records: [{ alias: "gamma", valueMicrounits: 50_000_000 }, { alias: "old", valueMicrounits: 10_000_000 }, { alias: "beta", valueMicrounits: 25_000_000 }, { alias: "alpha", valueMicrounits: 0 }] },
    current: { state: "complete", seriesAlias: "layer3", dimension: "l3_vector", filterAlias: "selected_filters", unitAlias: "bytes_basis", normalization: "percentage", observedAt: 1005, windowStart: 300, windowEnd: 500,
      records: [{ alias: "new", valueMicrounits: 20_000_000 }, { alias: "gamma", valueMicrounits: 50_000_000 }, { alias: "beta", valueMicrounits: 0 }, { alias: "alpha", valueMicrounits: 25_000_000 }] },
  }],
  events: { state: "complete", scopeAlias: "scope", observedAt: 999, records: [
    { alias: "event_b", family: "outage", startedAt: 350, endedAt: 330 }, { alias: "event_c", family: "other", startedAt: 250, endedAt: null }, { alias: "event_a", family: "bgp_hijack", startedAt: 150, endedAt: 180 },
  ] },
});
// Complete contract-authored expectation; it never obtains derived values from the analyzer.
function expected(): Findings {
  const s = base(), r = s.series[0]!;
  return { scopeAlias: "scope", capturedAt: 1000, basis: "supplied_radar_period_comparisons", previousPeriod: { start: 100, end: 200 }, currentPeriod: { start: 300, end: 500 },
    series: [{ alias: "layer3", dimension: "l3_vector", filterAlias: "selected_filters", unitAlias: "bytes_basis",
      previous: { ...r.previous, records: [{ alias: "alpha", valueMicrounits: 0 }, { alias: "beta", valueMicrounits: 25_000_000 }, { alias: "gamma", valueMicrounits: 50_000_000 }, { alias: "old", valueMicrounits: 10_000_000 }], seriesIdentity: "matched", dimensionIdentity: "matched", filterIdentity: "matched", unitIdentity: "matched", windowIdentity: "matched", observedOffsetSeconds: -10, windowStartOffsetSeconds: -900, windowEndOffsetSeconds: -800, windowDurationSeconds: 100 },
      current: { ...r.current, records: [{ alias: "alpha", valueMicrounits: 25_000_000 }, { alias: "beta", valueMicrounits: 0 }, { alias: "gamma", valueMicrounits: 50_000_000 }, { alias: "new", valueMicrounits: 20_000_000 }], seriesIdentity: "matched", dimensionIdentity: "matched", filterIdentity: "matched", unitIdentity: "matched", windowIdentity: "matched", observedOffsetSeconds: 5, windowStartOffsetSeconds: -700, windowEndOffsetSeconds: -500, windowDurationSeconds: 200 },
      categories: [
        { alias: "alpha", previousIndex: 0, currentIndex: 0, direction: "increased", comparisonReason: "comparable", deltaMicrounits: 25_000_000, deltaPercentagePoints: 25 },
        { alias: "beta", previousIndex: 1, currentIndex: 1, direction: "decreased", comparisonReason: "comparable", deltaMicrounits: -25_000_000, deltaPercentagePoints: -25 },
        { alias: "gamma", previousIndex: 2, currentIndex: 2, direction: "unchanged", comparisonReason: "comparable", deltaMicrounits: 0, deltaPercentagePoints: 0 },
        { alias: "new", previousIndex: null, currentIndex: 3, direction: "unknown", comparisonReason: "previous_category_not_supplied", deltaMicrounits: null, deltaPercentagePoints: null },
        { alias: "old", previousIndex: 3, currentIndex: null, direction: "unknown", comparisonReason: "current_category_not_supplied", deltaMicrounits: null, deltaPercentagePoints: null },
      ], summary: { previousRecords: 4, currentRecords: 4, previousKnownValues: 4, currentKnownValues: 4, categories: 5, comparableCategories: 3, increasedCategories: 1, decreasedCategories: 1, unchangedCategories: 1, unresolvedCategories: 2 }, increasedCategorySharePercent: 33.33, comparisonCoverage: 3 / 5,
    }],
    events: { state: "complete", scopeAlias: "scope", observedAt: 999, records: [
      { alias: "event_a", family: "bgp_hijack", startedAt: 150, endedAt: 180, startedOffsetSeconds: -850, endedOffsetSeconds: -820, durationSeconds: 30, chronology: "ordered", startPeriod: "previous" },
      { alias: "event_b", family: "outage", startedAt: 350, endedAt: 330, startedOffsetSeconds: -650, endedOffsetSeconds: -670, durationSeconds: -20, chronology: "reversed", startPeriod: "current" },
      { alias: "event_c", family: "other", startedAt: 250, endedAt: null, startedOffsetSeconds: -750, endedOffsetSeconds: null, durationSeconds: null, chronology: "end_unknown", startPeriod: "gap" },
    ], scopeIdentity: "matched", observedOffsetSeconds: -1 },
    previousDurationSeconds: 100, currentDurationSeconds: 200, periodGapSeconds: 100, equalPeriodDurations: false,
    summary: { series: 1, previousRecords: 4, currentRecords: 4, previousKnownValues: 4, currentKnownValues: 4, categories: 5, comparableCategories: 3, increasedCategories: 1, decreasedCategories: 1, unchangedCategories: 1, unresolvedCategories: 2,
      events: 3, bgpHijackEvents: 1, bgpLeakEvents: 0, outageEvents: 1, otherEvents: 1, unknownFamilyEvents: 0, rawPreviousStartEvents: 1, rawCurrentStartEvents: 1, rawGapStartEvents: 1, rawOutsideStartEvents: 0, unknownStartEvents: 0, orderedChronologyEvents: 1, reversedChronologyEvents: 1, unknownEndEvents: 1 },
    increasedCategorySharePercent: 33.33, categoryComparisonCoverage: 3 / 5, dataQuality: "partial",
  };
}
const single = (): Input => { const s = base(); s.series[0]!.previous.records = [{ alias: "alpha", valueMicrounits: 0 }]; s.series[0]!.current.records = [{ alias: "alpha", valueMicrounits: 25_000_000 }]; s.events.records = []; return s; };
function findings(s: unknown): Findings { const r = assessRadarPeriodComparison(s, now); return r.kind === "not_scored" ? r.findings : r.envelope.findings; }
function scored(s: unknown = base()) { const r = assessRadarPeriodComparison(s, now); if (r.kind !== "validated_candidate") throw Error("Expected score"); const c = prepareQualifiedEnvelope(TOOL, r.envelope, RadarPeriodComparisonFindings); if (!c.ok) throw Error(c.reason); expect(c.envelope).toEqual(r.envelope); return r.envelope; }
function unscored(s: unknown) { const r = assessRadarPeriodComparison(s, now); if (r.kind !== "not_scored") throw Error("Expected unscored evidence"); expect(RadarPeriodComparisonFindings.safeParse(r.findings).success).toBe(true); return r; }

describe(TOOL, () => {
  it("matches the full manual oracle including disjoint categories and independent events", () => {
    const e = scored(); expect(e.findings).toEqual(expected()); expect(e.decision).toMatchObject({ score: 33.33, confidence: 3 / 5, counts: expected().summary });
    expect(e.impact.affected_resources).toEqual(["layer3"]); expect(e.join.correlations).toEqual([]); expect(e.memory.persisted).toBe(false); expect(e.onset.detected).toBe(false);
    expect(e.next_actions[0]).toMatchObject({ mutating: false, command: "", api_call: "" });
  });
  it("retains the full unscored oracle after a filter identity disagreement", () => {
    const s = base(); s.series[0]!.current.filterAlias = "other_filter"; const f = expected(), row = f.series[0]!;
    row.current.filterAlias = "other_filter"; row.current.filterIdentity = "mismatch";
    for (const c of row.categories) { c.direction = "unknown"; c.comparisonReason = "current_filter_mismatch"; c.deltaMicrounits = null; c.deltaPercentagePoints = null; }
    for (const summary of [row.summary, f.summary]) { summary.comparableCategories = 0; summary.increasedCategories = 0; summary.decreasedCategories = 0; summary.unchangedCategories = 0; summary.unresolvedCategories = 5; }
    row.increasedCategorySharePercent = f.increasedCategorySharePercent = null; row.comparisonCoverage = f.categoryComparisonCoverage = 0;
    expect(unscored(s)).toEqual({ kind: "not_scored", reason: "insufficient_evidence", findings: f });
  });
  const reasonCases: Array<[string, (s: Input) => void]> = [
    ["previous_source_unavailable", s => { s.series[0]!.previous = unavailable(); }], ["current_source_unavailable", s => { s.series[0]!.current = unavailable(); }],
    ...(["previous", "current"] as const).flatMap(side => ([
      [`${side}_series_mismatch`, (s: Input) => { s.series[0]![side].seriesAlias = "wrong"; }],
      [`${side}_dimension_mismatch`, (s: Input) => { s.series[0]![side].dimension = "other"; }],
      [`${side}_filter_mismatch`, (s: Input) => { s.series[0]![side].filterAlias = "wrong"; }],
      [`${side}_unit_mismatch`, (s: Input) => { s.series[0]![side].unitAlias = "wrong"; }],
      [`${side}_window_mismatch`, (s: Input) => { s.series[0]![side].windowStart = 999; }],
      [`${side}_series_unknown`, (s: Input) => { s.series[0]![side].seriesAlias = null; }],
      [`${side}_dimension_unknown`, (s: Input) => { s.series[0]![side].dimension = "unknown"; }],
      [`${side}_filter_unknown`, (s: Input) => { s.series[0]![side].filterAlias = null; }],
      [`${side}_unit_unknown`, (s: Input) => { s.series[0]![side].unitAlias = null; }],
      [`${side}_window_unknown`, (s: Input) => { s.series[0]![side].windowStart = null; }],
      [`${side}_normalization_other`, (s: Input) => { s.series[0]![side].normalization = "min0_max"; }],
      [`${side}_normalization_unknown`, (s: Input) => { s.series[0]![side].normalization = "unknown"; }],
      [`${side}_category_not_supplied`, (s: Input) => { s.series[0]![side].records = []; }],
      [`${side}_value_unknown`, (s: Input) => { s.series[0]![side].records[0]!.valueMicrounits = null; }],
    ] as Array<[string, (s: Input) => void]>)), ["comparable", () => {}],
  ];
  it.each(reasonCases)("keeps the exact reason %s with raw values and indexes", (reason, mutate) => {
    const s = single(); mutate(s); const f = findings(s); expect(f.series[0]!.categories[0]!.comparisonReason).toBe(reason);
    expect(f.series[0]!.categories[0]!.direction).toBe(reason === "comparable" ? "increased" : "unknown");
    expect(f.series[0]!.categories[0]!.deltaPercentagePoints).toBe(reason === "comparable" ? 25 : null);
  });
  it("gives known mismatches precedence over unknown metadata and preserves partial-known window disagreement", () => {
    const s = single(); s.series[0]!.previous.seriesAlias = null; s.series[0]!.current.filterAlias = "wrong";
    expect(unscored(s).findings.series[0]!.categories[0]!.comparisonReason).toBe("current_filter_mismatch");
    s.series[0]!.current.filterAlias = "selected_filters"; s.series[0]!.previous.windowStart = 101; s.series[0]!.previous.windowEnd = null;
    const f = unscored(s).findings; expect(f.series[0]!.previous).toMatchObject({ seriesIdentity: "unknown", windowIdentity: "mismatch", windowDurationSeconds: null });
    expect(f.series[0]!.categories[0]!.comparisonReason).toBe("previous_window_mismatch");
  });
  it("preserves millionth percentage-point granularity with exact integer sign", () => {
    const s = single(); s.series[0]!.previous.records[0]!.valueMicrounits = 50_168_733; s.series[0]!.current.records[0]!.valueMicrounits = 50_168_734;
    expect(scored(s).findings.series[0]!.categories[0]).toMatchObject({ direction: "increased", deltaMicrounits: 1, deltaPercentagePoints: 0.000001 });
    s.series[0]!.current.records[0]!.valueMicrounits = 50_168_732;
    expect(scored(s).findings.series[0]!.categories[0]).toMatchObject({ direction: "decreased", deltaMicrounits: -1, deltaPercentagePoints: -0.000001 });
  });
  it("keeps prior zero and scored-zero unchanged/decreased cases without relative growth", () => {
    const s = single(); expect(scored(s).findings.series[0]!.categories[0]!.deltaPercentagePoints).toBe(25);
    s.series[0]!.current.records[0]!.valueMicrounits = 0;
    expect(scored(s).decision).toMatchObject({ score: 0, confidence: 1 }); expect(scored(s).findings.series[0]!.categories[0]!.direction).toBe("unchanged");
    s.series[0]!.previous.records[0]!.valueMicrounits = 100_000_000;
    expect(scored(s).findings.series[0]!.categories[0]!.deltaPercentagePoints).toBe(-100); expect(scored(s).next_actions).toEqual([]);
  });
  it("retains nonpercentage values and never treats them as percentages", () => {
    const s = single(); s.series[0]!.previous.normalization = "other"; s.series[0]!.previous.records[0]!.valueMicrounits = 1_000_000_000_000;
    const f = unscored(s).findings; expect(f.series[0]!.previous.records[0]!.valueMicrounits).toBe(1_000_000_000_000); expect(f.series[0]!.categories[0]!.deltaMicrounits).toBeNull();
  });
  it("retains different period lengths and gaps independently of comparison coverage", () => {
    const f = scored(single()).findings; expect(f).toMatchObject({ previousDurationSeconds: 100, currentDurationSeconds: 200, periodGapSeconds: 100, equalPeriodDurations: false, categoryComparisonCoverage: 1, dataQuality: "complete" });
    const s = single(); s.currentPeriod = { start: 200, end: 300 }; s.series[0]!.current.windowStart = 200; s.series[0]!.current.windowEnd = 300;
    expect(scored(s).findings).toMatchObject({ previousDurationSeconds: 100, currentDurationSeconds: 100, periodGapSeconds: 0, equalPeriodDurations: true });
  });
  it("retains reversed reported source windows without repairing or comparing them", () => {
    const s = single(); s.series[0]!.previous.windowStart = 250; s.series[0]!.previous.windowEnd = 150;
    const f = unscored(s).findings; expect(f.series[0]!.previous).toMatchObject({ windowIdentity: "mismatch", windowDurationSeconds: -100 });
  });
  it("does not infer a zero for a category omitted from a complete collection", () => {
    const s = single(); s.series[0]!.previous.records = []; const f = unscored(s).findings;
    expect(f.series[0]!.categories).toEqual([{ alias: "alpha", previousIndex: null, currentIndex: 0, direction: "unknown", comparisonReason: "previous_category_not_supplied", deltaMicrounits: null, deltaPercentagePoints: null }]);
    expect(f.summary).toMatchObject({ previousRecords: 0, categories: 1, comparableCategories: 0, unresolvedCategories: 1 });
  });
  it("keeps each series's denominator and affected alias distinct", () => {
    const s = single(), second = structuredClone(s.series[0]!); second.alias = "layer7"; second.dimension = "l7_http_method"; second.unitAlias = "requests_basis";
    for (const side of ["previous", "current"] as const) { second[side].seriesAlias = "layer7"; second[side].dimension = "l7_http_method"; second[side].unitAlias = "requests_basis"; }
    second.previous.records[0]!.valueMicrounits = 20_000_000; second.current.records[0]!.valueMicrounits = 10_000_000; s.series.unshift(second);
    const e = scored(s); expect(e.findings.series.map(r => r.alias)).toEqual(["layer3", "layer7"]); expect(e.findings.series.map(r => r.increasedCategorySharePercent)).toEqual([100, 0]); expect(e.decision).toMatchObject({ score: 50, confidence: 1 }); expect(e.impact.affected_resources).toEqual(["layer3"]);
  });
  it.each([[99, "outside"], [100, "previous"], [199, "previous"], [200, "gap"], [299, "gap"], [300, "current"], [499, "current"], [500, "outside"], [null, "unknown"]] as const)("classifies event start %s with exact half-open boundaries", (startedAt, startPeriod) => {
    const s = single(); s.events.scopeAlias = "wrong"; s.events.records = [{ alias: "event", family: "bgp_leak", startedAt, endedAt: 700 }];
    const f = scored(s).findings; expect(f.events.records[0]!.startPeriod).toBe(startPeriod); expect(f.events.scopeIdentity).toBe("mismatch"); expect(f.categoryComparisonCoverage).toBe(1); expect(f.summary.bgpLeakEvents).toBe(1);
  });
  it.each([[100, 100, "ordered", 0], [100, 101, "ordered", 1], [100, 99, "reversed", -1], [100, null, "end_unknown", null], [null, 100, "start_unknown", null], [null, null, "start_unknown", null]] as const)("preserves chronology %s/%s independently of share comparisons", (startedAt, endedAt, chronology, durationSeconds) => {
    const s = single(); s.events.records = [{ alias: "event", family: "outage", startedAt, endedAt }]; const f = scored(s).findings;
    expect(f.events.records[0]).toMatchObject({ chronology, durationSeconds }); expect(f.categoryComparisonCoverage).toBe(1);
  });
  it("keeps contextual gaps separate from full coverage, including future timestamps", () => {
    const s = single(); s.series[0]!.previous.state = "partial"; expect(scored(s).decision).toMatchObject({ score: 100, confidence: 1, verdict: "partial_radar_period_comparisons" });
    s.series[0]!.previous.state = "complete"; s.events.records = [{ alias: "future", family: "other", startedAt: 1100, endedAt: 1200 }]; s.events.observedAt = 1300;
    const f = scored(s).findings; expect(f.events).toMatchObject({ observedOffsetSeconds: 300 }); expect(f.events.records[0]).toMatchObject({ startedOffsetSeconds: 100, endedOffsetSeconds: 200, startPeriod: "outside" }); expect(f.dataQuality).toBe("complete");
    s.events.records[0]!.family = "unknown"; expect(scored(s).findings).toMatchObject({ dataQuality: "partial", categoryComparisonCoverage: 1 });
  });
  it("distinguishes empty complete observations from unavailable evidence", () => {
    const s = single(); s.series[0]!.previous.records = []; s.series[0]!.current.records = [];
    expect(unscored(s).findings).toMatchObject({ increasedCategorySharePercent: null, categoryComparisonCoverage: null, dataQuality: "complete" });
    s.series[0]!.previous = unavailable(); s.series[0]!.current = unavailable(); s.events = { state: "unavailable", scopeAlias: null, observedAt: null, records: [] };
    expect(unscored(s).findings.dataQuality).toBe("unavailable");
  });
  it("canonicalizes every source order without mutating input", () => {
    const s = base(); s.series[0]!.previous.records.reverse(); s.series[0]!.current.records.reverse(); s.events.records.reverse(); const before = structuredClone(s);
    expect(findings(s)).toEqual(expected()); expect(s).toEqual(before);
    expect(RadarPeriodComparisonFindings.parse(Object.fromEntries(Object.entries(expected()).reverse()))).toEqual(expected());
  });
  it("rejects malformed, duplicate, excessive and contradictory unavailable inputs", () => {
    const mutations: Array<(s: any) => void> = [s => { s.scopeAlias = "https://unaccepted.invalid"; }, s => { s.scopeAlias = "x".repeat(49); }, s => { s.previousPeriod.end = 100; }, s => { s.currentPeriod.start = 199; }, s => { s.series = []; }, s => { s.series.push(structuredClone(s.series[0])); }, s => { s.series[0].previous.records.push(s.series[0].previous.records[0]); }, s => { s.events.records.push(s.events.records[0]); }, s => { s.series[0].current.state = "unavailable"; }, s => { s.events.state = "unavailable"; }, s => { s.series[0].previous.records[0].valueMicrounits = 100_000_001; }, s => { s.series[0].previous.records[0].valueMicrounits = "10"; }, s => { s.series[0].previous.records[0].valueMicrounits = 0.5; }, s => { s.series[0].previous.records[0].valueMicrounits = -1; }, s => { s.series[0].previous.records[0].valueMicrounits = Infinity; }, s => { s.series[0].current.expression = "unaccepted"; }, s => { s.series[0].current.records = Array.from({ length: 5 }, (_, i) => ({ alias: `c_${i}`, valueMicrounits: 1 })); }, s => { s.events.records = Array.from({ length: 7 }, (_, i) => ({ ...s.events.records[0], alias: `e_${i}` })); }];
    for (const mutate of mutations) { const s = base(); mutate(s); expect(RadarPeriodComparisonInput.safeParse(s).success).toBe(false); expect(() => assessRadarPeriodComparison(s, now)).toThrow(); }
  });
  it("rejects every tampered summary and invented, reordered or removed evidence", () => {
    for (const key of Object.keys(expected().summary) as Array<keyof Findings["summary"]>) { const f = expected(); f.summary[key]++; expect(RadarPeriodComparisonFindings.safeParse(f).success).toBe(false); }
    for (const key of Object.keys(expected().series[0]!.summary) as Array<keyof Findings["series"][number]["summary"]>) { const f = expected(); f.series[0]!.summary[key]++; expect(RadarPeriodComparisonFindings.safeParse(f).success).toBe(false); }
    const mutations: Array<(f: any) => void> = [f => { f.series[0].categories.reverse(); }, f => { f.series[0].previous.records.reverse(); }, f => { f.series[0].categories[0].previousIndex = 1; }, f => { f.series[0].categories[0].deltaMicrounits++; }, f => { f.series[0].categories[0].deltaPercentagePoints = 2500; }, f => { f.series[0].categories[0].direction = "decreased"; }, f => { f.series[0].categories[0].comparisonReason = "previous_value_unknown"; }, f => { f.series[0].previous.windowIdentity = "unknown"; }, f => { f.series[0].previous.observedOffsetSeconds = 0; }, f => { f.events.records[0].startPeriod = "current"; }, f => { f.events.records[1].durationSeconds = 20; }, f => { f.events.records[1].chronology = "ordered"; }, f => { f.periodGapSeconds = 0; }, f => { f.equalPeriodDurations = true; }, f => { f.increasedCategorySharePercent = 33.34; }, f => { f.categoryComparisonCoverage = 1; }, f => { f.dataQuality = "complete"; }, f => { delete f.series[0].previous.records[0].valueMicrounits; }, f => { f.inferredAttackGrowth = 250; }];
    for (const mutate of mutations) { const f = expected(); mutate(f); expect(RadarPeriodComparisonFindings.safeParse(f).success).toBe(false); }
  });
  it("fits actual maximum category unions and context under the canonical report cap", () => {
    const id = (prefix: string, i: number) => `${prefix}_${i}`.padEnd(48, "x");
    const dense: Input = { scopeAlias: id("scope", 0), capturedAt: 4_102_444_800, basis: "supplied_radar_period_comparisons", previousPeriod: { start: 1_000_000_001, end: 2_000_000_000 }, currentPeriod: { start: 3_000_000_000, end: 4_102_444_800 }, series: [],
      events: { state: "complete", scopeAlias: id("scope", 0), observedAt: 1_000_000_000, records: Array.from({ length: 6 }, (_, i) => ({ alias: id("event", i), family: "bgp_hijack", startedAt: 1_000_000_001, endedAt: 4_102_444_800 })) },
    };
    for (let i = 0; i < 2; i++) {
      const dimension = i === 0 ? "l3_vector" as const : "l7_http_method" as const;
      const common = { state: "complete" as const, seriesAlias: id("series", i), dimension, filterAlias: id("filter", i), unitAlias: id("unit", i), normalization: "percentage" as const, observedAt: 1_000_000_000 };
      dense.series.push({ alias: id("series", i), dimension, filterAlias: id("filter", i), unitAlias: id("unit", i),
        previous: { ...common, windowStart: 1_000_000_001, windowEnd: 2_000_000_000, records: Array.from({ length: 4 }, (_, j) => ({ alias: id("category", j), valueMicrounits: j === 0 ? 10_000_000 : 99_999_999 })) },
        current: { ...common, windowStart: 3_000_000_000, windowEnd: 4_102_444_800, records: Array.from({ length: 4 }, (_, j) => ({ alias: id("category", j), valueMicrounits: j === 0 ? 99_999_999 : 10_000_000 })) },
      });
    }
    const e = scored(dense); expect(e.findings.summary).toMatchObject({ series: 2, previousRecords: 8, currentRecords: 8, categories: 8, comparableCategories: 8, increasedCategories: 2, decreasedCategories: 6, events: 6 });
    const degraded = structuredClone(dense); degraded.events.state = "partial"; for (const r of degraded.series) r.previous.state = r.current.state = "partial"; const d = scored(degraded);
    const sparse = structuredClone(dense); for (const r of sparse.series) for (const [i, row] of r.current.records.entries()) row.alias = id("current_only", i); const sp = unscored(sparse);
    expect(sp.findings.summary).toMatchObject({ categories: 16, unresolvedCategories: 16 });
    const mixed = structuredClone(sparse); mixed.series[0]!.current.records[0]!.alias = id("category", 0); mixed.events.records[0]!.endedAt = null; const m = scored(mixed);
    expect(m.findings).toMatchObject({ categoryComparisonCoverage: 1 / 15, summary: { categories: 15, comparableCategories: 1, unresolvedCategories: 14 } });
    const unknown = structuredClone(sparse); for (const r of unknown.series) { r.previous.normalization = "unknown"; for (const row of r.previous.records) row.valueMicrounits = 1_000_000_000_000; r.current.normalization = "unknown"; for (const row of r.current.records) row.valueMicrounits = 1_000_000_000_000; } const u = unscored(unknown);
    const bytes = (v: unknown) => Buffer.byteLength(JSON.stringify(v), "utf8"), outer = (f: Findings) => ({ protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: f });
    const measurement = { tool: TOOL, series: 2, categoriesPerPeriod: 4, categoryUnionDomain: 16, events: 6, aliasLength: 48, inputBytes: bytes(dense), denseBytes: bytes(e), degradedDenseBytes: bytes(d), sparseBytes: bytes(outer(sp.findings)), mixedBytes: bytes(m), unscoredBytes: bytes(outer(u.findings)), providerCalls: 0, providerCallBasis: "source_review_only" };
    for (const key of ["denseBytes", "degradedDenseBytes", "sparseBytes", "mixedBytes", "unscoredBytes"] as const) expect(measurement[key]).toBeLessThanOrEqual(20_000);
    console.log("HUGR_RADAR_PERIOD_COMPARISON_BOUND", JSON.stringify(measurement));
  });
});
