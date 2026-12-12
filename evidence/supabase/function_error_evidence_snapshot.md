# Function error evidence — offline qualification

- Catalog ID: `supabase/incident_triage`.
- MCP name: `supabase_function_error_evidence_snapshot`; scope: `offline_snapshot`.
- Export: `@hugr/supabase/function-error-evidence-snapshot`.
- Public symbols: `TOOL`, `FunctionErrorEvidenceInput`, `FunctionErrorEvidenceFindings`, `assessFunctionErrorEvidence`.
- Analyzer and strict schemas: [snapshot.ts](https://github.com/gustavomhss/hugr_mcp/blob/70c86f26e9df29560ab1424b99121fae564c1e84/packages/supabase/src/tools/tl_incident_triage/snapshot.ts); [operator specification](https://github.com/gustavomhss/hugr_mcp/blob/70c86f26e9df29560ab1424b99121fae564c1e84/packages/supabase/src/tools/tl_incident_triage/MIGRATION.md); [provider tests](https://github.com/gustavomhss/hugr_mcp/blob/70c86f26e9df29560ab1424b99121fae564c1e84/packages/supabase/src/tools/tl_incident_triage/snapshot.test.ts).
- Local provider commit: `8c17dd5bd812c2ab640f1e0b6090ccf9e11aa114`; tree `b12fb92115778184374643a5ca1cefb8aa4fb92f`.
- Four-file sorted path-plus-NUL-plus-bytes-plus-NUL digest: `fa1cc7ccf3022b3a4447bfe0883f2ee47fcdcdc9a524d74122dac2e5352f2443`.

| Reviewed file | Git blob |
| --- | --- |
| `snapshot.ts` | `33be89ed619eda740819a5fb58e0b56c1062e0b5` |
| `snapshot.test.ts` | `61900fc658c6b8517254ca08d577fee7d25cfa43` |
| `MIGRATION.md` | `b13dd0f1c647d77fd8870801cb2eb29e520037c3` |
| `packages/supabase/package.json` | `7e1d48e24e560cd88e7d37c070ce205912324139` |

## Operator question and strict observation domain

For one declared scope and window, what share of supplied function executions has a reported error? Which function observations have unknown counts or a known zero denominator, and which inventory rows match their aliases? API request counts remain separate contextual evidence.

Strict input requires `scopeAlias`, `capturedAt`, basis `supplied_nonoverlapping_function_error_observations`, an ordered `{startAt, endAt}` declaration, API context, at most **8 function statistics** and at most **8 inventory observations**. Every field is required. Aliases are 1–48 ASCII letters/digits/underscores/hyphens. Known timestamps are integer epoch seconds from 1 through 4,102,444,800; window endpoints may be equal or fall after capture and are retained without a freshness claim.

| Source | Required observations |
| --- | --- |
| `api` | Source state and nullable total, 2xx, 4xx and 5xx request counts |
| `statistics` | Source state and unique function aliases with nullable executions, errors, average duration and p99 duration |
| `inventory` | Source state and unique function aliases with reported status, nullable version and nullable JWT-verification flag |

Counts are integers from zero through 1,000,000,000, and durations are finite numbers from zero through 1,000,000,000 milliseconds. Known errors cannot exceed known executions. Known API class counts are disjoint, and their known sum cannot exceed a known total even when another class is unknown. No unknown count is imputed from a complementary field.

Source states are complete, partial or unavailable. Unavailable collections must be empty; unavailable API context has all four counts null. Completeness and the declaration of one nonoverlapping aggregate per function describe the caller's supplied observations; the analyzer cannot verify paging, sampling, authorization, account-wide inventory, common scope or provenance. A clipped intended selection must remain partial.

Inventory status is active, throttled, inactive, other or unknown. A known `false` JWT flag and known zero version/count remain evidence. These fields do not establish deployed correctness, health or security. No raw log, request path, credential, project identifier or arbitrary provider payload has a dedicated input field; alias syntax does not itself guarantee anonymization.

## Complete-pair arithmetic, exact joins and retained context

Statistics and inventory sort independently by ASCII alias. Exact, case-sensitive function-alias equality produces each statistic's inventory index and each inventory row's reverse statistic index. Missing rows are `not_supplied` in either complete or partial inventory and `source_unavailable` when that source is unavailable; a missing row never becomes confirmed absence. Every unmatched or unused observation is retained.

Each statistic has `countState: comparable` when both counts are known and executions positive, `zero_executions` for known `0/0`, or `unknown` otherwise. Its error share is populated only for a comparable row. Unknown duration or inventory metadata cannot fill a missing count and does not erase an otherwise usable count pair.

The aggregate score `functionErrorSharePercent` is **sum of errors in complete count pairs / sum of executions in those same pairs × 100**, rounded to two decimals. It is execution-weighted, not an average of per-function percentages. A known error in one incomplete row is never divided by known executions from another incomplete row. Both sums remain exact integers within 8,000,000,000. A partial selection may support a descriptive known-subset share; omitted functions cannot be extrapolated from it.

`countCoverage` and scored confidence are the exact **known count pairs / supplied statistic rows** fraction. Known `0/0` pairs contribute coverage without creating a rate denominator. This is observation-row coverage, not request-volume coverage or statistical confidence.

API context independently derives error count only with both error classes known, a share only with that count and a positive known total, and an other-class count only when all four counts are known. Unknown classes are never filled by subtraction. API requests and function executions are separate populations; their numerators and denominators are never combined or reconciled.

`dataQuality` is complete only when all three sources are complete, all API/statistic numeric fields known, every statistic matched to inventory, and every inventory status/version/JWT flag known. Unknown metadata in unused inventory also degrades context. It is unavailable only when all three sources are unavailable; other incomplete cases are partial. Context quality is independent from complete-pair arithmetic and coverage.

When summed executions in complete pairs are zero, the result is full typed unscored evidence with null function share. Empty statistics give null coverage; wholly unknown nonempty pairs give zero; known zero pairs can give positive or full coverage while remaining unscored. Every statistic, API field, inventory row, source state, forward/reverse witness and independent context share survives. The findings validator reconstructs strict input and recomputes all canonical order, counts, ratios, joins and classifications.

The ten original handler, schema, metadata, test, DAG, skill and supporting files remain byte-identical to main90. The original live incident path uses fixed thresholds, optional-error empty fallbacks and sampled observations for incident/root-cause prose. Raw path matching, log processing, cross-system joins, onset detection, incident memory, cost estimates and remediation advice remain outside this bounded part of the original edge-function question. `supabase_incident_triage` remains unqualified.

## Frozen literal MCP cases and independent review

The root authored and froze the complete scored and unscored literal expectations before reading the analyzer. The Supabase-only oracle SHA-256 is `09ba8f58fbf449bfe904a6998caf6a184cf45e6c3565199bd2a52a9e7b65120b`. The [combined checked-in fixture](https://github.com/gustavomhss/hugr_mcp/blob/70c86f26e9df29560ab1424b99121fae564c1e84/packages/runtime/test/issue-warning-function-cases.mjs) has SHA-256 `e535741cc1f4a15d33075e5a059615560e01de53bb9ba06af8bef2992b981459`. Its expected findings remain literal independent data.

The scored case retains six statistic rows and six inventory observations. Four complete pairs include three positive denominators and one known zero pair; two other rows retain an independent known execution or error count without entering either sum. The selected complete pairs total **180 executions and 40 errors**, giving **score 22.22 and coverage 4/6 (`0.6666666666666666`)**. Four exact joins, two missing inventories and two unused inventory rows remain visible. API totals independently retain 200 requests, 150 successes, 10 client errors, 20 server errors and 20 other responses: context error share 15, separate from the function ratio.

The unscored case turns the three positive count pairs into known `0/0`, retaining the already known zero pair and both incomplete pairs. Four known pairs out of six still give **coverage 4/6**, while summed known executions and errors are both zero and function share null. The independent API 15% share, all durations, statuses, known false flags, four joins and two unused inventory rows survive. This is a deliberate counterexample to treating every unscored result as zero evidence coverage.

Independent Stripe code-agent review passed at the provider commit and digest above. It read the complete source, all tests, migration and export, verified all ten preserved originals and manually checked both complete literal root oracles without analyzer execution, repeated tests or file mutation. The Supabase author did not inspect those oracles before handoff.

## Local provider validation

Typecheck and the complete Supabase suite passed on the first run: **208 tests / 23 files**, comprising **29 new tests** and all **179 previous regressions**. The full suite used the verbose reporter from the start to capture the boundary marker. No test failed, no correction or rerun was needed, and no additional focused execution occurred. The reviewed provider commit is unchanged since those checks. The full local suite log SHA-256 is `313722778f6d5bbcdb6f3be66655f63a3c0a8a1f76dfeba53e1ff30b05944513`. No original test, dependency, lockfile or workflow changed.

## Candidate identity and validation

The recorded baseline is main90 `ed873a712d1ef67c24fecef8d6b8481aa186f646`, tree `26d54185fb8c01e85d8706d84d2a5ee7b9bdc276`. Its separate [PR #41 final Foundation run 48921121161](https://github.com/gustavomhss/hugr_mcp/actions/runs/48921121161), run number 235, attempt 1, passed **18/18 jobs**, including 90 scored + 90 unscored + 3 distinction installation cases, both text modes, exact evidence parity and all 11 excluded live SDK checks. That is historical 90-tool evidence, separate from the three batch42 additions and their final 93-tool gate.

The published batch42 candidate is [`70c86f26e9df29560ab1424b99121fae564c1e84`](https://github.com/gustavomhss/hugr_mcp/commit/70c86f26e9df29560ab1424b99121fae564c1e84), with tree `6e8539268fab432fc77ef19ad4749a9697062f73`, identical to the reviewed local runtime tree. Its actual CI checkout is `bf39f0a37f28b866bfe4edce673d931840d2ed44`, with ordered parents `ed873a712d1ef67c24fecef8d6b8481aa186f646` and `70c86f26e9df29560ab1424b99121fae564c1e84`, and that same tree. All seventeen jobs that performed a checkout identify this merge.

[Candidate Foundation CI 48923501797](https://github.com/gustavomhss/hugr_mcp/actions/runs/48923501797), run number 237, attempt 1, passed **18/18 jobs**. The aggregate gate recorded PLAN, CORE, WORKSPACE and STANDALONE successful. Root verified the completed run and critical receipts. An independent Sentry code-agent reviewer read all eighteen logs/conclusions, the seventeen checkout records and the merge identity, and compared all nine new measurement markers byte for byte with the local receipts: **PASS, no divergence**. No tests were repeated during that review.

This candidate's **production registry had 90 qualified / 108 imported IDs**. Its separate **isolated fixture registry contained only the 3 new candidates**. The candidate installation and isolated MCP tests therefore have different scope from the later final installation of 93 registered tools.

Local runtime commit `6e97ee436c14959c1623bb87a5f3f56d1a80f4d7`, tree `6e8539268fab432fc77ef19ad4749a9697062f73`, passed typecheck and **4 official-client tests / 1 file on the first execution**. Its five-file sorted path-plus-NUL-plus-bytes-plus-NUL digest is `24e0846f620dbd68fe8fcedebf2426d091ae80cdd9aed09a80f3b372b9a7e9f9`. Independent Sentry code-agent review confirmed that digest, the literal composition, strict schemas, fixed clock, full scored/unscored equality, error behavior and production quarantine without running analyzers or suites again. The six expected findings needed no adjustment to match the implementations.

| Gate | Recorded candidate result | Evidence boundary |
| --- | --- | --- |
| Local provider typecheck and suite | PASS, detailed above | Original regressions retained; local provider commit and focused checks are recorded precisely |
| Independent provider code-agent review | PASS | Source, tests, migration, export, preserved legacy files and both frozen literal oracles reviewed at the recorded digest |
| [Provider CI](https://github.com/gustavomhss/hugr_mcp/actions/runs/48923501797) | **208 tests / 23 files PASS**, typecheck PASS | Actual candidate checkout; exact provider byte marker agrees with the local receipt |
| Local official-client candidate | **4/4 PASS**, runtime typecheck PASS | Complete literal findings; JSON and Summary modes; complete unscored evidence; unsupported input rejected without echo; 3 candidate and 3 legacy names quarantined from the 90-tool production CLI |
| Independent runtime code-agent review | PASS | Exact five-file digest and six frozen literal cases; read-only review, no repeated suite |
| [Runtime CI](https://github.com/gustavomhss/hugr_mcp/actions/runs/48923501797) | **174 tests / 42 files PASS**, typecheck PASS | Includes all four batch tests through the official client and subprocess transport |
| [Candidate production-only installation](https://github.com/gustavomhss/hugr_mcp/actions/runs/48923501797) | **90 scored + 90 unscored + 3 distinction cases PASS** | Two text modes, full evidence parity, unrelated working directory, clean production dependencies and 11 excluded live SDK clients |
| Candidate inventory | **90 qualified / 108 imported IDs** | The production registry remains unchanged; only the separate three-tool fixture exposes the new candidates |
| Independent candidate CI code-agent review | PASS | All eighteen logs/conclusions, seventeen checkouts, ordered parents, matching tree and nine exact measurement markers verified |
| Final registration, installation and merge receipt | [PR #42](https://github.com/gustavomhss/hugr_mcp/pull/42) | Separate exact-content gate for 93 tools: 93 scored + 93 unscored + 3 distinction cases, both modes, registry parity, production dependencies only and 11 excluded live SDK clients |
| Live provider collection/authorization testing | N/A | Caller-supplied normalized observations; no live integration qualified |
| Comparable live, token, latency or model-utility benchmark | NOT_RUN | Serialization measurements do not establish these comparisons |

The candidate installation proves the existing **90-tool** production registry and isolated candidate compatibility. The promotion to **93 qualified / 108 imported IDs**, leaving **15 unqualified**, has a separate final registration, installation and merge receipt in [PR #42](https://github.com/gustavomhss/hugr_mcp/pull/42). The candidate run above does not claim the result of that later 93-tool gate. All 128 unique pending designs remain outside this batch. Code-agent reviews are not human GitHub approvals.

## Serialization measurements and limits

| Specified provider fixture | UTF-8 bytes |
| --- | ---: |
| Maximum-cardinality dense input | 2,694 |
| Dense canonical scored envelope | 7,830 |
| Sparse canonical scored envelope | 8,277 |
| Mixed canonical scored envelope | 8,205 |
| Complete unscored outer object | 4,238 |

`HUGR_FUNCTION_ERROR_EVIDENCE_BOUND` records 8 statistics, 8 inventory observations and 48-character aliases. Its exact receipt has `providerCalls: 0` and `providerCallBasis: "source_review_only"`. The specified cases retain maximum-cardinality known and unknown fields, extreme accepted counts/timestamps and matched/unmatched inventories.

| Local isolated official-client object | UTF-8 bytes |
| --- | ---: |
| Full JSON MCP response | 13,306 |
| Summary MCP response | 6,743 |
| Identical scored structured content | 6,350 |
| Complete unscored structured object, identical in both modes | 2,513 |

The local `HUGR_ISSUE_WARNING_FUNCTION_STDIO` receipt records the scored objects and zero provider calls. `HUGR_ISSUE_WARNING_FUNCTION_UNSCORED` records `findingsParity: true` and `textModes: 2`. The candidate provider and runtime CI markers exactly match these local measurements; root and the independent CI reviewer confirmed all nine batch receipts.

The unchanged **20,000-byte cap applies to the canonical scored envelope or complete unscored outer record**, not duplicated text-plus-structured MCP transport. The 8-statistic/8-inventory limits reject excess input before analysis; no accepted evidence is trimmed. Specified-fixture bytes are not exhaustive mathematical maxima, token savings, latency or a model-utility comparison.

No health threshold, incident cause, deployment outcome, JWT effectiveness, cross-population rate or financial impact is established. The analyzer loads no credentials, reads no files, calls no provider, probes no endpoint, stores no incident history and changes no configuration. Provider-call absence is **source-review-only**, not network tracing. Live authorization, paging, retry/rate-limit behavior and upstream cancellation remain outside qualification. Shared admission and cooperative cancellation semantics remain unchanged. MIT, free, standalone, self-hosted operation is preserved without a required HuGR account.
