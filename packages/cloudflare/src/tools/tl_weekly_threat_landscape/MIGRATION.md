# Radar period-comparison snapshot

This additive offline adapter implements the approved batch46 v1 contract at base `e69c8946ef7f0b7e2bc69723da71470ffd1435c2`. Contract SHA-256: `f1aba9fa5406a6e22d39d6d3add9a8ba33cb0743a8c7dd7d804ee243da56eaac`.

The six existing legacy workflow files in this directory remain byte-for-byte unchanged. They are historical provenance, not a runtime dependency of this adapter. `snapshot.ts` imports only Zod and the shared snapshot protocol. It does not call a provider, read credentials, execute the legacy handler or write configuration. Runtime/catalog registration is handled separately from this package change.

The public input and findings schemas are strict and bounded. The analyzer returns either a complete findings-bearing `not_scored` result or a `validated_candidate` envelope; the shared qualification gate remains responsible for canonical publication validation. The caller provides already-normalized, non-sensitive observations. Nothing here attests to their provenance, authorization or completeness beyond the supplied selection.

## Purpose and boundaries

Existing catalog ID: `cloudflare/weekly_threat_landscape`.

Operator question: **How did the supplied normalized category percentages change between two explicitly selected periods, after matching series identity, dimension, filters, unit and source windows? What independent BGP/outage observations are timestamped in or outside those periods?**

The preserved legacy sums time-bucket percentages, invents a fixed seven-day split regardless of requested duration, converts missing values to zero and describes relative share changes as attack-volume growth. This contract instead compares directly supplied period/category percentage observations. It does not aggregate a raw time series or silently convert it into a period share. Callers must provide the already-normalized period observations and metadata. L3 and L7 stay separate; BGP/outage observations are independent context. No actual attack, traffic-volume growth, risk, causation, false-positive rate or operational impact is inferred.

Public MCP name / `TOOL`: `cf_radar_period_comparison_snapshot`.
Package export: `@hugr/cloudflare/radar-period-comparison-snapshot` → `./src/tools/tl_weekly_threat_landscape/snapshot.ts`.
Exports: `RadarPeriodComparisonInput`, `RadarPeriodComparisonFindings`, `assessRadarPeriodComparison`, `TOOL`.

## Scalars and exact input

All objects strict, every named property required. Alias is shared observationId (1–48 `[a-zA-Z0-9_-]`); Time is shared epochSeconds (1–4,102,444,800); `?` below means required nullable. State is complete/partial/unavailable. Identity is matched/mismatch/unknown.

Dimension is `l3_vector | l7_http_method | other | unknown`. Selected dimension permits only the first two. Normalization is `percentage | min0_max | other | unknown`. These are caller-normalized metadata labels, not inferred by looking at numeric values.

`valueMicrounits` is a nonnegative integer at most 1,000,000,000,000 or null. It represents the caller's reported normalized value multiplied by 1,000,000, exactly, without rounding by the analyzer. For a source explicitly labelled percentage, each known value must be ≤100,000,000. Thus a supplied percentage 50.168733 is represented as 50,168,733. Nonpercentage values remain accepted bounded raw evidence but are never interpreted as percentages. There is no coercion from strings or guessed unit conversion.

```ts
type Period = { start: Time, end: Time };
type PeriodSource = {
  state: State,
  seriesAlias: Alias?, dimension: Dimension,
  filterAlias: Alias?, unitAlias: Alias?, normalization: Normalization,
  observedAt: Time?, windowStart: Time?, windowEnd: Time?,
  records: Array<{ alias: Alias, valueMicrounits: integer 0..1000000000000 | null }> // max 4, unique alias
};
{
  scopeAlias: Alias,
  capturedAt: Time,
  basis: "supplied_radar_period_comparisons",
  previousPeriod: Period,
  currentPeriod: Period,
  series: Array<{ // 1 or 2; unique alias AND selected dimension
    alias: Alias,
    dimension: "l3_vector" | "l7_http_method",
    filterAlias: Alias,
    unitAlias: Alias,
    previous: PeriodSource,
    current: PeriodSource
  }>,
  events: {
    state: State, scopeAlias: Alias?, observedAt: Time?,
    records: Array<{ // max 6; unique alias
      alias: Alias,
      family: "bgp_hijack" | "bgp_leak" | "outage" | "other" | "unknown",
      startedAt: Time?, endedAt: Time?
    }>
  }
}
```

Both requested periods have end>start; previousPeriod.end≤currentPeriod.start. They may have different lengths or a gap; those facts remain explicit and never become an inferred fixed week. Reported source windows may be unknown or reversed; retain them and classify disagreement. Events can also have reversed chronology; retain rather than repair it.

For an unavailable PeriodSource: all aliases/times null, dimension unknown, normalization unknown, records empty. For unavailable events: scopeAlias and observedAt null, records empty. Source state complete describes only the caller's selection; omitted categories remain unknown, never zero or confirmed absent. A non-sensitive filterAlias must identify the complete selection/filter specification consistently across periods; the analyzer does not inspect or validate that hidden specification. The selected unitAlias identifies the underlying measurement basis, e.g. caller aliases for requests versus bytes; no cross-unit comparison occurs.

## Findings layout and exact derivation

Preserve every input field. Sort series by alias; sort each source's records by alias; sort event records by alias. All indices refer to canonical sorted arrays. Findings extend the input shape as specified here; there are no unspecified derived fields.

At top level add:

```ts
previousDurationSeconds: integer >0;
currentDurationSeconds: integer >0;
periodGapSeconds: integer >=0;
equalPeriodDurations: boolean;
summary: Summary;
increasedCategorySharePercent: number 0..100 | null;
categoryComparisonCoverage: number 0..1 | null;
dataQuality: State;
```

Durations equal end−start, gap=current.start−previous.end, equality compares those exact durations. They do not change individual comparisons once each source matches its own explicitly requested window.

Each PeriodSource adds:

```ts
seriesIdentity: Identity;
dimensionIdentity: Identity;
filterIdentity: Identity;
unitIdentity: Identity;
windowIdentity: Identity;
observedOffsetSeconds: integer | null;
windowStartOffsetSeconds: integer | null;
windowEndOffsetSeconds: integer | null;
windowDurationSeconds: integer | null;
```

Alias identities compare exact actual aliases to the containing series's selected alias/filterAlias/unitAlias; null → unknown. dimension unknown → unknown, exact selected label → matched, any other known label → mismatch. WindowIdentity is mismatch if either known reported boundary differs from the corresponding requested boundary; else unknown if either boundary is null; otherwise matched. Offsets subtract capturedAt from the corresponding supplied time. Window duration is end−start if both reported boundaries exist, even when negative; otherwise null. Future offsets remain signed and do not alone imply stale/invalid data.

Each series additionally has `categories`, `summary`, `increasedCategorySharePercent` and `comparisonCoverage`. Category aliases are the sorted union of both source record aliases (max 8). Each category finding is exactly:

```ts
{
  alias: Alias,
  previousIndex: integer 0..3 | null,
  currentIndex: integer 0..3 | null,
  direction: "increased" | "decreased" | "unchanged" | "unknown",
  comparisonReason: Reason,
  deltaMicrounits: integer -100000000..100000000 | null,
  deltaPercentagePoints: number -100..100 | null
}
```

Raw values remain in the source records; category references must resolve exactly to them. There is no lossy omission or duplicate inferred record. A category present in one period only stays unresolved, including when the other collection is complete.

The first satisfied reason applies, in this exact order:

1. previous_source_unavailable
2. current_source_unavailable
3. previous_series_mismatch
4. current_series_mismatch
5. previous_dimension_mismatch
6. current_dimension_mismatch
7. previous_filter_mismatch
8. current_filter_mismatch
9. previous_unit_mismatch
10. current_unit_mismatch
11. previous_window_mismatch
12. current_window_mismatch
13. previous_series_unknown
14. current_series_unknown
15. previous_dimension_unknown
16. current_dimension_unknown
17. previous_filter_unknown
18. current_filter_unknown
19. previous_unit_unknown
20. current_unit_unknown
21. previous_window_unknown
22. current_window_unknown
23. previous_normalization_other (min0_max or other)
24. current_normalization_other (min0_max or other)
25. previous_normalization_unknown
26. current_normalization_unknown
27. previous_category_not_supplied (previousIndex null)
28. current_category_not_supplied (currentIndex null)
29. previous_value_unknown (resolved value null)
30. current_value_unknown (resolved value null)
31. comparable

The identity reasons inspect the derived identity values above. Normalization percentage is required on both sides. If comparable, deltaMicrounits=current.valueMicrounits−previous.valueMicrounits, deltaPercentagePoints=deltaMicrounits/1,000,000, and direction follows the sign of the exact integer delta; otherwise both deltas are null and direction unknown. Zero→positive, positive→zero and zero→zero all remain determinate. Never compute relative percent growth or divide by the prior value. Partial source state does not erase a supplied comparable category; it affects data quality.

Exact per-series summary keys:

```ts
{
  previousRecords, currentRecords,
  previousKnownValues, currentKnownValues,
  categories, comparableCategories,
  increasedCategories, decreasedCategories, unchangedCategories, unresolvedCategories
}
```

Records count raw rows, knownValues count nonnull raw values, categories is the union size; comparison counts count direction labels. comparableCategories sums increased/decreased/unchanged; unresolved is categories−comparable. Per-series increasedCategorySharePercent is shared pct(increasedCategories, comparableCategories) or null with zero denominator. comparisonCoverage is comparableCategories/categories or null for an empty union.

Events adds `scopeIdentity` (compare events.scopeAlias to top scopeAlias) and `observedOffsetSeconds`. Each event retains all raw fields and adds:

```ts
startedOffsetSeconds: integer | null;
endedOffsetSeconds: integer | null;
durationSeconds: integer | null;
chronology: "ordered" | "reversed" | "start_unknown" | "end_unknown";
startPeriod: "previous" | "current" | "gap" | "outside" | "unknown";
```

Offsets subtract capturedAt. Duration is endedAt−startedAt if both known, else null, retaining negative values. Chronology: startedAt null → start_unknown; otherwise endedAt null → end_unknown; otherwise end≥start → ordered, else reversed. No null end is interpreted as ongoing. StartPeriod is unknown for null startedAt, previous if previous.start≤start<previous.end, current if current.start≤start<current.end, gap if previous.end≤start<current.start, otherwise outside. This is a raw time classification, independent of events.scopeIdentity, end time, family or primary comparison. Endpoint equality uses these exact half-open intervals; no clipping or temporal association with share changes.

Exact global Summary keys:

```ts
{
  series, previousRecords, currentRecords, previousKnownValues, currentKnownValues,
  categories, comparableCategories, increasedCategories, decreasedCategories,
  unchangedCategories, unresolvedCategories,
  events, bgpHijackEvents, bgpLeakEvents, outageEvents, otherEvents, unknownFamilyEvents,
  rawPreviousStartEvents, rawCurrentStartEvents, rawGapStartEvents,
  rawOutsideStartEvents, unknownStartEvents,
  orderedChronologyEvents, reversedChronologyEvents, unknownEndEvents
}
```

The first 11 counters sum the per-series values (series counts containing series). Remaining counters count raw event family/startPeriod/chronology labels; unknownStartEvents counts startPeriod unknown, unknownEndEvents counts chronology end_unknown. No event counter or raw numeric value enters the primary score. Global increasedCategorySharePercent is pct(global increasedCategories, global comparableCategories), or null if no comparable category. Global categoryComparisonCoverage is comparable/categories, or null for no category. This equally counts supplied comparable category pairs; it does not pool L3/L7 underlying traffic or calculate an aggregate threat level.

## Exact quality and no-score semantics

Data quality unavailable iff every previous/current PeriodSource and events source is unavailable. Otherwise partial iff any of the following holds; otherwise complete:

- A PeriodSource has state not complete, any of its five identities not matched, normalization not percentage, observedAt null, or any raw value null.
- Any category direction is unknown.
- Events state not complete, scopeIdentity not matched, observedAt null, or an event has family unknown, startedAt null, endedAt null, or reversed chronology.

Known `other` event family, unequal requested period durations, a positive requested-period gap and known future timestamps do not independently create a gap. These facts remain explicit context. Data quality can be partial with full category comparison coverage because event context is independent.

If increasedCategorySharePercent is null, return `kind:"not_scored", reason:"insufficient_evidence"` with the complete findings, including all nonpercentage values, wrong scopes, unpaired categories and events. Zero increases over a nonzero comparable denominator is a scored zero. Empty sources never imply no attacks, no BGP anomalies or no outage outside the supplied selection.

## Validation, report and tests

The findings schema must reconstruct the complete strict input and demand exact canonical derivation of every identity, ordering, source field, category reference, delta, direction, reason, count, ratio, offset, duration, event classification and quality. Do not validate only aggregate counts or tolerate dropped observations. Invalid inputs are rejected without echo.

Scored envelope uses shared snapshotReport/hugr/1. Verdicts: `observed_radar_period_comparisons` and `partial_radar_period_comparisons`. Score semantics: categories with increased supplied normalized percentage / comparable supplied category pairs (%); not attack volume, intensity, security risk or causal confidence. Confidence is categoryComparisonCoverage. Affected aliases are the containing selected series aliases with at least one increased category, sorted and unique; their operational impact remains unknown. No onset, history, cost, collection or remediation claims. Join source records are actual accepted counts. Optional next action is informational source/period review with empty command/api_call and mutating:false.

Keep the 20,000-byte canonical publication cap unchanged. Measure dense, degraded-dense, sparse, mixed and fully unscored cases with two series, four records per period, six events, 48-character aliases, maximum numeric lengths and the longest reason path. Missing-side unions must use disjoint category names to reach the actual maximum eight categories per series. Never trim accepted data or enlarge the cap silently.

The accompanying tests cover: integer positive/negative/zero deltas, prior zero, nonpercentage data, every identity and reason precedence, explicit windows including partial-known mismatch, different durations and gaps, incomplete pairs without fabricated zero, complete empty versus unavailable, exact alias union/indexes, partial positive comparisons, each event family and half-open time boundary, independent scope/chronology, raw future/reversed timestamps, strict counts/deltas/quality recomputation and key-order behavior, invalid/oversized/duplicate input, all serialization bounds and full unscored evidence. Full Cloudflare typecheck/suite must run on the finished implementation with complete markers retained. Source review only establishes providerCalls:0.

## Verified official sources (read 2026-12-12)

- https://developers.cloudflare.com/api/radar/attacks/layer3/methods/timeseries-groups/ — distributions, normalization metadata, series windows and explicit comparison periods. Official response examples expose fractional percentage strings, not raw attack counts.
- https://developers.cloudflare.com/api/typescript/resources/radar/subresources/attacks/subresources/layer3/ — current dimensions, normalized values and units metadata.
- The existing preserved `tl_weekly_threat_landscape/handler.ts` is provenance for the supplied BGP/outage families and the legacy arithmetic being narrowed. This contract does not declare the legacy API shape authoritative for current live collection.

This is a normalized supplied-observation interface, not a raw API response parser. The caller must produce correct category percentages for each stated period; the analyzer does not establish their statistical provenance or weighting.

## Verification receipt

The first provider typecheck (`corepack pnpm --filter @hugr/cloudflare typecheck`) and first complete verbose suite (`corepack pnpm --filter @hugr/cloudflare test --reporter=verbose`) both exited 0. The suite passed **514 tests in 32 files**, including the preserved 411-test/30-file baseline and 103 new tests in the two snapshot files. No repeat execution was needed to obtain markers.

This adapter contributes **62 tests**. The original verbose log contains one `HUGR_RADAR_PERIOD_COMPARISON_BOUND` receipt with the full maximum dimensions and `aliasLength: 48`. Complete envelope sizes are measured with the unchanged canonical 20,000-byte limit; unscored sizes include the complete `hugr/unscored/1` outer response.

| Case | Serialized bytes |
| --- | ---: |
| Dense input | 4,440 |
| Dense scored | 13,941 |
| Degraded dense scored | 14,324 |
| Sparse unscored | 11,532 |
| Mixed scored | 15,969 |
| Fully unscored | 11,608 |

`providerCalls: 0` is established by source review only (`providerCallBasis: "source_review_only"`), not network tracing. All six legacy files in this directory match their frozen pre-implementation bytes and Git blobs. The handoff records both contract hashes, all changed blobs, both original logs and the unchanged legacy identities.
