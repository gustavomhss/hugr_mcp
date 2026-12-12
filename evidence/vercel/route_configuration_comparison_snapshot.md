# Route configuration comparison — offline qualification

- Catalog ID: `vercel/route_exposure_audit`.
- MCP name: `vercel_route_configuration_comparison_snapshot`; qualification scope: `offline_snapshot`; contract: `hugr/1`.
- Export: `@hugr/vercel/route-configuration-comparison-snapshot`.
- Public symbols: `TOOL`, `RouteConfigurationComparisonInput`, `RouteConfigurationComparisonFindings`, `assessRouteConfigurationComparison`.
- Analyzer and strict schemas: [snapshot.ts](https://github.com/gustavomhss/hugr_mcp/blob/ce50a37012258f825af2c2b54047731b8d8fedd9/packages/vercel/src/tools/tl_route_exposure_audit/snapshot.ts); [operator specification](https://github.com/gustavomhss/hugr_mcp/blob/ce50a37012258f825af2c2b54047731b8d8fedd9/packages/vercel/src/tools/tl_route_exposure_audit/MIGRATION.md); [provider tests](https://github.com/gustavomhss/hugr_mcp/blob/ce50a37012258f825af2c2b54047731b8d8fedd9/packages/vercel/src/tools/tl_route_exposure_audit/snapshot.test.ts).
- Local provider commit: `d352196f690598f998965c166ffe7583b13aeded`; tree `0653bb04425bdcd4fba6b3993288bac969a32c61`.
- Four-file digest, using sorted UTF-8 relative path + NUL + file bytes + NUL: `40ef13ff06a4b7e67df0e20cdf43cd296b8fb2644a13234f82aabda761f402f5`.

| Reviewed file | Git blob |
| --- | --- |
| `snapshot.ts` | `a5bf25d07c579d5ab250bdde1ee390e1b6b754a5` |
| `snapshot.test.ts` | `ab3d424859912c88c4c1635a3568a77b63862091` |
| `MIGRATION.md` | `076c9ddf79423c554c37c388bf4e8a1bd7930f68` |
| `packages/vercel/package.json` | `dd5b1b72e53b946a9abc90233a899fc5e1334aa9` |

## Operator question and bounded observations

Which supplied intended route configurations have a corresponding observation agreeing with their requested type, destination and method set? Which differ, are explicitly absent, or remain unresolved? Independent header names, identity discrepancies and unused lookup observations remain available without implying authentication enforcement or public exposure.

Strict input requires `scopeAlias`, `capturedAt`, basis `supplied_route_configuration_expectations`, `expectations` and `lookups`. Every field is required and every object/discriminated variant rejects extra fields. Each source has a complete, partial or unavailable state and at most **8** records; unavailable sources are empty. Aliases are 1–48 ASCII letters/digits/underscores/hyphens. Capture is an integer epoch second from 1 through 4,102,444,800, retained only as context with no freshness or time-window interpretation.

| Observation | Explicit representation |
| --- | --- |
| Expected route identity | Project alias and route alias; unique as a tuple |
| Expected type | Specified redirect/rewrite/header/other, or not requested |
| Expected destination | Exact destination alias, explicit none, or not requested |
| Expected methods | Specified unique method set, including empty, or not requested |
| Lookup identity | Requested project/route tuple, outcome, nullable returned project/route aliases |
| Observed configuration | Type or unknown; destination alias/none/unknown; known method set or unknown |
| Header context | Source state and at most 4 unique normalized lowercase header names, each 1–48 characters |

Each expectation requests at least one criterion and asserts that its route should be present. The method domain is the nine-value set CONNECT, DELETE, GET, HEAD, OPTIONS, PATCH, POST, PUT and TRACE. A known empty configured list is not interpreted as all methods, no traffic or effective method handling. Destination none is explicit configuration absence; not requested deliberately omits that comparison. Type other compares a supplied normalized category, not original provider strings.

Found lookups require a returned route alias but may retain an unknown returned project alias. Non-found outcomes require null identities, unknown configuration and unavailable empty headers. Missing, failed or denied lookups cannot become confirmed absence. Header names match lowercase `[a-z][a-z0-9-]*`; duplicate or uppercase names are rejected, and values have no field. Raw route paths, regexes, destination URLs, credentials and provider payloads are not accepted. Completeness and authorized provenance remain caller assertions about the supplied selection.

## Tuple joins, requested comparisons and descriptive score

Expectation and lookup uniqueness use collision-free project/route tuples, so `("a_b", "c")` remains distinct from `("a", "b_c")`. Rows sort by project then route in ASCII order; method and header-name sets sort in ASCII order. Each expectation retains a forward lookup index, each lookup a reverse expectation index or null. Requested identities select the record; returned identities cannot redirect it. Used lookup counts include unusable outcomes and identities, and unused rows remain complete.

Route and project identities are checked independently against the requested tuple. Selected resolution distinguishes unavailable source, omitted lookup, explicit unknown outcome, confirmed absence, route-identity mismatch, unknown project identity, project-identity mismatch and matched identities. A route mismatch takes precedence while both raw identity witnesses remain visible. Missing rows remain unresolved even under a complete source declaration.

Requested type, destination and method comparisons remain unknown until both returned identities match and the relevant observation is known. Unrequested criteria always remain `not_requested`, including for absent and mismatched lookups. Exact method comparison retains both expected-minus-observed `missingMethods` and observed-minus-expected `unexpectedMethods`; these arrays are null unless a known requested method comparison exists.

An explicit absent route is a determinate deviation. Any known requested mismatch establishes `differs`, even with another requested criterion unknown. Agreement requires every requested criterion to be known and equal. All remaining cases are unknown. Header names and unrequested metadata never supply a requested match or mismatch.

The summary retains expected, matched, different, absent, unknown and determinate route counts, plus supplied, used and unused lookups. `deviationSharePercent` and the score are **(different + explicitly absent) / determinate expected routes × 100**, rounded to two decimals. Each expectation counts once. `comparisonCoverage` and confidence are exact **determinate / all supplied expected routes**. Partial sources retain known comparisons inside the supplied subset.

Quality is unavailable only when both sources are unavailable. Complete quality requires complete sources, every expectation determinate, and every found lookup—including unused rows—to have matching identities, known type/destination/methods and complete header context. Confirmed absence is accepted with its required placeholders; explicit unknown outcomes degrade quality. Numerical coverage can remain full with partial independent metadata. No determinate route yields full typed unscored findings, with zero coverage for a nonempty unresolved selection or null coverage for empty selection.

The strict findings schema reconstructs input and recomputes canonical ordering, tuple joins, independent identities, forward/reverse indexes, requested comparisons, exact method differences, summary, ratios and quality. No accepted row or source field is trimmed.

The six original files remain byte-identical to main93. The legacy handler fetches project/route data, collapses failed route fetches to empty arrays, omits returned-identity verification and treats selected header-name prefixes as authentication evidence. Its `vercel_route_exposure_audit` name, exposure classification and remediation prose remain unqualified. The snapshot does not evaluate paths or regexes, probe routes, attempt authentication, test bypasses, alter configuration or establish middleware behavior.

## Frozen literal cases and independent provider review

The root authored both complete literal MCP expectations before reading implementation. Provider-only oracle SHA-256: `b34dc06fb22cabc727999e30b1c5d227289e985f0ede07138203295861c4f2fa`. The [combined checked-in fixture](https://github.com/gustavomhss/hugr_mcp/blob/ce50a37012258f825af2c2b54047731b8d8fedd9/packages/runtime/test/context-session-route-cases.mjs) has SHA-256 `c7e22c2e92b703d51c5e08e288e5cbff1726a07ecaee8a9887be8b3e197ca74b`.

The scored case retains 8 expectations and 8 lookups: one agreement, two differences, one confirmed absence and four unknowns. Thus **3/4 determinate routes deviate: score 75**, with **4/8 coverage = 0.5**. Six lookups are used and two unused. The collision-prone alias tuples remain separate. One known method comparison retains missing HEAD and unexpected POST; another known destination mismatch remains determinate despite independent unknown metadata. Reported header names do not affect the score.

The unscored case retains all eight expectations and all eight lookups with zero determinate routes. Different returned projects and routes, unknown project identity, an unknown requested destination, an explicit unknown outcome and two omitted tuples remain distinct. Six used/two unused lookup indexes, raw known method sets, empty lists, not-requested criteria and header context survive. The Sentry code-agent reviewer manually checked both literal cases before reading source, then reviewed all four final files and six legacy files at the recorded digest: **PASS, no findings**. The root separately reviewed the source. No analyzer or suite was repeated during static review.

Local typecheck and the full Vercel suite passed on the first executions: **537 tests / 35 files**, comprising **31 new cases** and **506 previous regressions**. Verbose reporting captured the boundary marker in the full run, without a focused rerun. Full-suite log SHA-256: `a5054cbcba7ead02ae6b9a343de92d70df6d40656acd60fbbad98b5a7e6bf4d1`. Package changes add only the explicit export; dependencies, lockfile and workflows remain unchanged.

## Candidate identity and separate publication gates

The preserved baseline is main93 `1f2dcdb1af0cc4e923b89703bb3d5faf5c5d7d24`, tree `59b0097d3103a7ba2a364dbf573a39951b7d248b`: **93 qualified offline IDs / 108 imported IDs**. All 93 earlier tool descriptions and all 128 unimplemented unique designs are outside this change.

The published candidate head is [`ce50a37012258f825af2c2b54047731b8d8fedd9`](https://github.com/gustavomhss/hugr_mcp/commit/ce50a37012258f825af2c2b54047731b8d8fedd9), parented by that main93 commit, with tree `58dd0da098b60ed10b5d2acdbbc024bec99cb845`. Local integration commit `9de0f18c3c24dae143cd787ecf91bcca9b99ff34` has the identical tree. The candidate contains 12 provider files plus 5 runtime files, with production still at **93** and an isolated fixture containing exactly **3** candidates. Provider sources are byte-identical to their reviewed handoffs.

The runtime typecheck and **4 official-client tests / 1 file** passed on the first execution. All six complete scored/unscored expectations matched without adjustment. Discovery validates output schemas; JSON and Summary retain full structured parity; the compatible first unscored error block and complete second block remain present; unsupported input is rejected without echo. Candidate and legacy names remain unavailable through the candidate production CLI. The five-file runtime digest is `5e7bb6650731c865e7a60a4f76a317fa78d2c4e1a9930a523cd7fa1972457426`; the local runtime log SHA-256 is `fdee1761288866ffe4794cd6d07dc66f7903e4d66081d29252ceef8085a41a69`. An independent code-agent review confirmed the runtime digest and the separate promotion files without rerunning tests.

Local promotion validation subsequently passed typecheck and **18 tests / 2 files** on its first execution: 4 batch tests plus 14 unscored-evidence tests. All six runtime markers remain identical, the local production registry invokes the three new names, and the legacy names remain rejected. Promotion log SHA-256: `d9bc42c3f7ba4096eff18ae5e2c73e2de6f59e2edc1452390b28f9f8b088ab45`. This local result does not certify the separate final 96-tool Foundation CI or installation gate.

| Gate | Recorded state | Evidence scope |
| --- | --- | --- |
| Local provider typecheck and complete suite | PASS, detailed above | Preserved regressions, new contract cases and first-run boundary marker |
| Independent provider code-agent review | PASS | Frozen literal cases reviewed before implementation; four source files, exact digest and six legacy files checked |
| Local isolated official-client runtime | PASS, 4 tests / 1 file | Complete findings in both text modes, invalid input and production quarantine |
| Independent runtime and promotion review | PASS | Static source, fixture composition, quarantine and separate explicit registration changes reviewed |
| [Candidate Foundation CI 48927331719](https://github.com/gustavomhss/hugr_mcp/actions/runs/48927331719) | **PASS, 18/18 jobs** | Run number 244, attempt 1; published candidate head above; production 93 plus fixture 3 |
| Candidate production-only installation | PASS, standalone job | 93 scored + 93 unscored + 3 distinction cases, both text modes, evidence parity, unrelated working directory, production dependencies only and all 11 excluded live SDK clients |
| Final registration, installation and merge | [PR #47](https://github.com/gustavomhss/hugr_mcp/pull/47) | Separate 96-tool gate: 96 scored + 96 unscored + 3 distinction cases, both modes, exact registry parity, production dependencies only, unrelated working directory and 11 excluded live SDK clients |
| Live provider collection/authorization testing | N/A | Caller-supplied normalized observations only |
| Comparable live, token, latency or model-utility benchmark | NOT_RUN | Specified serialization fixtures do not establish these comparisons |

The actual candidate CI checkout is `7b77f60e798b3b94d7f5b1eaa097d6c17aa49ac4`, with ordered parents `1f2dcdb1af0cc4e923b89703bb3d5faf5c5d7d24` and `ce50a37012258f825af2c2b54047731b8d8fedd9`, and the same `58dd0da098b60ed10b5d2acdbbc024bec99cb845` tree. Root verified the completed run and all eight critical job logs, including the actual checkout identity, the provider/runtime suites, the standalone install and the aggregate gate. Candidate suites passed at Sentry **969/26**, Supabase **242/24**, Vercel **537/35** and runtime **178/43** (tests/files). All nine provider and runtime measurement markers match the local receipts exactly. An independent Sentry code-agent reviewer read all **18 job logs/conclusions**, confirmed all **17 checkout records**, checked the ordered parents and matching tree, verified runtime/Vercel source blobs against the reviewed versions, and compared all nine complete markers plus the full standalone receipt: **PASS, no divergence**. No tests were repeated for this audit.

Promotion has a separate final registration and installation boundary: **96 qualified / 108 imported IDs**, leaving **12 unqualified**. A candidate run at 93 plus three isolated candidates cannot certify the later 96-tool result. The [PR receipt](https://github.com/gustavomhss/hugr_mcp/pull/47) tracks that final gate. Code-agent reviews are not human GitHub approvals.

## Serialization measurements and limits

| Specified provider fixture | UTF-8 bytes |
| --- | ---: |
| Maximum-cardinality dense input | 8,968 |
| Dense canonical scored envelope | 15,797 |
| Dense canonical scored envelope with partial sources | 16,199 |
| Sparse/unused canonical scored envelope | 15,795 |
| Mixed-identity/outcome canonical scored envelope | 15,031 |
| Complete unscored outer object | 11,802 |

`HUGR_ROUTE_CONFIGURATION_COMPARISON_BOUND` records 8 expectations, 8 lookups, 48-character aliases/header names, 4 header names per found lookup, the complete nine-method domain and maximum accepted captured context at the fixed report clock `2026-01-01T00:00:00Z`. The marker states `providerCalls: 0` with `providerCallBasis: "source_review_only"`.

| Local isolated official-client object | UTF-8 bytes |
| --- | ---: |
| Full JSON MCP response | 22,266 |
| Summary MCP response | 10,899 |
| Identical scored structured content | 10,502 |
| Complete unscored structured object, identical in both modes | 6,578 |

`HUGR_CONTEXT_SESSION_ROUTE_STDIO` records the three scored sizes and zero provider calls. `HUGR_CONTEXT_SESSION_ROUTE_UNSCORED` records the full unscored outer-object size, `findingsParity: true` and `textModes: 2`.

The **22,266-byte** full JSON MCP response exceeds 20,000 because it includes both a full text fallback and structured content. Its **10,502-byte canonical scored object** is within the unchanged publication cap. This is expected transport duplication, not a relaxed limit or evidence truncation.

The unchanged **20,000-byte cap applies to the canonical scored envelope or complete unscored outer record**. It does not cover duplicated text-plus-structured MCP transport. Inputs above the explicit cardinality bounds are rejected before analysis; no accepted observation is trimmed. These specified-fixture measurements are not exhaustive mathematical maxima, latency benchmarks, token estimates or model-utility comparisons.

Provider-call absence is based on **source review only**, not network tracing. The analyzer loads no credentials, reads no files, performs no provider request or live probe, and does not persist or mutate operational state. Live authorization, paging, retries, rate limits and upstream cancellation remain outside qualification. Shared runtime admission and cooperative cancellation are unchanged. MIT, free, standalone and self-hosted operation remains the product boundary.

