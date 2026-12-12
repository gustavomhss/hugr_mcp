// Explicit normalized period observations, never inferred volumes or live threat collection.
import { z } from "zod";
import { observationId, epochSeconds, sourceState, compare, pct, snapshotReport, type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "cf_radar_period_comparison_snapshot";
const alias = observationId.nullable(), time = epochSeconds.nullable();
const dimension = z.enum(["l3_vector", "l7_http_method", "other", "unknown"]);
const normalization = z.enum(["percentage", "min0_max", "other", "unknown"]);
const identitySchema = z.enum(["matched", "mismatch", "unknown"]);
const period = z.strictObject({ start: epochSeconds, end: epochSeconds });
const category = z.strictObject({ alias: observationId, valueMicrounits: z.number().int().min(0).max(1_000_000_000_000).nullable() });
const periodSource = z.strictObject({ state: sourceState, seriesAlias: alias, dimension, filterAlias: alias, unitAlias: alias, normalization, observedAt: time, windowStart: time, windowEnd: time, records: z.array(category).max(4) });
const seriesInput = z.strictObject({ alias: observationId, dimension: z.enum(["l3_vector", "l7_http_method"]), filterAlias: observationId, unitAlias: observationId, previous: periodSource, current: periodSource });
const family = z.enum(["bgp_hijack", "bgp_leak", "outage", "other", "unknown"]);
const event = z.strictObject({ alias: observationId, family, startedAt: time, endedAt: time });
const context = { scopeAlias: observationId, capturedAt: epochSeconds, basis: z.literal("supplied_radar_period_comparisons"), previousPeriod: period, currentPeriod: period };
export const RadarPeriodComparisonInput = z.strictObject({
  ...context, series: z.array(seriesInput).min(1).max(2), events: z.strictObject({ state: sourceState, scopeAlias: alias, observedAt: time, records: z.array(event).max(6) }),
}).superRefine((s, ctx) => {
  if (s.previousPeriod.end <= s.previousPeriod.start || s.currentPeriod.end <= s.currentPeriod.start || s.previousPeriod.end > s.currentPeriod.start) ctx.addIssue({ code: "custom", path: ["previousPeriod"], message: "Requested periods must be positive and ordered without overlap" });
  if (new Set(s.series.map(x => x.alias)).size !== s.series.length || new Set(s.series.map(x => x.dimension)).size !== s.series.length) ctx.addIssue({ code: "custom", path: ["series"], message: "Duplicate selected series alias or dimension" });
  for (const [i, row] of s.series.entries()) for (const side of ["previous", "current"] as const) {
    const c = row[side];
    if (c.state === "unavailable" && (c.seriesAlias !== null || c.dimension !== "unknown" || c.filterAlias !== null || c.unitAlias !== null || c.normalization !== "unknown" || c.observedAt !== null || c.windowStart !== null || c.windowEnd !== null || c.records.length > 0)) ctx.addIssue({ code: "custom", path: ["series", i, side], message: "Unavailable source must have no asserted observations" });
    if (new Set(c.records.map(x => x.alias)).size !== c.records.length) ctx.addIssue({ code: "custom", path: ["series", i, side], message: "Duplicate category alias" });
    if (c.normalization === "percentage" && c.records.some(x => x.valueMicrounits !== null && x.valueMicrounits > 100_000_000)) ctx.addIssue({ code: "custom", path: ["series", i, side], message: "Percentage values cannot exceed one hundred percent" });
  }
  if (s.events.state === "unavailable" && (s.events.scopeAlias !== null || s.events.observedAt !== null || s.events.records.length > 0)) ctx.addIssue({ code: "custom", path: ["events"], message: "Unavailable events must have no asserted observations" });
  if (new Set(s.events.records.map(x => x.alias)).size !== s.events.records.length) ctx.addIssue({ code: "custom", path: ["events"], message: "Duplicate event alias" });
});
type Input = z.infer<typeof RadarPeriodComparisonInput>;
type Series = Input["series"][number];
type PeriodSource = z.infer<typeof periodSource>;
type Identity = z.infer<typeof identitySchema>;
const offset = z.number().int().min(-4_102_444_799).max(4_102_444_799).nullable();
const enrichedSource = periodSource.extend({ seriesIdentity: identitySchema, dimensionIdentity: identitySchema, filterIdentity: identitySchema, unitIdentity: identitySchema, windowIdentity: identitySchema, observedOffsetSeconds: offset, windowStartOffsetSeconds: offset, windowEndOffsetSeconds: offset, windowDurationSeconds: offset });
type EnrichedSource = z.infer<typeof enrichedSource>;
const reasons = z.enum([
  "previous_source_unavailable", "current_source_unavailable", "previous_series_mismatch", "current_series_mismatch", "previous_dimension_mismatch", "current_dimension_mismatch", "previous_filter_mismatch", "current_filter_mismatch", "previous_unit_mismatch", "current_unit_mismatch", "previous_window_mismatch", "current_window_mismatch",
  "previous_series_unknown", "current_series_unknown", "previous_dimension_unknown", "current_dimension_unknown", "previous_filter_unknown", "current_filter_unknown", "previous_unit_unknown", "current_unit_unknown", "previous_window_unknown", "current_window_unknown",
  "previous_normalization_other", "current_normalization_other", "previous_normalization_unknown", "current_normalization_unknown", "previous_category_not_supplied", "current_category_not_supplied", "previous_value_unknown", "current_value_unknown", "comparable",
]);
type Reason = z.infer<typeof reasons>;
const categoryFinding = z.strictObject({ alias: observationId, previousIndex: z.number().int().min(0).max(3).nullable(), currentIndex: z.number().int().min(0).max(3).nullable(), direction: z.enum(["increased", "decreased", "unchanged", "unknown"]), comparisonReason: reasons, deltaMicrounits: z.number().int().min(-100_000_000).max(100_000_000).nullable(), deltaPercentagePoints: z.number().min(-100).max(100).nullable() });
const count = z.number().int().min(0).max(16);
const seriesSummary = z.strictObject({ previousRecords: count, currentRecords: count, previousKnownValues: count, currentKnownValues: count, categories: count, comparableCategories: count, increasedCategories: count, decreasedCategories: count, unchangedCategories: count, unresolvedCategories: count });
const percentage = z.number().min(0).max(100).nullable(), coverage = z.number().min(0).max(1).nullable();
const seriesFinding = z.strictObject({ alias: observationId, dimension: z.enum(["l3_vector", "l7_http_method"]), filterAlias: observationId, unitAlias: observationId, previous: enrichedSource, current: enrichedSource, categories: z.array(categoryFinding).max(8), summary: seriesSummary, increasedCategorySharePercent: percentage, comparisonCoverage: coverage });
const eventFinding = event.extend({ startedOffsetSeconds: offset, endedOffsetSeconds: offset, durationSeconds: offset, chronology: z.enum(["ordered", "reversed", "start_unknown", "end_unknown"]), startPeriod: z.enum(["previous", "current", "gap", "outside", "unknown"]) });
const findingsShape = z.strictObject({
  ...context, series: z.array(seriesFinding).min(1).max(2),
  events: z.strictObject({ state: sourceState, scopeAlias: alias, observedAt: time, records: z.array(eventFinding).max(6), scopeIdentity: identitySchema, observedOffsetSeconds: offset }),
  previousDurationSeconds: z.number().int().min(1).max(4_102_444_799), currentDurationSeconds: z.number().int().min(1).max(4_102_444_799), periodGapSeconds: z.number().int().min(0).max(4_102_444_799), equalPeriodDurations: z.boolean(),
  summary: z.strictObject({ series: count, ...seriesSummary.shape, events: count, bgpHijackEvents: count, bgpLeakEvents: count, outageEvents: count, otherEvents: count, unknownFamilyEvents: count, rawPreviousStartEvents: count, rawCurrentStartEvents: count, rawGapStartEvents: count, rawOutsideStartEvents: count, unknownStartEvents: count, orderedChronologyEvents: count, reversedChronologyEvents: count, unknownEndEvents: count }),
  increasedCategorySharePercent: percentage, categoryComparisonCoverage: coverage, dataQuality: sourceState,
});
type Findings = z.infer<typeof findingsShape>;
const identity = (actual: string | null, expected: string): Identity => actual === null ? "unknown" : actual === expected ? "matched" : "mismatch";
const delta = (t: number | null, capturedAt: number) => t === null ? null : t - capturedAt;
function windowIdentity(c: PeriodSource, p: Input["previousPeriod"]): Identity {
  return (c.windowStart !== null && c.windowStart !== p.start) || (c.windowEnd !== null && c.windowEnd !== p.end) ? "mismatch" : c.windowStart === null || c.windowEnd === null ? "unknown" : "matched";
}
function enrich(s: Input, row: Series, side: "previous" | "current"): EnrichedSource {
  const c = row[side];
  return { ...c, records: [...c.records].sort((a, b) => compare(a.alias, b.alias)), seriesIdentity: identity(c.seriesAlias, row.alias), dimensionIdentity: c.dimension === "unknown" ? "unknown" : c.dimension === row.dimension ? "matched" : "mismatch", filterIdentity: identity(c.filterAlias, row.filterAlias), unitIdentity: identity(c.unitAlias, row.unitAlias), windowIdentity: windowIdentity(c, side === "previous" ? s.previousPeriod : s.currentPeriod), observedOffsetSeconds: delta(c.observedAt, s.capturedAt), windowStartOffsetSeconds: delta(c.windowStart, s.capturedAt), windowEndOffsetSeconds: delta(c.windowEnd, s.capturedAt), windowDurationSeconds: c.windowStart === null || c.windowEnd === null ? null : c.windowEnd - c.windowStart };
}
function compareCategory(alias: string, p: EnrichedSource, c: EnrichedSource): z.infer<typeof categoryFinding> {
  const pi = p.records.findIndex(x => x.alias === alias), ci = c.records.findIndex(x => x.alias === alias);
  const checks: Array<[boolean, Reason]> = [
    [p.state === "unavailable", "previous_source_unavailable"], [c.state === "unavailable", "current_source_unavailable"],
    [p.seriesIdentity === "mismatch", "previous_series_mismatch"], [c.seriesIdentity === "mismatch", "current_series_mismatch"],
    [p.dimensionIdentity === "mismatch", "previous_dimension_mismatch"], [c.dimensionIdentity === "mismatch", "current_dimension_mismatch"],
    [p.filterIdentity === "mismatch", "previous_filter_mismatch"], [c.filterIdentity === "mismatch", "current_filter_mismatch"],
    [p.unitIdentity === "mismatch", "previous_unit_mismatch"], [c.unitIdentity === "mismatch", "current_unit_mismatch"],
    [p.windowIdentity === "mismatch", "previous_window_mismatch"], [c.windowIdentity === "mismatch", "current_window_mismatch"],
    [p.seriesIdentity === "unknown", "previous_series_unknown"], [c.seriesIdentity === "unknown", "current_series_unknown"],
    [p.dimensionIdentity === "unknown", "previous_dimension_unknown"], [c.dimensionIdentity === "unknown", "current_dimension_unknown"],
    [p.filterIdentity === "unknown", "previous_filter_unknown"], [c.filterIdentity === "unknown", "current_filter_unknown"],
    [p.unitIdentity === "unknown", "previous_unit_unknown"], [c.unitIdentity === "unknown", "current_unit_unknown"],
    [p.windowIdentity === "unknown", "previous_window_unknown"], [c.windowIdentity === "unknown", "current_window_unknown"],
    [p.normalization === "min0_max" || p.normalization === "other", "previous_normalization_other"], [c.normalization === "min0_max" || c.normalization === "other", "current_normalization_other"],
    [p.normalization === "unknown", "previous_normalization_unknown"], [c.normalization === "unknown", "current_normalization_unknown"],
    [pi < 0, "previous_category_not_supplied"], [ci < 0, "current_category_not_supplied"],
    [pi >= 0 && p.records[pi]!.valueMicrounits === null, "previous_value_unknown"], [ci >= 0 && c.records[ci]!.valueMicrounits === null, "current_value_unknown"],
  ];
  const comparisonReason = checks.find(([yes]) => yes)?.[1] ?? "comparable";
  const d = comparisonReason === "comparable" ? c.records[ci]!.valueMicrounits! - p.records[pi]!.valueMicrounits! : null;
  return { alias, previousIndex: pi < 0 ? null : pi, currentIndex: ci < 0 ? null : ci, direction: d === null ? "unknown" : d > 0 ? "increased" : d < 0 ? "decreased" : "unchanged", comparisonReason, deltaMicrounits: d, deltaPercentagePoints: d === null ? null : d / 1_000_000 };
}
function deriveSeries(s: Input, row: Series): z.infer<typeof seriesFinding> {
  const previous = enrich(s, row, "previous"), current = enrich(s, row, "current");
  const categories = [...new Set([...previous.records, ...current.records].map(r => r.alias))].sort(compare).map(name => compareCategory(name, previous, current));
  const increasedCategories = categories.filter(c => c.direction === "increased").length, decreasedCategories = categories.filter(c => c.direction === "decreased").length, unchangedCategories = categories.filter(c => c.direction === "unchanged").length;
  const comparableCategories = increasedCategories + decreasedCategories + unchangedCategories;
  return { alias: row.alias, dimension: row.dimension, filterAlias: row.filterAlias, unitAlias: row.unitAlias, previous, current, categories,
    summary: { previousRecords: previous.records.length, currentRecords: current.records.length, previousKnownValues: previous.records.filter(r => r.valueMicrounits !== null).length, currentKnownValues: current.records.filter(r => r.valueMicrounits !== null).length, categories: categories.length, comparableCategories, increasedCategories, decreasedCategories, unchangedCategories, unresolvedCategories: categories.length - comparableCategories },
    increasedCategorySharePercent: comparableCategories ? pct(increasedCategories, comparableCategories) : null, comparisonCoverage: categories.length ? comparableCategories / categories.length : null,
  };
}
function deriveEvent(s: Input, r: Input["events"]["records"][number]): z.infer<typeof eventFinding> {
  const p = s.previousPeriod, c = s.currentPeriod, t = r.startedAt;
  return { ...r, startedOffsetSeconds: delta(r.startedAt, s.capturedAt), endedOffsetSeconds: delta(r.endedAt, s.capturedAt), durationSeconds: r.startedAt === null || r.endedAt === null ? null : r.endedAt - r.startedAt,
    chronology: t === null ? "start_unknown" : r.endedAt === null ? "end_unknown" : r.endedAt >= t ? "ordered" : "reversed",
    startPeriod: t === null ? "unknown" : t >= p.start && t < p.end ? "previous" : t >= c.start && t < c.end ? "current" : t >= p.end && t < c.start ? "gap" : "outside" };
}
function sourceGap(c: EnrichedSource) {
  return c.state !== "complete" || [c.seriesIdentity, c.dimensionIdentity, c.filterIdentity, c.unitIdentity, c.windowIdentity].some(x => x !== "matched") || c.normalization !== "percentage" || c.observedAt === null || c.records.some(r => r.valueMicrounits === null);
}
function eventGap(c: Findings["events"]) { return c.state !== "complete" || c.scopeIdentity !== "matched" || c.observedAt === null || c.records.some(r => r.family === "unknown" || r.startedAt === null || r.endedAt === null || r.chronology === "reversed"); }
function derive(s: Input): Findings {
  const series = [...s.series].sort((a, b) => compare(a.alias, b.alias)).map(r => deriveSeries(s, r));
  const events = { ...s.events, records: [...s.events.records].sort((a, b) => compare(a.alias, b.alias)).map(r => deriveEvent(s, r)), scopeIdentity: identity(s.events.scopeAlias, s.scopeAlias), observedOffsetSeconds: delta(s.events.observedAt, s.capturedAt) };
  const sum = (key: keyof z.infer<typeof seriesSummary>) => series.reduce((n, r) => n + r.summary[key], 0);
  const categories = sum("categories"), comparableCategories = sum("comparableCategories"), increasedCategories = sum("increasedCategories");
  const previousDurationSeconds = s.previousPeriod.end - s.previousPeriod.start, currentDurationSeconds = s.currentPeriod.end - s.currentPeriod.start;
  const partial = series.some(r => sourceGap(r.previous) || sourceGap(r.current) || r.categories.some(c => c.direction === "unknown")) || eventGap(events);
  return { scopeAlias: s.scopeAlias, capturedAt: s.capturedAt, basis: s.basis, previousPeriod: { ...s.previousPeriod }, currentPeriod: { ...s.currentPeriod }, series, events,
    previousDurationSeconds, currentDurationSeconds, periodGapSeconds: s.currentPeriod.start - s.previousPeriod.end, equalPeriodDurations: previousDurationSeconds === currentDurationSeconds,
    summary: { series: series.length, previousRecords: sum("previousRecords"), currentRecords: sum("currentRecords"), previousKnownValues: sum("previousKnownValues"), currentKnownValues: sum("currentKnownValues"), categories, comparableCategories, increasedCategories, decreasedCategories: sum("decreasedCategories"), unchangedCategories: sum("unchangedCategories"), unresolvedCategories: sum("unresolvedCategories"),
      events: events.records.length, bgpHijackEvents: events.records.filter(e => e.family === "bgp_hijack").length, bgpLeakEvents: events.records.filter(e => e.family === "bgp_leak").length, outageEvents: events.records.filter(e => e.family === "outage").length, otherEvents: events.records.filter(e => e.family === "other").length, unknownFamilyEvents: events.records.filter(e => e.family === "unknown").length,
      rawPreviousStartEvents: events.records.filter(e => e.startPeriod === "previous").length, rawCurrentStartEvents: events.records.filter(e => e.startPeriod === "current").length, rawGapStartEvents: events.records.filter(e => e.startPeriod === "gap").length, rawOutsideStartEvents: events.records.filter(e => e.startPeriod === "outside").length, unknownStartEvents: events.records.filter(e => e.startPeriod === "unknown").length,
      orderedChronologyEvents: events.records.filter(e => e.chronology === "ordered").length, reversedChronologyEvents: events.records.filter(e => e.chronology === "reversed").length, unknownEndEvents: events.records.filter(e => e.chronology === "end_unknown").length,
    },
    increasedCategorySharePercent: comparableCategories ? pct(increasedCategories, comparableCategories) : null, categoryComparisonCoverage: categories ? comparableCategories / categories : null,
    dataQuality: [...s.series.flatMap(r => [r.previous.state, r.current.state]), s.events.state].every(x => x === "unavailable") ? "unavailable" : partial ? "partial" : "complete",
  };
}
function rawSource(c: EnrichedSource): PeriodSource { return { state: c.state, seriesAlias: c.seriesAlias, dimension: c.dimension, filterAlias: c.filterAlias, unitAlias: c.unitAlias, normalization: c.normalization, observedAt: c.observedAt, windowStart: c.windowStart, windowEnd: c.windowEnd, records: c.records }; }
export const RadarPeriodComparisonFindings = findingsShape.superRefine((f, ctx) => {
  const parsed = RadarPeriodComparisonInput.safeParse({ scopeAlias: f.scopeAlias, capturedAt: f.capturedAt, basis: f.basis, previousPeriod: f.previousPeriod, currentPeriod: f.currentPeriod,
    series: f.series.map(r => ({ alias: r.alias, dimension: r.dimension, filterAlias: r.filterAlias, unitAlias: r.unitAlias, previous: rawSource(r.previous), current: rawSource(r.current) })),
    events: { state: f.events.state, scopeAlias: f.events.scopeAlias, observedAt: f.events.observedAt, records: f.events.records.map(({ alias, family, startedAt, endedAt }) => ({ alias, family, startedAt, endedAt })) },
  });
  if (!parsed.success || JSON.stringify(f) !== JSON.stringify(derive(parsed.data))) ctx.addIssue({ code: "custom", message: "Findings must preserve canonical observations, exact identities, deltas, indexes, periods, counters and quality" });
});
export function assessRadarPeriodComparison(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const s = RadarPeriodComparisonInput.parse(raw), f = RadarPeriodComparisonFindings.parse(derive(s));
  if (f.increasedCategorySharePercent === null) return { kind: "not_scored", reason: "insufficient_evidence", findings: f };
  const confidence = f.categoryComparisonCoverage!, partial = f.dataQuality !== "complete";
  const affected = f.series.filter(r => r.summary.increasedCategories > 0).map(r => r.alias);
  return snapshotReport({ tool: TOOL, scope: { scope: s.scopeAlias, captured_at: s.capturedAt, previous_start: s.previousPeriod.start, previous_end: s.previousPeriod.end, current_start: s.currentPeriod.start, current_end: s.currentPeriod.end, source: "supplied normalized Radar period observations" },
    decision: { verdict: partial ? "partial_radar_period_comparisons" : "observed_radar_period_comparisons", headline: `${f.summary.increasedCategories} / ${f.summary.comparableCategories} comparable category pairs have increased supplied percentages.`, score: f.increasedCategorySharePercent, score_semantics: "Categories with increased supplied normalized percentage / comparable supplied category pairs (%). Not attack volume, intensity, risk or causal confidence.", confidence, counts: f.summary,
      rationale: ["Compare exact integer microunits only after matching supplied series, dimension, filter, underlying unit and explicit period identities, with percentage normalization on both sides.", "Deltas are percentage points. A missing category remains unknown; prior zero is valid, and percentages are never summed into traffic volume or relative growth.", "Confidence is comparable categories / supplied category union. L3/L7 values and independent BGP/outage time observations are not pooled into a threat estimate."] },
    sources: [...f.series.flatMap(r => [{ source: `supplied_${r.dimension}_previous`, status: sourceGap(r.previous) ? "degraded" as const : "ok" as const, records: r.previous.records.length }, { source: `supplied_${r.dimension}_current`, status: sourceGap(r.current) ? "degraded" as const : "ok" as const, records: r.current.records.length }]), { source: "supplied_context_events", status: eventGap(f.events) ? "degraded" : "ok", records: f.events.records.length }],
    degraded: partial ? [{ source: s.basis, code: "partial_data", reason: "Incomplete periods, unsupported normalization, unresolved comparisons or unknown contextual event metadata remain visible.", impact: "Only comparable supplied categories enter the share; context does not establish missing values, volume growth or causation.", confidence_penalty: 1 - confidence }] : [],
    affected, impact: "Series aliases identify supplied categories with percentage increases. Operational impact is unknown; the report establishes no attack or outage cause.", skillPath: "packages/cloudflare/src/tools/tl_weekly_threat_landscape/MIGRATION.md",
    rules: ["Provide one or two distinct selected dimensions, up to four categories per source period and six context events. Use non-sensitive aliases; collection, authorization, hidden filters and statistical provenance are not independently verified.", "Provide already-normalized period values in exact microunits. The analyzer does not aggregate raw time series, invent a fixed week, repair unknown fields or interpret nonpercentage values as percentages.", "Preserve all accepted data, disjoint category unions, exact indexes, zero values, signed offsets, differing durations, period gaps and reversed event chronology, including full unscored findings.", "There are no credentials, network requests, reconnaissance, probes, payloads, automatic remediation or persistence. Recommendations are informational only."], findings: f,
    nextAction: partial || affected.length ? { action: "Review the supplied category changes, period identities and independent event observations.", why: "Normalized percentage changes require source interpretation and do not establish traffic volume or operational cause." } : undefined,
  }, now);
}
