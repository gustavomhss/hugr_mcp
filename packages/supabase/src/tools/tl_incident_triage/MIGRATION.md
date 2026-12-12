# Function error evidence — bounded offline contract

## Scope and operator question

Existing catalog ID: `supabase/incident_triage`.
Candidate MCP name: `supabase_function_error_evidence_snapshot`.
Explicit export: `@hugr/supabase/function-error-evidence-snapshot`.

For one declared scope and window, what share of the supplied function executions has a reported error? Which function rows have unknown counts or a known zero denominator, and which supplied inventory observations match each function alias? API request counts remain separate context.

This contract covers a bounded part of the original tool's `edge_function` investigation. It does not qualify the original live handler, API-error log processing, raw path matching, cross-system joins, onset detection, incident memory, root-cause labels, cost estimates or remediation advice. The ten original source, schema, metadata, test, DAG and skill files remain unchanged.

## Required observations

All objects are strict and every field is required. Unknown values use explicit `null` or an `unknown` enum; omitted fields and arbitrary provider payloads are rejected.

| Field | Contract |
| --- | --- |
| `scopeAlias` | 1–48 ASCII letters, digits, underscores or hyphens |
| `capturedAt` | Integer epoch seconds from 1 through 4,102,444,800 |
| `basis` | Exactly `supplied_nonoverlapping_function_error_observations` |
| `window` | Required `startAt` and `endAt` in the same epoch domain, with `startAt <= endAt` |
| `api` | Source `state` plus nullable `totalRequests`, `success2xx`, `client4xx`, `server5xx` |
| `statistics` | Source `state` and at most **8** function aggregate records |
| `inventory` | Source `state` and at most **8** function inventory observations |

Source states are `complete`, `partial` or `unavailable`. An unavailable collection must be empty; unavailable API observations must have all four counts null. Completeness is the caller's assertion about its supplied selection. It does not certify provider pagination, a full account inventory, authorization, provenance, sampling quality or actual project coverage. A clipped intended selection must be labeled partial.

Statistics records require `alias`, nullable `executions`, nullable `errors`, nullable `avgDurationMs` and nullable `p99DurationMs`. Counts are integers from zero through 1,000,000,000. Durations are finite numbers from zero through 1,000,000,000 milliseconds. Each source may contain a function alias once. Known errors cannot exceed known executions; an unknown side remains unknown rather than being inferred from the other side.

Inventory observations require `alias`, `reportedStatus` (`active`, `throttled`, `inactive`, `other`, `unknown`), nullable integer `version` from zero through 1,000,000,000, and nullable boolean `verifyJwt`. A known `false` is retained as known configuration. Status, version and JWT metadata never establish whether a function is healthy, secure, deployed correctly or responsible for an incident.

API counts have the same individual integer bound. Known `2xx`, `4xx` and `5xx` counts are disjoint observations; their known sum cannot exceed a known total, even if another class is unknown. The total may include other response classes. Function executions and API requests are separate populations and are never reconciled or added together.

The caller supplies one nonoverlapping aggregate per function alias for the declared scope and window. The analyzer cannot establish whether that declaration is true. Endpoints may equal one another or fall after the capture epoch; both values are retained without claiming freshness or validity of collection. No timestamp is invented from the reporting clock.

## Derivation and retained evidence

Statistics and inventory sort independently by ASCII alias. Every accepted field and row survives, including unused inventory and incomplete observations.

Each statistic adds:

- `countState`: `comparable` if both counts are known and executions are positive; `zero_executions` for a known `0/0`; otherwise `unknown`.
- `errorSharePercent`: errors divided by executions times 100, rounded to two decimals, only for a comparable row.
- `inventoryIndex`: index of the exact matching alias in sorted inventory, or null.
- `inventoryResolution`: `matched`, `not_supplied`, or `source_unavailable`.

Each inventory observation adds `statisticsIndex`, the exact reverse reference into sorted statistics, or null if unused. Joins are case-sensitive and exact. No prefix, returned metadata or implicit resource mapping supplies a match. A missing row in a complete inventory selection means only `not_supplied`; it never becomes confirmed absence.

The API context adds `errorCount` only when both error-class counts are known, `errorSharePercent` only when that error count and a positive total are known, and `otherCount` only when all four API counts are known. Zero total with zero class counts retains a null API rate. An unknown error class is not derived by subtracting other classes from the total.

The summary retains selected statistic rows, known/unknown count pairs, positive-denominator and zero-denominator rows, summed known executions/errors, matched/unmatched function counts, inventory rows and unused inventory rows. Aggregates include only rows with both counts known. A known error from one row is never divided by another row's known executions when their complementary counts are unknown. Sums are exact integers up to 8,000,000,000.

## Score, coverage and unscored results

`functionErrorSharePercent` is:

`sum(errors in complete count pairs) / sum(executions in complete count pairs) × 100`

The numerator and denominator are execution-weighted; they are not the mean of per-function percentages. The score rounds that share to two decimals. A partial selection can support this descriptive known-subset share; it does not authorize extrapolation to omitted functions or requests.

`countCoverage`, used as scored confidence, is the exact number of known count pairs divided by supplied statistic rows. Known `0/0` pairs count toward coverage while contributing no positive rate denominator. This is observation-row coverage, not request-volume coverage, statistical confidence, completeness of a live project or probability of an incident.

If the sum of executions in complete pairs is zero, the result is complete typed **unscored** findings. Empty statistics have null coverage. Nonempty wholly unknown count pairs have coverage zero. Known zero pairs can give positive or full coverage with a null rate. Independent API counts and inventory observations remain present in every unscored result and cannot supply a missing function denominator.

`dataQuality` is complete only if all three sources are complete, all API and statistic numeric fields are known, every statistic has a supplied inventory match, and every inventory status, version and JWT flag is known. Unknown metadata in unused inventory also degrades context. Known zero counts and a known `false` JWT flag are not missing evidence. Quality is unavailable only when all three sources are unavailable; other incomplete combinations are partial. Incomplete context does not alter the known-pair count arithmetic.

The analyzer retains every accepted row. The strict findings validator reconstructs input and recomputes canonical order, all derived counts, ratios and both directions of the join. It rejects missing fields and inconsistent derived evidence; it does not verify that independently supplied raw observations are true.

## Compatibility and limits

The scored result uses `hugr/1`. The runtime's separate `hugr/unscored/1` result retains full typed findings, the `insufficient_evidence` code and both compatible text blocks. JSON and Summary modes must retain identical structured evidence. Runtime admission and cooperative cancellation remain shared behavior; this pure analyzer creates no independent upstream cancellation guarantee.

The unchanged **20,000-byte publication cap** applies to the canonical scored envelope or complete unscored record. Maximum-cardinality fixtures exercise all eight statistics, all eight inventory rows, 48-character aliases, extreme accepted counts/timestamps, matched and unmatched inventories, mixed known/unknown fields and full unscored retention. The implementation never trims accepted rows or weakens the cap. Fixture byte receipts are measurements of those cases, not exhaustive mathematical maxima, token savings, latency or model-utility comparisons.

The original handler uses fixed health thresholds, defaults optional failures to empty arrays and can infer incident or root-cause prose from sampled observations. Those paths remain preserved and unqualified. This snapshot never loads credentials, reads files, calls a provider, probes an endpoint, persists history, changes configuration or executes remediation. It accepts normalized aliases and counts rather than raw logs, paths, request payloads or project identifiers. Alias syntax does not independently guarantee anonymization.

Qualification, production registration and standalone installation are separate gates. An isolated candidate or passing provider suite does not register this tool automatically. The product remains MIT, free and self-hosted without a required HuGR account.
