# Sandbox command creation age — bounded offline evidence

The existing catalog ID is `vercel/sandbox_incident_inspector`. The candidate MCP name is `vercel_sandbox_command_age_snapshot`, exported as `@hugr/vercel/sandbox-command-age-snapshot`. Its public symbols are `TOOL`, `SandboxCommandAgeInput`, `SandboxCommandAgeFindings` and `assessSandboxCommandAge(raw, now)`.

## Operator question and preserved implementation

Which supplied command observations satisfy **reported running AND creation age above an explicit threshold**, and which supplied sandbox lookup identities support their references? The result separates this descriptive predicate from independent sandbox and exit-code evidence. Creation age is not execution duration, and crossing the threshold does not establish a hang, an orphaned sandbox, quota pressure or an appropriate operational action.

The preserved handler catches command-list errors and returns an empty array. Its enclosing `allSettled` therefore does not mark that failure as degraded, and the report can show zero hanging commands for an unavailable list. It uses `Date.now()` for repeated age calculations, accepts the returned sandbox detail identity without matching the requested identity, labels a running command older than 300 seconds `HANGING`, and recommends termination. Older sandbox creation timestamps become orphan/delete recommendations without ownership or usage evidence. Its sorting also truncates the selected sandbox list to 20 before later counting, while the metrics helper always returns null.

The original handler, schema, metadata, types, index and regression tests remain unchanged and unqualified. The new analyzer accepts normalized observations; it neither invokes that collector nor creates or executes command payloads. This contract is distinct from the existing deployment/check-duration snapshots: it evaluates a three-valued lifecycle-and-creation-age predicate and retains independently resolved sandbox identities.

## Strict required input

All objects are strict and every listed field is required. There are no implicit source states or default thresholds.

| Field | Contract |
| --- | --- |
| `scopeAlias` | Non-sensitive scope label using the shared alias syntax. |
| `capturedAt` | Shared integer epoch seconds; the point used for all arithmetic. |
| `basis` | Literal `supplied_sandbox_command_age`. |
| `ageThresholdSeconds` | Integer from 1 through 86,400, inclusive. The comparison is strictly greater than this value. |
| `sandboxes` | `{state, records}` with at most six `{requestedAlias, outcome, returnedAlias, status, createdAt}` lookup observations. |
| `commands` | `{state, records}` with at most twelve `{alias, sandboxRef, status, createdAt, exitCode}` observations. |

Source `state` is `complete`, `partial` or `unavailable`. An unavailable collection must be empty. Complete describes only the caller's supplied selection; it does not establish a complete fleet, a full API traversal or that every referenced lookup was attempted. Partial rows remain individual observations.

Sandbox outcomes are `found`, `confirmed_absent` and `unknown`. A found lookup requires a non-null `returnedAlias`. Its independent status is `running`, `suspended`, `stopped`, `other` or `unknown`, and its creation time may be null. Non-found outcomes require `returnedAlias: null`, `status: "unknown"` and `createdAt: null`; returned-object metadata cannot be attached to an absent or unknown lookup. Confirmed absence must be an explicit scoped observation, not a normalized permission failure, timeout, omitted request or unavailable source.

Every command reference is exactly `{state: "known", alias}`, `{state: "none"}` or `{state: "unknown"}`. Command status is `pending`, `running`, `completed`, `failed`, `canceled`, `other` or `unknown`. Its creation time is an epoch or null. `exitCode` is a signed 32-bit integer or null; zero remains a known numeric value and does not substitute for lifecycle status. Null means that the supplied exit-code observation is unknown, including when the command is reported running.

Aliases are 1–48 ASCII letters, digits, underscores or hyphens. Epochs range from 1 through 4,102,444,800. Commands are unique by alias; sandbox lookups are unique by requested alias. Those identity namespaces are separate, and several commands can reference one sandbox. Inputs contain no command text, arguments, stdout, stderr, raw provider identifiers, URLs, credentials or personal data. Alias syntax alone cannot verify anonymization, provenance or consistent authorization/scope.

## Arithmetic and the three-valued predicate

Commands sort by alias and sandboxes sort by requested alias using deterministic ordinal comparison. Every original observation remains present.

Each command receives `createdOffsetSeconds = createdAt - capturedAt`, or null if creation is unknown. A non-future creation time has `ageState: "observed"` and `ageSeconds = capturedAt - createdAt`, including an exact known zero. A future creation time retains a positive offset, `ageState: "future"`, null age and an unknown age comparison. A missing creation time retains null offset/age and `ageState: "missing"`. Future times are never converted to negative durations.

An observed age greater than the supplied threshold is `above_threshold`; an observed age equal to or below it is `within_threshold`; otherwise comparison is `unknown`. Reported `running` has status class `running`. `pending`, `completed`, `failed` and `canceled` have class `not_running`. `other` and `unknown` have class `unknown`; the analyzer does not infer a lifecycle class for an unrecognized normalized label.

The predicate and its reason follow this order:

| Evidence | `predicate` | `predicateReason` |
| --- | --- | --- |
| Known non-running status, regardless of time | `does_not_exceed` | `status_not_running` |
| Otherwise, known age within the threshold | `does_not_exceed` | `age_within_threshold` |
| Running and known age above the threshold | `exceeds` | `running_above_threshold` |
| Unknown status class and unknown age comparison | `unknown` | `status_and_age_unknown` |
| Unknown status class and known age above the threshold | `unknown` | `status_unknown` |
| Running and unknown age comparison | `unknown` | `age_unknown` |

This is an AND over two observations. A known false component determines a false predicate even when the other component is unknown: non-running plus a future timestamp is false, and unknown status plus a known within-threshold age is also false. Those unresolved metadata remain visible and degrade evidence quality. No lifecycle state is inferred from exit code, sandbox status or reference outcome.

## Independent sandbox identity context

Known references join only against `requestedAlias`. The returned identity is checked after that join; a returned identity never creates a substitute lookup key.

| Reference/lookup observation | `sandboxResolution` |
| --- | --- |
| Explicit `none` | `reference_absent` |
| Unknown reference | `reference_unknown` |
| Known reference with no lookup in complete or partial source | `lookup_not_supplied` |
| Known reference with unavailable sandbox source | `source_unavailable` |
| Joined lookup with unknown outcome | `lookup_unknown` |
| Joined lookup with explicit confirmed absence | `confirmed_absent` |
| Found lookup with different returned identity | `identity_mismatch` |
| Found lookup with the same returned identity | `identity_matched` |

Commands retain `sandboxIndex` into the sorted lookup collection, or null when none joined. Each sandbox retains all original fields, its creation offset and sorted reverse `commandIndexes`. Reverse witnesses exist for actual requested-identity joins even if the returned object mismatches, the result is absent or the outcome is unknown. Unused lookup rows remain present with an empty witness array.

Sandbox resolution does **not** gate a command's predicate or its denominator. The share describes all supplied command observations, including commands with unknown, absent, mismatched or unsupplied sandbox context. It is not a rate within a verified sandbox fleet. A sandbox reported stopped and a command reported running remain independent supplied observations; the analyzer does not invent a chronology or diagnose a contradiction.

## Counts, quality, confidence and complete unscored evidence

Findings preserve all context and both source collections, enriched as above. They also contain:

- `counts.commands`, `exceeds`, `doesNotExceed`, `unknown` and `determinate`.
- `counts.sandboxes`, `usedSandboxes` and `unusedSandboxes`; used means at least one reverse command witness, regardless of lookup outcome.
- `counts.identityMatchedCommands` and `contextUnresolvedCommands`; unresolved context counts every resolution except `identity_matched` and explicit `reference_absent`. This context count therefore includes known mismatches and confirmed-absent targets as well as unknown evidence.
- `coverage.state`, `coverage.predicateFraction` and `runningAboveThresholdSharePercent`.

The share and canonical score equal `exceeds / determinate * 100`, rounded by the shared percentage helper to two decimal places. Determinate includes `exceeds` and `does_not_exceed`. Canonical confidence and predicate coverage equal `determinate / commands`, without rounding. Each command counts once; shared sandbox references do not deduplicate or add command evidence. The score is not hang probability, operational severity, security risk, impact or resource usage.

Command-source quality is complete only when the source is complete and each command has a known lifecycle class, a non-future known creation time, a non-null exit code, and either identity-matched sandbox context or an explicit absent reference. Sandbox-source quality is complete only when its source is complete, every lookup outcome is known, and each found lookup has a matching returned identity, a status other than `unknown` and a known non-future creation time. The sandbox label `other` is retained as independent known metadata; it is not classified as a command lifecycle. Required placeholders on non-found lookups are not additional metadata defects.

These checks include unused lookups. An unused identity mismatch, unknown lookup or future creation observation degrades quality. An unused confirmed-absent observation is known evidence and does not by itself degrade quality. Overall `coverage.state` is complete only when both sources meet their quality rules. Full predicate coverage can coexist with partial metadata/context quality and a zero numerical confidence penalty; the input observation has not become complete merely because the arithmetic is determinate.

Zero determinate predicates return `not_scored` with complete typed findings. The full `hugr/unscored/1` boundary retains all rows, source states, ages, future offsets, independent exit codes, sandbox metadata, forward/reverse witnesses, counts and null share. An empty command selection has null coverage. A nonempty all-unknown predicate selection has coverage zero. Neither becomes a scored zero; a genuine observed all-false selection can produce score zero.

The findings schema reconstructs the normalized input and recomputes exact ordering, joins, arithmetic, classifications, reasons, witnesses, quality, counts and percentages. It rejects fabricated or internally inconsistent derived fields. No supplied evidence is silently trimmed to meet the publication boundary.

## Verification and measured limits

The handwritten provider fixture contains eight commands and five sandbox lookups. It covers two commands sharing a matching sandbox, a returned-identity mismatch, a confirmed-absent target, an unknown lookup, an omitted lookup, an absent reference and an unknown reference. One unused lookup carries a future timestamp. The independent predicate calculation gives one exceedance, four false predicates and three unknown predicates: score 20 and confidence 5/8. Full expected findings are literal test data. The unscored variant retains every sandbox and command row, including known exit codes, a known creation age, a future offset and all witnesses.

Provider typecheck passed. The full Vercel suite passed **472 tests in 33 files**, including 25 new analytical cases, without modifying original tests. Cases include the exact threshold, zero age, future and missing time, non-running plus unknown/future time, unknown/other status plus within-threshold age, strict requested-identity joins, unused identity mismatch, all source availability states, metadata quality independent of score coverage, strict bounds, fabricated output, deterministic ordering and input immutability.

Maximum-cardinality fixtures use six sandbox lookups, twelve commands and 48-character aliases. They retain all rows across sparse references, dense mismatched identities, mixed predicates and complete unscored results. At the fixed reporting clock `2026-01-01T00:00:00Z`, the exercised UTF-8 JSON sizes are:

| Record | Bytes |
| --- | ---: |
| Supplied maximum-cardinality input | 3,869 |
| Scored envelope, sparse references | 12,366 |
| Scored envelope, dense mismatched identities | 12,337 |
| Scored envelope, mixed determinate/unknown predicates | 12,293 |
| Full unscored outer record, unknown status with known old creation | 7,639 |
| Full unscored outer record, unknown status and time | 7,531 |

The test emits `HUGR_SANDBOX_COMMAND_AGE_BOUND`. The scored envelopes pass the shared canonical preparation helper with the unchanged 20,000-byte cap. A focused bounds invocation extracted the marker after the full suite passed; its test-name filter is not the full-suite evidence. These are measurements of specified fixtures, not an exhaustive maximum, token savings, latency improvement or model-utility benchmark. Oversized publication must fail explicitly. The zero-provider-call label is based on source review, not instrumented network tracing.

The analyzer imports only Zod and shared snapshot primitives. It performs no provider call, credential lookup, file access, persistence, sandbox execution, command generation, network probe, termination, deletion or remediation. Live permissions, paging, rate limits, retries and network cancellation remain outside this offline qualification. Runtime admission and cancellation remain unchanged.

Official-client candidate MCP tests, independent review, Linux Foundation CI, explicit catalog registration and clean production-only installation are separate parent-owned gates. The original live name remains unqualified, and this candidate is not a public runtime release.
