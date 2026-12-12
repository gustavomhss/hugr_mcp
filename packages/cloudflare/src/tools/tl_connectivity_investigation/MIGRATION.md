# Fleet interval and WARP-event association — bounded offline qualification

The preserved connectivity handler requests DEX tests, fleet time series, WARP changes, tunnels and Gateway configuration. It requires DEX even for a disconnection investigation, calculates fleet deltas in the order received, flags a fixed disconnected-count delta above 10, and associates raw events within a fixed 60-second radius. Its region filter affects event grouping but not the raw events used for association. It can turn temporal coincidence into a WARP-triggered-failure label, replace optional fetch failures with empty collections, classify unknown tunnel states as degraded and trim the report to a token budget.

The six original handler, handler-test, schema, type, metadata and index files remain unchanged and unqualified. This snapshot qualifies a narrower question: **which supplied WARP events are associated with the caller-selected fleet observation intervals at a focal location, and which numeric differences between the two observations are known?** DEX latency, tunnel state, Gateway configuration, reachability, degradation and incident cause are outside this contract.

## Public API and execution boundary

| Item | Value |
| --- | --- |
| Existing catalog ID | cloudflare/connectivity_investigation |
| MCP name | cf_fleet_interval_event_association_snapshot |
| Explicit export | @hugr/cloudflare/fleet-interval-event-association-snapshot |
| Public symbols | TOOL, FleetIntervalEventAssociationInput, FleetIntervalEventAssociationFindings, assessFleetIntervalEventAssociation |
| Qualification scope | offline_snapshot |
| Successful envelope | hugr/1 |
| Full unscored runtime evidence | hugr/unscored/1, through explicit opt-in |

The analyzer imports Zod and shared offline snapshot primitives only. It does not request provider data, load credentials, read files, discover resources, execute code, probe a host, scan a network, change configuration, persist events or perform remediation. The caller supplies authorized and consistently normalized observations. Alias syntax does not authenticate provenance, authorization or anonymization.

## Strict normalized input

Every field is required, and every object rejects additional fields. Top-level fields are scopeAlias, locationAlias, capturedAt, basis (exactly supplied_fleet_interval_change_events), intervals and events.

Aliases use 1–48 ASCII letters, digits, underscores or hyphens. Known timestamps are integer epoch seconds from 1 through 4,102,444,800. Known device counts are integers from 0 through 1,000,000,000. Nullable fields retain explicit unknown observations without coercion.

| Source | Shape |
| --- | --- |
| intervals | state and at most **8** records |
| Interval row | alias, nullable locationAlias, previous, current |
| Each previous/current observation | Nullable observedAt, connectedCount, disconnectedCount |
| events | state and at most **8** records |
| Event row | alias, nullable locationAlias, nullable occurredAt, reportedType, nullable deviceAlias |

Source state is complete, partial or unavailable; unavailable sources must have empty records. Complete describes only the caller-selected observations. It does not certify provider paging, retention, account inventory, authorization or event delivery.

Event type is the declared normalized category connected, disconnected, reauth, other or unknown. The analyzer does not interpret an event label as a successful state transition. Device alias and reported type remain context independent of temporal membership.

Aliases are unique within each source, with independent namespaces across sources. Multiple explicit intervals can share the same timestamps; none are silently merged or deduplicated. Each previous/current pairing is supplied by the caller. The analyzer does not infer adjacency, sort a fleet time series into new pairs, resample counts or construct a missing baseline. Reversed or missing timestamps are accepted as evidence.

There are no dedicated fields for raw hosts, addresses, URLs, packet or traffic content, credentials, provider responses, commands or remediation instructions.

## Canonical retained findings

Both collections sort by ASCII row alias without mutating input. Every input observation and source state survives, including rows with a different location, unknown metadata or invalid temporal ordering. Location equality is exact and case-sensitive against the focal locationAlias.

Each interval adds:

| Field | Meaning |
| --- | --- |
| locationIdentity | matched, mismatch or unknown |
| previousOffsetSeconds, currentOffsetSeconds | Known timestamp minus capture time; otherwise null |
| elapsedSeconds | Current time minus previous time when both are known, including zero and negative values |
| intervalOrder | forward, same_time, reversed or unknown |
| connectedDelta, disconnectedDelta | Current minus previous numeric count when both counts are known; otherwise null |
| disconnectedComparison | higher, equal, lower or unknown, derived only from the numeric disconnected-count difference |
| matchedEventIndexes, unresolvedEventIndexes | Exact sorted canonical indexes of matching or unresolved event pairs |
| eventPresence | observed_match, no_match_in_supplied_selection or unknown |

Each event adds locationIdentity, occurredOffsetSeconds, matchedIntervalIndexes, unresolvedIntervalIndexes and association (matches, does_not_match or unknown).

All indexes refer to the corresponding canonical collection, and both witness directions agree. Known nonmatching pairs are the complement of matching and unresolved indexes in the bounded Cartesian domain. Raw times and locations remain available for interpreting every pair without duplicating a 64-row object table.

Count differences are independent of association. Missing timestamps, reversed time order, a different location or a lack of event matches do not erase known deltas. A numerically higher current count does not establish a temporally valid increase, an incident, a spike, a rate or a cause. Connected counts never supply a missing disconnected count.

## Explicit inclusive time bounds and pair precedence

For each interval/event pair, the time window is exactly **[previous.observedAt, current.observedAt]**.

- Both borders are included.
- Equal endpoints form a valid point; an event at that timestamp is inside.
- Reversed bounds or either missing endpoint leave temporal membership unknown.
- A single known endpoint does not establish a temporal exclusion.
- There is no fixed tolerance, implicit 60-second radius, wall-clock filter or inferred onset.

Pair classification has this precedence:

1. If the interval or event has a known location different from the focus, the pair is a **nonmatch**, including when times are unknown.
2. Otherwise, when both endpoints are known and ordered and the event time is known, a time strictly outside the window establishes a **nonmatch**, even when a location is unknown.
3. When both locations match and the known event time lies within a valid inclusive window, the pair **matches**.
4. Every other pair remains **unresolved**.

Positive witnesses remain valid under partial selections. Future timestamps participate in the same explicit comparisons and retain their signed capture offsets; they make contextual quality partial without being removed or converted to unknown. Accepted capture offsets and elapsed differences are bounded by ±4,102,444,799 seconds.

## Aggregate association and presence

An interval with at least one matching event has observed_match, including under a partial event source. With no matches, a complete supplied event selection and no unresolved event pairs yield no_match_in_supplied_selection. Every other no-match state remains unknown. This presence label does not establish provider-wide absence.

An event with at least one matching interval has matches, including under partial interval coverage. With no matches:

- A known event location different from the focus establishes does_not_match, regardless of interval-source availability.
- Otherwise, a complete supplied interval selection with no unresolved interval pairs establishes does_not_match.
- All remaining cases are unknown.

A complete empty interval selection contains no candidate interval, so supplied events can be determinate nonmatches even when metadata is unknown. A partial or unavailable empty selection leaves a focal or unknown-location event unresolved. A known different event location remains an explicit exclusion. Collection state and raw metadata remain visible in each case.

## Summary, descriptive score and independent quality

The exact summary fields are:

- intervals, knownConnectedDeltas, knownDisconnectedDeltas, higherDisconnectedPairs, equalDisconnectedPairs, lowerDisconnectedPairs, unknownDisconnectedPairs.
- forwardIntervals, sameTimeIntervals, reversedIntervals, unknownTimeIntervals.
- events, matchedEvents, nonmatchingEvents, unknownEvents, determinateEvents.
- matchedPairs, nonmatchingPairs, unresolvedPairs.

Count-difference totals describe every supplied interval, including mismatched or temporally unresolved rows. Temporal-order totals partition all intervals. The three pair totals partition the complete supplied domain of at most 8 × 8 pairs. Each event contributes once to event-level totals, even when it matches several intervals.

determinateEvents = matchedEvents + nonmatchingEvents.

associationSharePercent and decision score are **matched events / determinate events × 100**, rounded to two decimal places when that denominator exists. This is an association share across the supplied event selection, including known exclusions. It is not disconnection frequency, failure probability, health, reachability or causation.

associationCoverage and decision confidence are the exact **determinate events / all supplied events** fraction. Empty events yield null coverage; a nonempty entirely unresolved selection has coverage zero. Confidence is numerical evidence coverage, not calibrated certainty.

dataQuality is:

- **Unavailable:** both sources are unavailable.
- **Complete:** both sources are complete; every interval has the matching location, four known count fields and known, ordered, nonfuture timestamps; every event has the matching location, a known nonfuture time, a known device alias and a reported type other than unknown.
- **Partial:** every other case.

The other reported-type category is known normalized context. Same-time intervals are valid and do not themselves degrade quality. Known different locations, including otherwise excluded rows, degrade contextual quality. Numerical coverage can be one while metadata is partial; a zero numerical confidence penalty does not hide those independent gaps.

The strict findings schema reconstructs the strict input and recomputes every identity, signed offset, ordering, numeric delta, witness in both directions, aggregate, share, coverage and quality classification. It cannot attest that the caller's retained observations are true.

## Complete unscored evidence

Without a determinate event denominator, the analyzer returns not_scored, reason insufficient_evidence and complete typed findings. Every interval, event, count, known difference, temporal inconsistency, source state and witness remains present.

Empty complete evidence retains complete quality and null share/coverage. Two unavailable sources retain unavailable quality. A nonempty entirely unresolved event selection keeps null share and zero coverage. An explicitly determined no-match selection can produce a genuine score of zero. None of these states is substituted for another.

## Validation and publication boundary

The handwritten provider oracle includes two intervals sharing the border at 200, three matched events, two known exclusions and one unresolved event. It yields **score 60**, exact **coverage 5/6**, four matched pairs, seven nonmatching pairs and one unresolved pair. The full unscored oracle retains both intervals and known deltas while its single event has unknown location inside one interval.

Tests cover inclusive edges, point intervals, reversed/missing times, known exclusion precedence, reciprocal witnesses, partial selections, empty/unavailable distinctions, numeric deltas independent of association, future timestamps, metadata gaps, case-sensitive locations, canonical ASCII order, immutability, strict input rejection and forged findings.

Maximum-cardinality fixtures retain all eight intervals and eight events, maximum-length aliases, extreme counts, both signs of the accepted capture offsets, dense and sparse domains, mixed metadata and the complete unscored outer record. HUGR_FLEET_INTERVAL_EVENT_ASSOCIATION_BOUND records measured UTF-8 sizes from the full provider-suite run. The fixed report clock is 2026-01-01T00:00:00Z.

The first local validation passed Cloudflare typecheck and the full verbose provider suite: **302 tests in 27 files**, including **41 new tests** in this snapshot file. The measured input is **4,594 bytes**. Full scored envelopes measured **14,103 bytes** for the dense future fixture, **13,643 bytes** for the dense past fixture, **14,051 bytes** for the sparse fixture and **13,765 bytes** for the mixed fixture. The full unscored outer object measured **8,806 bytes**. All fixtures retain eight intervals, eight events and 48-character aliases; the pair domain is 64. The marker reports providerCalls 0 with providerCallBasis source_review_only.

Validation log SHA-256 receipts: typecheck **92c3e7b52367fe63f6aa8154f3865e7afa8a3512c38ab6d596bb540fc3e1ae35**; full verbose suite **fe0157b4ad018c8c75456ad4c69600a3c73232ae3471c1e9ab5bb9ee93baed19**. These are local qualification receipts, not claims of published runtime or CI validation.

The unchanged **20,000-byte cap applies to the complete canonical scored envelope or complete unscored outer object**. It does not cap duplicated text-plus-structured MCP transport. Oversized results fail explicitly; accepted evidence is never trimmed. Measurements cover specified fixtures, not an exhaustive mathematical maximum, token estimate, latency benchmark or model-utility comparison.

Provider-call absence is determined by source review, not a network trace. Shared runtime admission and cooperative cancellation semantics remain unchanged. Live collection, permissions, paging, retries, rate limits and upstream cancellation are outside qualification. Candidate official-client checks, complete Foundation CI and explicit final registration/install gates remain separate prerequisites for publication. MIT, free, standalone and self-hosted use is unchanged.
