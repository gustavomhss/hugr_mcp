# Route configuration comparison — offline snapshot

- Existing catalog ID: `vercel/route_exposure_audit`.
- Explicit MCP name: `vercel_route_configuration_comparison_snapshot`.
- Export: `@hugr/vercel/route-configuration-comparison-snapshot`.
- Public symbols: `TOOL`, `RouteConfigurationComparisonInput`, `RouteConfigurationComparisonFindings`, `assessRouteConfigurationComparison`.
- Contract: `hugr/1`; qualification scope: `offline_snapshot`.

## Operator question

Among supplied intended route configurations, which have a corresponding observation that agrees with the requested type, destination and method set? Which differ, have an explicitly absent route, or remain unresolved? Keep independent header-name context, identity discrepancies, missing lookups and unused observations available for review.

The composite checks a project/route identity tuple before comparing configuration, computes exact method-set differences, and separates determinate deviations from unknown evidence. A header key is configuration context only. This snapshot does not infer authentication enforcement, authorization or public exposure.

## Strict supplied domain

Every input property is required. Every object and discriminated variant rejects additional properties. There are no implicit defaults.

The top-level input has `scopeAlias`, `capturedAt`, basis `supplied_route_configuration_expectations`, `expectations` and `lookups`. Aliases contain 1–48 ASCII letters, digits, underscores or hyphens. `capturedAt` is an integer epoch second from 1 through 4,102,444,800. It is retained context, with no freshness, age, validity or time-window interpretation.

Both collections have a `state` of `complete`, `partial` or `unavailable`, and at most **8 records**. An unavailable source must have an empty list. Complete describes the supplied selection, not verified API paging, all projects or every route in an account. A clipped intended selection must remain partial. Scope consistency, authorized provenance and anonymization are caller obligations that syntax cannot establish.

### Expectations

Each expected route contains `projectAlias`, `routeAlias` and three explicitly represented criteria:

| Criterion | Allowed representation |
| --- | --- |
| `type` | `{state: specified, value: redirect/rewrite/header/other}` or `{state: not_requested}` |
| `destination` | `{state: alias, alias}`, `{state: none}` or `{state: not_requested}` |
| `methods` | `{state: specified, values: [...]}` or `{state: not_requested}` |

At least one criterion must be requested. An expectation declares that its route should be present; a confirmed-absent observation therefore constitutes a determinate deviation without inventing individual type, destination or method comparisons.

`none` is an explicit expectation of no configured destination, not unknown data. `not_requested` is a deliberate choice to omit a comparison, and is retained even when a lookup is absent, unknown or mismatched. The `other` route kind compares a declared normalized category; it does not assert equality of two original provider type strings.

Methods are a set of up to 9 unique values: `CONNECT`, `DELETE`, `GET`, `HEAD`, `OPTIONS`, `PATCH`, `POST`, `PUT`, `TRACE`. A known empty set means exactly the configured empty list supplied. It is never interpreted as all methods, no traffic or effective method handling.

Expectation uniqueness is the tuple `(projectAlias, routeAlias)`. The same route alias may appear in different projects. Tuple encoding is collision-free; pairs such as `("a_b", "c")` and `("a", "b_c")` remain distinct.

### Route lookups

Each lookup contains:

| Field | Meaning |
| --- | --- |
| `requestedProjectAlias`, `requestedRouteAlias` | Composite key under which the lookup was performed |
| `outcome` | `found`, `confirmed_absent` or `unknown` |
| `returnedProjectAlias`, `returnedRouteAlias` | Independently observed identities, nullable where permitted |
| `type` | `redirect`, `rewrite`, `header`, `other` or `unknown` |
| `destination` | Explicit `alias`, explicit `none` or `unknown` |
| `methods` | `{state: known, values: [...]}` or `{state: unknown}` |
| `headers` | Source state and up to 4 unique normalized header names |

A found lookup requires a returned route alias. Its returned project alias may be null, retaining unresolved project identity. Non-found outcomes require both returned identities to be null, type/destination/methods unknown, and headers unavailable with an empty name list. These required placeholders do not assert absence of configuration.

Header names use 1–48 lowercase ASCII characters matching `[a-z][a-z0-9-]*`. There are no header values. Names must be normalized by the caller and unique; duplicate or uppercase names are rejected rather than silently transformed. A partial header source may retain known names; an unavailable one must be empty. Header source completeness affects contextual quality, not configuration comparison or the score.

A lookup is unique by its requested project/route tuple. Explicit confirmed absence must not stand in for a failed, denied, omitted or unavailable lookup. Raw paths, source regexes, destination URLs, provider payloads, credentials and header values have no accepted fields.

## Identity resolution and retained witnesses

Expectations sort by project alias then route alias using ASCII order. Lookups sort by requested project alias then requested route alias. Methods and header-name sets sort by ASCII value. Every accepted row and field is retained; no selected or unused observation is trimmed.

Each expectation retains a `lookupIndex`, and each lookup retains a reverse `expectationIndex` or null. The requested tuple selects the row; returned identities never redirect a lookup to a different expectation. Used lookup counts include records whose outcomes or identities are unusable for comparison. Unused rows remain in the findings with all their metadata.

For found lookups, `routeIdentity` and `projectIdentity` are evaluated independently against the requested aliases. Route identity is matched or mismatched; project identity can also be unknown. For non-found outcomes both identities are not applicable.

| Evidence | `lookupResolution` |
| --- | --- |
| Missing lookup and unavailable source | `source_unavailable` |
| Missing lookup and complete/partial source | `not_supplied` |
| Explicit unknown outcome | `lookup_unknown` |
| Explicit confirmed absence | `confirmed_absent` |
| Found, returned route differs | `route_identity_mismatch` |
| Route matches, returned project unknown | `project_identity_unknown` |
| Route matches, returned project differs | `project_identity_mismatch` |
| Both returned identities match | `matched` |

Route mismatch takes precedence in the selected resolution while both independent identity witnesses remain visible. An absent row in a complete list does not become a confirmed-absent lookup.

## Requested configuration comparison

Each expectation has `typeComparison`, `destinationComparison` and `methodsComparison`, each one `match`, `mismatch`, `unknown` or `not_requested`.

- An unrequested criterion always remains `not_requested`.
- A requested criterion remains unknown unless the lookup has both identities matched and the relevant observation is known.
- Types compare the declared normalized enums. Destination aliases compare exactly and case-sensitively; explicit absence is distinct from unknown.
- Methods compare exact sets. `missingMethods` is expected minus observed; `unexpectedMethods` is observed minus expected. Both arrays are populated only for a known requested method comparison, including known empty arrays. Otherwise both are null.

The resulting `configurationState` follows these rules:

1. An explicit confirmed-absent lookup produces `confirmed_absent`; requested field comparisons remain unknown.
2. Any known requested mismatch produces `differs`, even when another requested criterion is unknown.
3. When both identities match and every requested criterion is known and equal, the state is `matches`.
4. All other cases are `unknown`.

Header names and unrequested metadata cannot turn an unknown criterion into a match or mismatch. Unknown metadata may degrade context without erasing a known deviation or agreement.

## Descriptive ratio and independent quality

The summary contains `expectedRoutes`, `matchedRoutes`, `differentRoutes`, `absentRoutes`, `unknownRoutes`, `determinateRoutes`, `suppliedLookups`, `usedLookups` and `unusedLookups`.

`determinateRoutes = matchedRoutes + differentRoutes + absentRoutes`.

The score, `deviationSharePercent`, is **(different routes + explicitly absent routes) / determinate supplied expected routes × 100**, rounded to two decimal places. Each expectation contributes once, irrespective of how many criteria it requests or how many fields differ. This is a descriptive configuration comparison, not a security score, exposure probability, authentication result or provider-wide rate.

`comparisonCoverage` and scored confidence are the exact **determinate expected routes / supplied expected routes** fraction, without rounding. A nonempty unresolved selection has zero coverage; an empty selection has null coverage. Source declarations of partial coverage do not invalidate independently known comparisons inside the supplied subset.

`dataQuality` is independent of the numerical ratio:

- **Unavailable:** both sources are unavailable.
- **Complete:** both sources are complete; every expectation is determinate; every found lookup has both returned identities matched, known type/destination/methods and complete headers. This includes found lookups that are not used by any expectation. Explicit absence is accepted with its required placeholders.
- **Partial:** every other case, including explicit unknown outcomes, unused identity discrepancies or unknown/unavailable metadata.

The strict findings schema reconstructs the input and recomputes canonical order, tuple identities, forward/reverse indices, comparison states, method differences, summary, share, coverage and quality. It cannot attest the provenance or truth of the supplied raw observations.

## Unscored evidence

When no expected route is determinate, the analyzer returns `not_scored` with reason `insufficient_evidence` and full typed findings. All expectations, lookups, metadata, known field matches, unused rows and source states survive with a null score share. Known empty complete inputs, unavailable inputs and wholly unresolved nonempty inputs remain distinguishable.

The runtime adapter may preserve these findings through `hugr/unscored/1`; candidate registration, official-client testing and production qualification remain separate gates. No synthetic zero score or successful scored envelope is created for an absent denominator.

## Preserved legacy behavior and excluded scope

The original six handler, handler-test, schema, type, metadata and index files remain unchanged. The original live handler fetches project and route data, collapses failed route fetches to empty arrays, does not verify returned route/project identity, and treats selected header-name prefixes as evidence of authentication enforcement. That handler, its `vercel_route_exposure_audit` name and its exposure/remediation prose are not qualified by this snapshot.

This implementation does not load a provider client or credentials, read files, make network requests, persist history, evaluate route patterns, probe endpoints, attempt authentication, test bypasses, alter configuration or execute remediation. Shared runtime admission and cooperative cancellation semantics are unchanged. Live collection, authorization, paging, retries, rate limiting and upstream cancellation remain outside this qualification.

There is no comparable live/API, token, model-utility or latency benchmark in this module. The old exposure classification and the new explicit configuration comparison answer different questions; serialized-byte fixtures do not establish superiority over a live workflow. MIT, free, standalone, self-hosted use is unchanged.

## Local validation and serialization evidence

Provider typecheck and the complete Vercel suite passed on their first executions: **537 tests / 35 files**, including **31 new tests** and all **506 previous regressions**. The complete suite used the verbose reporter initially, so its boundary marker was captured without a focused rerun. No original test, dependency, lockfile or workflow was changed.

Tests include complete manual findings, composite-key collision resistance, repeated aliases in separate project namespaces, exact case-sensitive comparisons, deterministic ordering and input immutability, independent returned identities, method-set differences and known empty sets, explicit absence, all unresolved lookup modes, not-requested criteria, known mismatches with other unknown criteria, partial-source subsets, independent and unused metadata, complete unscored evidence, strict malformed-input rejection and findings tampering.

The specified boundary fixtures use 8 expectations, 8 lookups, maximum 48-character aliases and header names, 4 header names per found lookup, and the 9-value method domain. The fixed report clock is `2026-01-01T00:00:00Z`; captured context includes the largest accepted epoch.

| Specified fixture | UTF-8 bytes |
| --- | ---: |
| Dense input | 8,968 |
| Dense canonical scored envelope | 15,797 |
| Dense scored envelope with partial sources | 16,199 |
| Sparse/unused canonical scored envelope | 15,795 |
| Mixed-identity/outcome canonical scored envelope | 15,031 |
| Complete unscored outer record | 11,802 |

`HUGR_ROUTE_CONFIGURATION_COMPARISON_BOUND` records these values with `providerCalls: 0` and `providerCallBasis: source_review_only`. Provider-call absence is source-reviewed, not network-traced. The complete local suite log SHA-256 is `a5054cbcba7ead02ae6b9a343de92d70df6d40656acd60fbbad98b5a7e6bf4d1`.

The unchanged **20,000-byte limit applies to the canonical scored envelope or full unscored outer record**, not duplicated text-plus-structured MCP transport. Excess input cardinality is rejected before analysis. The measurements cover the stated fixtures; they are not an exhaustive mathematical maximum, and no accepted evidence is trimmed to obtain them.
