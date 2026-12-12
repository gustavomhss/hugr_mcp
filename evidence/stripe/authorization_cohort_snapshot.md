# Authorization cohorts — offline qualification

- Catalog ID: `stripe/authorization_pattern_analysis`.
- Explicit MCP name: `stripe_authorization_cohort_snapshot`.
- Scope: `offline_snapshot`; the preserved live handler remains unqualified.
- Analyzer and findings contract: [snapshot.ts](https://github.com/gustavomhss/hugr_mcp/blob/dc7f6afe1d94bd313002418ff094606ff978e080/packages/stripe/src/tools/tl_authorization_pattern_analysis/snapshot.ts).
- Complete operator contract: [MIGRATION.md](https://github.com/gustavomhss/hugr_mcp/blob/dc7f6afe1d94bd313002418ff094606ff978e080/packages/stripe/src/tools/tl_authorization_pattern_analysis/MIGRATION.md).
- Local provider candidate (local commit): `c41993f61f259119940344f02a15bec90bc11b2e`.

## Operator question and bounded input

Within an explicit inclusive time window, how do supplied authorization approval observations distribute across exact currency and merchant-category cohorts? Which rows remain unresolved or outside that window, and what signed amount observations can be added within each known cohort without mixing currencies?

The strict contract accepts `scopeAlias`, `capturedAt`, basis `supplied_authorization_cohort`, an explicit `{startAt, endAt}` window, `authorizationsState` and up to twelve distinct authorizations. Each row requires alias, nullable creation epoch, nullable Boolean approval flag, nullable three-lowercase-letter currency label, nullable merchant-category alias and nullable signed integer `amountMinorUnits` bounded to ±1,000,000,000,000. Aliases are 1–48 ASCII letters, digits, underscores or hyphens. Known epochs range from 1 through 4,102,444,800. The window includes both endpoints and permits equal endpoints; capture time is independent of membership.

Every field is required and every object is strict. Source state is complete, partial or unavailable; unavailable must contain no rows. Complete describes supplied selection only, not account inventory or pagination completion. Unsupported raw identifiers, cardholder/merchant identities, credentials, request history, URLs and arbitrary payload fields are rejected. Currency syntax does not establish an ISO currency, exponent or provider enum; aliases cannot independently establish anonymization or provenance.

## Evidence and decision semantics

All authorizations sort by alias and retain their source fields. Time membership, approval classification, eligibility and grouping remain independent. Known outside-window rows are excluded from eligibility even with an unknown approval flag. Unknown-time rows remain eligible and unresolved, including when their approval flag is known. Only a known in-window true/false approval contributes to the comparison denominator.

A cohort requires a known in-window time plus exact known currency and category keys. Missing keys never become a shared unknown group. Groups sort by currency and category, retaining forward/reverse row indexes, approval counts, known/unknown amount counts and the signed sum of known amounts within that exact pair. A group with no known amounts retains null; known values summing to zero retain zero. Approval does not gate grouping or amount aggregation. All ungrouped rows remain visible, including excluded and unresolved observations. No top-k pruning occurs.

Score is **known declined in-window approval observations / comparable in-window approvals × 100**, rounded to two decimals. Confidence is **comparable in-window approvals / (all selected rows minus known outside-window rows)**, without rounding. Unknown time remains in the latter denominator; unknown group keys and amounts do not reduce this approval-comparison fraction but do degrade quality. A nonempty unresolved eligible population has coverage zero; an empty eligible denominator has null coverage. Neither produces an invented zero score.

The literal scored MCP fixture retains nine rows: six known in-window, two outside and one unknown-time. Four comparable approvals contain two declines, yielding **score 50 and confidence 4/7**. The two exact currency/category groups retain four witnesses, with separate signed sums of 250 and −50 minor units. Five ungrouped rows retain unknown keys, outside-window flags and unknown-time membership. These are descriptive authorization fields, not spending, captured funds, loss or exposure.

The unscored fixture retains the same nine rows and two cohorts while making every known in-window approval unknown. Its seven eligible rows have no comparable approval and coverage zero. Known signed amounts, zero, a null amount, known outside-window approvals and all group witnesses remain available. Group existence does not manufacture a scored approval or an account-wide total.

`dataQuality` is unavailable for an unavailable empty source, partial for a partial source or any unknown metadata in any row, and complete otherwise. Unknown metadata on excluded rows remains visible. The findings schema reconstructs all membership, grouping, sums, indexes, counts, quality, share and coverage. The live handler's currency-mixed cents/spending labels, USD/divide-by-100 assumptions, individual-authorization top-card selection and reversed request-history finality assumptions remain preserved and unqualified.

## Candidate identity and validation

The published candidate is [`dc7f6afe1d94bd313002418ff094606ff978e080`](https://github.com/gustavomhss/hugr_mcp/commit/dc7f6afe1d94bd313002418ff094606ff978e080), based on `1429ce899184b48ae2d4e06f89d90017f9fbc9ff`. Its tree `be5d8983968754e4f919f918210baf218b7180ad` matches the reviewed local candidate `04ea9b2c10c4fc05d96e89668f3eda2f730867f3` (local commit). Actual CI checkout merge `424a250237026c171ec12b7208f9b910467af84a` has the base and published candidate as ordered parents and the same tree.

[Candidate Foundation CI 48913348612](https://github.com/gustavomhss/hugr_mcp/actions/runs/48913348612): **PASS, 18/18 jobs, attempt 1**. The root independently read the completed run metadata, all eighteen job conclusions, critical logs and the checkout Git object, verifying the head, ordered parents and exact reviewed tree. The [aggregate gate](https://github.com/gustavomhss/hugr_mcp/actions/runs/48913348612/job/150435039912) reports PLAN, CORE, WORKSPACE and STANDALONE all successful.

| Gate | Recorded candidate result | Evidence boundary |
| --- | --- | --- |
| Frozen local dependencies and provider typecheck | PASS | Corepack pnpm 10.32.1; dependency versions and lockfile unchanged |
| Full local Stripe suite | **557 tests / 30 files PASS** | 24 new snapshot tests; preserved original regressions |
| [Provider CI](https://github.com/gustavomhss/hugr_mcp/actions/runs/48913348612/job/150434079986) | **557 tests / 30 files PASS**, typecheck PASS | Actual candidate checkout, including specified byte receipts |
| Local official-client candidate tests | **4/4 PASS**, runtime typecheck PASS | Complete literal findings, both text modes, unscored evidence, strict rejection and production quarantine |
| [Runtime CI](https://github.com/gustavomhss/hugr_mcp/actions/runs/48913348612/job/150434079949) | **162 tests / 39 files PASS**, typecheck PASS | Official SDK discovery/output-schema validation and actual subprocess transport |
| [Candidate production-only installation](https://github.com/gustavomhss/hugr_mcp/actions/runs/48913348612/job/150434039783) | **83 scored + 83 unscored + 3 distinction cases PASS** | Both text modes, complete evidence parity, unrelated CWD, production dependencies only, 11 excluded live SDK clients |
| [Candidate inventory](https://github.com/gustavomhss/hugr_mcp/actions/runs/48913348612/job/150434039801) | **83 qualified / 108 imported IDs**, 13 catalog tests PASS | The three new names remain isolated candidates at this stage |
| Independent provider and candidate runtime review | PASS | Review receipts retained in [PR #40](https://github.com/gustavomhss/hugr_mcp/pull/40) |
| Live provider integration and authorization | N/A | Caller-supplied offline observations only |
| Comparable live baseline, token, latency and model-utility benchmark | NOT_RUN | Byte serialization measurements establish none of these comparisons |

The published literal MCP fixture is [authorization-incident-sandbox-cases.mjs](https://github.com/gustavomhss/hugr_mcp/blob/dc7f6afe1d94bd313002418ff094606ff978e080/packages/runtime/test/authorization-incident-sandbox-cases.mjs), SHA-256 `e4d6fcf93c04da6ce20a4a315ca2f1dc1167e77aba6f105bc7e40a79e9a71cc2`. Its literal expected data were authored in local commit `202dbe7bc8434b2ff46a96da44076c0a512bc805` before the root read analyzer derivations. The fixture does not calculate expected findings by invoking those analyzers. Source reviews and provider/runtime receipts are bound to the candidate content above.

Original live bodies, schemas, metadata, types, indexes, tests, dependencies, lockfile, shared protocol, runtime foundation and workflows remain preserved. The offline adapter opts into `hugr/unscored/1`: `isError: true`, the unchanged first text block `{"error":"insufficient_evidence"}`, complete typed structured evidence and a matching second JSON text block. JSON and Summary retain identical unscored evidence. Invalid input remains `invalid_arguments`, without input echo or invented findings. Runtime admission, timeout and cooperative cancellation behavior are unchanged.

The candidate installation proves the existing **83-tool** registry and isolated candidate compatibility. Promotion to **86 qualified / 108 imported IDs**, leaving **22 unqualified**, requires a separate exact-content final Foundation gate and **86 scored + 86 unscored + 3 distinction cases** in production-only installation. [PR #40](https://github.com/gustavomhss/hugr_mcp/pull/40) is the durable record for that later registration, final gate and merge/hygiene receipt. Those later results are not claimed by this candidate receipt.

## Serialization measurements

The local official-client candidate tests measured these bytes for the case described above. The [candidate runtime CI receipt](https://github.com/gustavomhss/hugr_mcp/actions/runs/48913348612/job/150434079949) matches these local values. All nine provider/runtime measurement markers were confirmed identical to their local receipts.

| Official MCP client result | UTF-8 bytes |
| --- | ---: |
| Full JSON MCP response | 16,082 |
| Summary MCP response | 8,080 |
| Identical scored structured content | 7,686 |
| Identical complete unscored structured content in both modes | 3,331 |

All unscored receipts report `findingsParity: true` and `textModes: 2`. Full MCP bytes include duplicate text and structured representations. The unchanged **20,000-byte limit applies to the canonical envelope or complete outer unscored object**, not to the full duplicated MCP response. Sentry's full response in this batch is 20,460 bytes while its canonical structured envelope is 9,788 bytes; neither text mode trims findings.

| Specified provider fixture | UTF-8 bytes |
| --- | ---: |
| Maximum-cardinality supplied input | 2,938 |
| Scored envelope with twelve distinct cohorts | 12,090 |
| Scored envelope with one dense twelve-row cohort | 9,274 |
| Scored envelope with mixed unknown observations | 9,838 |
| Complete unscored outer record retaining twelve cohorts | 8,071 |

`HUGR_AUTHORIZATION_COHORT_BOUND` measures twelve authorizations, 48-character aliases and extreme accepted timestamps/amounts at report time `2026-01-01T00:00:00Z`. Every observation, group and witness is retained. No currency conversion, exponent assumption, cross-currency total or approval-dependent amount filtering is introduced.

## Scope decision and limits

No financial-outcome, settled-spending, fraud, anomaly, trend, request-attempt finality or account-wide decline conclusion is established. No provider request, credential lookup, file access, account discovery, persistence, retry, payment or remediation occurs.

The measurements above exercise specified bounded fixtures; they are not exhaustive mathematical maxima, token savings, model-utility comparisons or latency benchmarks. The canonical cap remains unchanged and excess fails explicitly. Provider-call absence is established by source review only; a `providerCalls: 0` marker with `source_review_only` is not instrumented network tracing. Live permissions, pagination, retries, rate limiting, network timeout and provider cancellation remain outside this qualification.

MIT, free, standalone and self-hosted operation is preserved. No dependency is introduced. See [PR #40](https://github.com/gustavomhss/hugr_mcp/pull/40) for the separate final registration and merge receipt, alongside the recovery chain `recsesh2 / ronauo22 / hugr_mcp2`. This record does not claim a public runtime release or qualification of the preserved live handler.
