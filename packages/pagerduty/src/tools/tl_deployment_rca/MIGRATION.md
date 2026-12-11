# Change window association — offline migration contract

- Catalog ID: `pagerduty/deployment_rca`.
- MCP name: `pd_change_window_association_snapshot`.
- Export: `@hugr/pagerduty/change-window-association-snapshot`.
- Qualification scope: bounded offline snapshot only. The original `pd_deployment_rca` handler, metadata, schemas, types, verdict code and regression tests remain preserved and unqualified for live MCP use.

## Operator question and source slice

Which supplied changes fall in the selected review window around a supplied event, how do their times compare, and which observations lack enough time evidence to compare?

The imported handler contains `computeRankedChangeEvents` and `computeDeploymentTimeline`: timestamp differences, chronological order and event-window membership. This supplemental implementation isolates that observable arithmetic. The original proximity-based causal verdicts, MTTR analysis, onset detection, cross-provider joins, financial estimates and suggested remediation are outside this contract.

## Inputs and bounds

All objects are strict. `scopeAlias` and change aliases use the shared anonymous identifier contract: 1–48 ASCII letters, digits, underscores or hyphens. The `changes` array contains zero through 24 unique aliases. Duplicate timestamps remain valid separate observations. The snapshot does not accept real incident or service identities, change content, commit identifiers, URLs, credentials or raw logs.

`basis` is exactly `supplied_common_origin_change_offsets`. The operator attests that every known event and change offset uses the same origin, seconds unit and selected software observation period. The tool does not establish provenance or align independent clocks.

`windowSeconds` is an integer from 1 through 2,678,400 (31 days). Known offsets lie in the closed coordinate range `[0, windowSeconds]`. `eventOffsetSeconds` and each change's `offsetSeconds` are required nullable fields; null means unavailable time. Zero is a known coordinate. `capturedAt` is bounded capture metadata in epoch seconds, not an event time or assessment clock.

`beforeSeconds` and `afterSeconds` are nonnegative integer radii bounded by 2,678,400. Their sum must fit `windowSeconds`. With a known event, both concrete review endpoints must also fit the coordinate window. With an unknown event, radii remain in findings but concrete review endpoints are null. Both radii may be zero.

`selectionState` is `complete` or `partial` and describes operator-attested selection completeness. Selection completeness and timestamp availability are independent: a complete selection can contain unavailable change times. Empty selections are valid and retain their selection state.

## Exact temporal semantics

The review window includes both endpoints:

`[eventOffsetSeconds - beforeSeconds, eventOffsetSeconds + afterSeconds]`.

For comparable times, `signedDeltaSeconds = changeOffsetSeconds - eventOffsetSeconds`. Each row has exactly one classification:

| Classification | Meaning |
| --- | --- |
| `before_window` | Delta is below the negative before radius. |
| `within_before_event` | Delta is negative and within the inclusive before bound. |
| `at_event` | Delta is exactly zero. |
| `within_after_event` | Delta is positive and within the inclusive after bound. |
| `after_window` | Delta exceeds the after radius. |
| `unknown_event_time` | Change time is known; event time is unavailable. |
| `unknown_change_time` | Event time is known; change time is unavailable. |
| `unknown_both_times` | Both times are unavailable. |

Known change offsets sort numerically, then by locale-independent alias order. Unknown change times follow known times and sort by alias. This preserves known chronology even when the event time is unavailable. All rows and all supplied coordinates remain in findings; the tool does not silently truncate evidence.

`nearestBeforeInWindowAliases` includes every alias tied at the closest negative delta **inside the review window**. `nearestAfterInWindowAliases` does the same for the closest positive delta **inside the review window**. `atEventAliases` retains every exact-time tie. All three alias sets sort lexically. Changes outside the review window never enter the nearest sets. Empty sets mean no qualifying observation was supplied; they do not establish an absence of actual changes.

## Score, coverage and missing evidence

`inWindowSharePercent = 100 × withinWindow / comparable`, rounded using the shared `pct` helper to two decimal places. Comparable changes require both the supplied event time and their supplied change time. Unknown times do not enter the denominator. A nonempty comparable selection entirely outside the review window receives a legitimate score of zero.

The score describes temporal membership of the supplied selection. It establishes no causal probability, relevance, incident impact, service health or completeness. Nearest-time sets are chronological evidence, not a causal ranking. The envelope reports no affected resources, inferred onset, correlations, monetary estimates or operational actions.

The successful envelope's `confidence` and findings' `coverage.comparableChangeFraction` measure `comparable / selected`; they are not calibrated probabilities. The coverage fraction is null for an empty selection. Partial selection, an unavailable event time or any unavailable change time makes `coverage.state` partial. A partial selection with all times present has comparison coverage 1 and remains degraded because missing selections are unmeasured.

When no comparable denominator exists, the analyzer returns `not_scored` with all typed findings. Cases include an unknown event, all unknown change times and an empty selection. The runtime adapter uses `UnscoredSnapshotFailure` to publish the `hugr/unscored/1` record. Known offsets, chronology, selection state, radii, any known review endpoints, exact counts and distinct missing-time reasons are retained without inventing a score or successful envelope.

## Verification and limits

The analytical suite covers inclusive bounds, equality, zero and maximum coordinates, nearest ties, genuine scored zero, partial selections, every missing-time case, complete and partial empty selections, strict validation, permutation invariance and publication-clock independence. A 24-row maximum-alias fixture retains all nearest-time ties and serializes both scored and unscored records under the 20,000-byte publication bound. The executed fixture emitted `HUGR_EVENT_CHANGE_ENVIRONMENT`: 8,482 scored envelope bytes and 4,152 unscored payload bytes.

`providerCalls: 0` records source inspection of this pure module: it imports no provider adapter and issues no provider call. It is not a claim of measured network tracing. The [qualification record](../../../../../evidence/pagerduty/change_window_association_snapshot.md) records 21 analytical cases, full scored/unscored stdio findings and [candidate Foundation CI](https://github.com/gustavomhss/hugr_mcp/actions/runs/48819567216), which passed 18/18 jobs. The exact production-registration commit and final 58-tool standalone gate are recorded in [PR #29](https://github.com/gustavomhss/hugr_mcp/pull/29) before merge.

This implementation adds a snapshot entry point and preserves the original live implementation. It does not qualify live collection or prove the supplied selection's provenance, completeness, clock alignment or operational relevance.
