# Authorization cohorts — bounded offline qualification

The preserved catalog ID is `stripe/authorization_pattern_analysis`. The offline candidate is `stripe_authorization_cohort_snapshot`, exported as `@hugr/stripe/authorization-cohort-snapshot`. Its public API is `TOOL`, `AuthorizationCohortInput`, `AuthorizationCohortFindings` and `assessAuthorizationCohort(raw, now)`.

## Operator question and preserved source

Within an explicit inclusive time window, how do the supplied authorization approval observations distribute across exact currency and merchant-category cohorts? Which rows remain unresolved or outside the window, and which signed amount observations can be added within each known cohort without mixing currencies?

The preserved live handler groups authorizations by merchant category, sums amounts across currencies and labels the results as cents and spending. Its hints assume a division by 100 and a USD threshold without a currency/exponent distinction. The optional top-card lookup selects the largest individual authorization in the leading category rather than the largest per-card total. Decline reasons are taken by reversing the request-history array and finding an entry with `approved=false`; the handler does not establish chronological finality. Original handler, schema, metadata, types, index and regression tests remain unchanged and unqualified.

This candidate reconstructs the narrower descriptive cohort question from explicitly supplied observations. It does not query Stripe, enrich cards, infer anomalies, classify fraud, identify a final request attempt or repair the live collector. It exposes approval counts, exact cohort membership and same-currency signed sums, retaining all evidence needed to inspect the calculations. This differs from the existing payment-attempt outcome snapshot and focal-card pending-status snapshot: the primary denominator here is a caller-selected authorization population with known creation-window membership and known approval flags, while grouping requires separate known currency/category keys.

## Strict input and limits

All fields are required. The input contains `scopeAlias`, integer epoch `capturedAt`, exact basis `supplied_authorization_cohort`, `window: {startAt, endAt}`, `authorizationsState` and at most 12 distinct authorization rows. The inclusive window must satisfy `startAt <= endAt`; a zero-width window is valid. Capture time is independent of the selected window and does not establish source freshness or verification.

Each authorization requires these fields:

| Field | Accepted observation |
| --- | --- |
| `alias` | Unique 1–48-character ASCII alias |
| `createdAt` | Integer epoch seconds or explicit null |
| `approved` | `true`, `false` or explicit null |
| `currency` | Exactly three lowercase ASCII letters or explicit null |
| `merchantCategoryAlias` | ASCII alias or explicit null |
| `amountMinorUnits` | Signed integer from −1,000,000,000,000 through 1,000,000,000,000, or explicit null |

Aliases reuse the shared `observationId` contract: letters, digits, underscores and hyphens only, length 1–48. Known timestamps reuse shared epoch seconds from 1 through 4,102,444,800. Currency-label syntax is normalization, not a guarantee of a current ISO code, exponent or provider enum. A category alias expresses exact caller-supplied identity, not a verified merchant category code or merchant name. Alias syntax cannot prove anonymization or provenance.

`authorizationsState` is `complete`, `partial` or `unavailable`. Unavailable requires an empty array. Complete describes this supplied selection; it does not prove all account history, correct API filters, pagination completion, authenticity or completeness of a larger population. A caller can deliberately supply rows outside the window; they remain visible and are explicitly excluded from the score denominator.

Unsupported fields, missing fields, duplicate row aliases, excess cardinality, invalid windows, unsupported labels, malformed integers and inconsistent unavailable states are rejected. Nothing is coerced or defaulted. No dedicated field accepts raw provider IDs, cardholder/merchant identities, credentials, payment-card details, URLs, request histories or arbitrary provider payloads. Callers must normalize authorized observations before submission.

## Independent time, approval and grouping evidence

Authorizations sort by ASCII alias. Every source field survives, including nullable metadata and signed amounts on excluded rows. The derived fields are:

| Field | Semantics |
| --- | --- |
| `windowPosition` | `before_window`, `in_window`, `after_window` or `unknown`; both interval boundaries are included |
| `approvalClass` | `approved` for true, `declined` for false or `unknown` for null, independent of time |
| `comparison` | Known in-window approval classification; `unknown` for unknown time or unknown in-window approval; `not_applicable` for known outside-window rows |
| `comparisonReason` | `known_in_window_approval`, `unknown_created_at`, `unknown_approval` or `outside_window` |
| `groupIndex` | Index into the canonical exact-key cohort array, or null when the grouping requirements are not met |

Unknown creation time takes the `unknown_created_at` reason even when the approval flag is separately known or unknown. A known outside-window time takes `outside_window` even when approval is unknown. These precedence rules retain independent metadata while avoiding false membership or denominator inflation.

A group requires an in-window timestamp and both known `currency` and `merchantCategoryAlias`. The exact tuple is the group key. A row with an unknown key remains individually visible; multiple unknown keys are never coalesced into an invented shared category or currency. Group creation does not require a known approval or amount. Conversely, an in-window row with known approval can enter the score while remaining ungrouped because its currency or category is unknown.

Groups sort by ASCII currency label, then category alias. Each group retains every `authorizationIndexes` witness referring to the canonical row array. The row's `groupIndex` provides the reverse relationship. `ungroupedAuthorizationIndexes` retains every ungrouped row, including known outside-window rows. No row, group or witness is removed by a top-k limit.

Each group records `total`, `approved`, `declined`, `unknownApproval`, `knownAmountCount`, `unknownAmountCount` and `amountMinorUnitsSum`. The amount sum includes only known signed integers from that exact currency/category pair, regardless of the approval flag. A missing amount does not become zero: the sum is null when there are no known amounts, zero when known amounts add to zero, and a signed integer otherwise. At the 12-row bound, the absolute sum cannot exceed 12,000,000,000,000, safely below JavaScript's exact-integer limit.

These sums are descriptive supplied authorization fields. They do not represent captured spending, settled funds, losses, a refund balance or financial exposure. The analyzer does not divide by 100, assume USD, convert currencies or produce an account-wide amount total. Request history, card controls and historical approval finality are outside the contract.

## Score, coverage and data quality

The score and `summary.declinedSharePct` are:

**Known `approved=false` in-window rows / known true-or-false in-window approval rows × 100**, rounded to two decimal places using the shared percentage helper.

This is an observed approval-flag share, not a fraud probability, a calibrated risk score, a trend, a spend spike, financial success or an estimate of the complete account's decline rate. A known false approval is an observation, never missing data. A scored zero requires at least one comparable approval; no comparable row produces `not_scored` instead of a fabricated zero.

Confidence and `summary.comparisonCoverage` are:

**Comparable in-window approval rows / (all selected rows minus known outside-window rows).**

Unknown-time rows remain eligible but unresolved, even when their approval flag is known. Known outside-window rows cannot inflate coverage. Coverage uses the exact fraction and is null when the eligible denominator is empty; a nonempty wholly unresolved population has zero coverage. Missing grouping keys and amounts do not reduce this approval-comparison fraction, but remain visible in data quality.

The summary retains total, in-window, outside-window and unknown-window row counts; eligible and comparable counts; known approved, known declined and unknown approval counts within the known in-window population; grouped and ungrouped counts; group count; score share and coverage. Approval observations on unknown-time or outside-window rows remain in the row table, not in the in-window approval counts.

`dataQuality` is `unavailable` for an unavailable empty source, `partial` for a partial source or any null metadata in any supplied row, and `complete` otherwise. This includes unknown metadata on known outside-window rows. A complete empty selection remains complete but unscored. A partial source with known comparable rows can retain full numerical comparison coverage while remaining partial; the confidence fraction is descriptive coverage, not source completeness.

## Findings validation and unscored retention

The strict findings schema reconstructs the input and recomputes all row classifications, reasons, cohort keys/order, forward and reverse indexes, counts, same-currency sums, score, coverage and quality. Forged group membership, reordered arrays, missing witnesses, altered denominators, invented zero sums and extra properties are rejected. The source input is not mutated during canonicalization. Report generation time affects only envelope metadata, not findings or decisions.

When no comparable approval remains, the analyzer returns `not_scored`, `insufficient_evidence` and the complete typed findings. Known amounts, grouping relationships, independent approval labels, outside-window observations, unknown metadata and complete/partial/unavailable source distinctions survive. A known group can exist without any comparable approval; group membership alone does not invent a score. The runtime can publish the complete findings through `hugr/unscored/1`, with the existing error compatibility and identical evidence in both text modes.

## Verification and measured limits

Handwritten scored and unscored oracles retain every field, group and witness. Focused cases cover currency/category partitioning, unknown keys, null versus zero sums, negative amounts, approval-independent grouping, inclusive and zero-width windows, unknown-time eligibility, outside-window exclusion, metadata degradation in excluded rows, complete/partial/unavailable empty selections, rounded scores versus exact coverage, extreme timestamps/amounts, strict input rejection, findings reconstruction, deterministic ordering and source immutability.

Specified bound fixtures use 12 authorization rows, 48-character scope/row/category aliases and extreme signed amounts/timestamps. At the reporting clock `2026-01-01T00:00:00Z`, they measured:

| Complete object | UTF-8 JSON bytes |
| --- | ---: |
| Supplied wide input | 2,938 |
| Scored envelope with 12 distinct cohorts | 12,090 |
| Scored envelope with one dense 12-row cohort | 9,274 |
| Scored envelope with mixed unknown observations | 9,838 |
| Full unscored outer record retaining 12 cohorts | 8,071 |

`HUGR_AUTHORIZATION_COHORT_BOUND` records these fixtures. All rows and witnesses remain below the unchanged 20,000-byte canonical-envelope/full-unscored-object limit. This limit does not describe the total MCP response with duplicate text and structured copies. The measurements are specified fixtures, not an exhaustive maximum, token reduction or model-utility benchmark. No evidence is trimmed and no output cap is raised.

The provider-local verification uses base `1429ce899184b48ae2d4e06f89d90017f9fbc9ff`, corepack pnpm 10.32.1 and an offline frozen install, without dependency or lockfile changes. Provider typecheck passed. The full Stripe suite passed **557 tests across 30 files**, including **24 new snapshot cases**, and emitted the bound receipt above. The full provider suite ran once after source and tests stabilized. The original live files remain byte-for-byte identical to that base.

The analyzer imports only Zod and shared snapshot primitives. No provider request, credential access, file read, account discovery, persistence, retry, payment or remediation is performed. This absence is established by source review, not instrumented network tracing. Live permission checks, API rate limits, pagination, provider errors and provider cancellation remain outside the offline contract; shared runtime admission and cancellation gates remain unchanged.

Provider-local proof precedes root-owned official-client MCP tests, independent review and Linux candidate CI. Explicit catalog/registry promotion, a clean production-only installation and final exact-content CI remain separate gates. This specification does not qualify the preserved live handler or claim a public runtime release.
