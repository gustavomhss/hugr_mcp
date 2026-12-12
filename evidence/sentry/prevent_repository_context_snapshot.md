# Prevent repository context — offline qualification

- Catalog ID: `sentry/prevent_security_context`.
- MCP name: `sentry_prevent_repository_context_snapshot`; qualification scope: `offline_snapshot`; contract: `hugr/1`.
- Export: `@hugr/sentry/prevent-repository-context-snapshot`.
- Public symbols: `TOOL`, `PreventRepositoryContextInput`, `PreventRepositoryContextFindings`, `assessPreventRepositoryContext`.
- Analyzer and strict schemas: [snapshot.ts](https://github.com/gustavomhss/hugr_mcp/blob/ce50a37012258f825af2c2b54047731b8d8fedd9/packages/sentry/src/tools/tl_prevent_security_context/snapshot.ts); [operator specification](https://github.com/gustavomhss/hugr_mcp/blob/ce50a37012258f825af2c2b54047731b8d8fedd9/packages/sentry/src/tools/tl_prevent_security_context/MIGRATION.md); [provider tests](https://github.com/gustavomhss/hugr_mcp/blob/ce50a37012258f825af2c2b54047731b8d8fedd9/packages/sentry/src/tools/tl_prevent_security_context/snapshot.test.ts).
- Local provider commit: `52f0a2b924fed37743e6c26f592ee41bf7e49713`; tree `f89fd5566057d4976407129635e1ec5176dac4d2`.
- Four-file digest, using sorted UTF-8 relative path + NUL + file bytes + NUL: `8dbeb226e645917e604fbe73fc6d2b0ec044388a06ffc35438eb2d17a2939e95`.

| Reviewed file | Git blob |
| --- | --- |
| `snapshot.ts` | `d7f401865175d3d7ec41be49bf81db62ef174acd` |
| `snapshot.test.ts` | `916075695ee3a3ea1ef67994dd8ac9a3120e2b20` |
| `MIGRATION.md` | `cbd73485a6b0fcf9757cdf0af532ffa1bcd9ca0e` |
| `packages/sentry/package.json` | `1be777b6e61331a9648ba1573f3cc98486b2c7e8` |

## Operator question and bounded observations

For an explicitly selected focal repository, what does a supplied finding selection report about resolution and severity, and what independent repository-lookup and VCS-integration observations accompany it? The contract keeps those relationships visible without treating finding severity or an integration label as a security decision.

Strict input requires `scopeAlias`, `ownerAlias`, `repositoryAlias`, `providerAlias`, `capturedAt`, basis `supplied_prevent_repository_findings`, and three sources. Every field is required and every object rejects additional fields. Aliases are 1–48 ASCII letters/digits/underscores/hyphens. Known times are integer epoch seconds from 1 through 4,102,444,800.

| Source | Required normalized observations |
| --- | --- |
| `repository` | State, outcome, returned owner/repository aliases, reported status, nullable scan setting, visibility and nullable last-sync time |
| `findings` | State, nullable collection owner/repository aliases and at most **8** rows with alias, type, severity, reported resolution label, creation time, exposure alias, commit alias and path alias |
| `integrations` | State and at most **8** rows with alias, nullable provider alias, reported activity label and nullable creation time |

Source states are complete, partial or unavailable. Complete describes the supplied selection, not independently verified repository coverage, paging or permissions. Each collection has unique row aliases; equal aliases across collections are allowed. Unavailable collections are empty, and unavailable findings have null collection identities. A found repository lookup requires both returned aliases. Confirmed-absent and unknown outcomes require null/unknown metadata, and an unavailable lookup must remain unknown. Failed or omitted evidence cannot become confirmed absence.

Only normalized aliases are accepted for type, exposure, commit and path context. Raw secret values, source paths, source code, commit payloads, credentials and provider payloads have no dedicated fields. Syntax cannot attest authorized provenance, consistency or anonymization.

## Relationships, retained counts and descriptive score

Both row collections sort by ASCII alias without mutating input. Repository identity and finding collection scope are independent. A found repository matches only when both returned aliases equal the focal aliases. Within the finding collection, **any known different scope component is a decisive mismatch**, including when the other component is null. Both known equal components are required for a matched collection.

Explicit unresolved and resolved finding statuses become those two resolution states; other and unknown remain unknown resolution. Severity has seven separate buckets: critical, high, medium, low, info, other and unknown. Exact case-sensitive provider equality classifies integrations as matched, different or unknown; only matched providers contribute to the three activity counts. Other/unknown activity labels never imply inactive or active.

All resolution, severity and known unresolved-date counts describe **every supplied finding row**, including wrong-scope and unknown-scope selections. `knownResolutionFindings` is unresolved plus resolved. `comparableFindings` equals that count only for a matched collection, otherwise zero. `knownUnresolvedDates` counts explicitly unresolved rows with known creation time, and `earliestKnownUnresolvedCreatedAt` is their minimum or null. No date filtering silently drops future rows.

`unresolvedSharePercent` and the score are **unresolved / comparable findings × 100**, rounded to two decimals when the denominator is positive. `resolutionCoverage` and confidence are the exact **comparable / all supplied finding rows** fraction. Severity, repository scan metadata and integration activity do not weight either denominator. A known all-resolved nonempty selection can score zero; absent comparable evidence yields a null share and full typed unscored findings.

Every known timestamp keeps its signed time-minus-capture offset, including future values, within ±4,102,444,799 seconds. Quality is unavailable only when all three sources are unavailable. Complete quality requires complete sources, matched finding scope, a confirmed-absent repository or a fully known matched repository, all finding metadata/resolution/severity/dates known, all integration provider/activity/dates known, and no future timestamp. Unrelated integration metadata still matters. Severity `other` and repository status/visibility `other` are known categories; finding/integration status `other` leaves resolution/activity unknown. Full numerical coverage can coexist with partial context.

The strict findings schema reconstructs strict input and recomputes ordering, identities, classifications, every offset, every count, ratios and quality. It rejects inconsistent derived evidence without asserting that supplied raw facts are true.

The six original files remain byte-identical to main93. The legacy handler treats every status except resolved as unresolved, maps unknown visibility to private, derives blast radius from severity, substitutes empty findings after some errors, and computes an integration-health value unused by its decision. Its `sentry_prevent_security_context` name and exposure, compromise, secret-validity, scan-effectiveness and readiness claims remain unqualified. This snapshot does not recommend or execute rotation or remediation.

## Frozen literal cases and independent provider review

The root authored both complete literal MCP expectations before reading implementation. Provider-only oracle SHA-256: `88e06e325319ece7167663d1389f731fb1d82a6886c0e0d62b73fe41f1cb8efc`. The [combined checked-in fixture](https://github.com/gustavomhss/hugr_mcp/blob/ce50a37012258f825af2c2b54047731b8d8fedd9/packages/runtime/test/context-session-route-cases.mjs) has SHA-256 `c7e22c2e92b703d51c5e08e288e5cbff1726a07ecaee8a9887be8b3e197ca74b`.

The scored case retains 6 findings and 6 integrations. Two unresolved plus two resolved rows give 4 comparable findings, **score 50** and exact **coverage 4/6**. Two unknown-resolution rows remain visible. Only one unresolved date is known, giving earliest creation time 200. An independently mismatched repository, future dates, case-sensitive different-provider labels and unknown integration metadata keep quality partial.

The unscored case changes the finding collection to a known different owner plus an unknown repository alias. Scope becomes mismatch while all raw resolution/severity counts, known unresolved dates, six rows in each collection and signed offsets survive. Comparable count becomes zero, share null and coverage zero. The Supabase code-agent reviewer manually checked both literal cases before reading source, then reviewed all four final files and six legacy files at the recorded digest: **PASS, no findings**. The root separately reviewed the source. No analyzer or suite was repeated during static review.

Local typecheck and the full Sentry suite passed on the first executions: **969 tests / 26 files**, comprising **39 new cases** and **930 existing regressions**. Verbose reporting captured the boundary marker in the full run, without a focused rerun. Typecheck log SHA-256: `f0d6b278eee64baa9b005a0a8bda729d1cb84e74dc1489aac7d065a42cd308c0`. Full-suite log SHA-256: `7a9ecdc1d155be73930348ba5c0e1d037a94d384414510172a8cc3b857297249`. Package changes add only the explicit export; dependencies, lockfile and workflows remain unchanged.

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
| Maximum-cardinality dense input | 5,300 |
| Dense canonical scored envelope | 11,439 |
| Sparse canonical scored envelope | 9,921 |
| Mixed canonical scored envelope | 11,497 |
| Complete unscored outer object | 7,240 |

`HUGR_PREVENT_REPOSITORY_CONTEXT_BOUND` records 8 findings, 8 integrations, 48-character aliases and complete retained metadata at the fixed report clock `2026-01-01T00:00:00Z`, including extreme accepted signed offsets. The marker states `providerCalls: 0` with `providerCallBasis: "source_review_only"`.

| Local isolated official-client object | UTF-8 bytes |
| --- | ---: |
| Full JSON MCP response | 16,968 |
| Summary MCP response | 8,478 |
| Identical scored structured content | 8,087 |
| Complete unscored structured object, identical in both modes | 3,613 |

`HUGR_CONTEXT_SESSION_ROUTE_STDIO` records the three scored sizes and zero provider calls. `HUGR_CONTEXT_SESSION_ROUTE_UNSCORED` records the full unscored outer-object size, `findingsParity: true` and `textModes: 2`.

The unchanged **20,000-byte cap applies to the canonical scored envelope or complete unscored outer record**. It does not cover duplicated text-plus-structured MCP transport. Inputs above the explicit cardinality bounds are rejected before analysis; no accepted observation is trimmed. These specified-fixture measurements are not exhaustive mathematical maxima, latency benchmarks, token estimates or model-utility comparisons.

Provider-call absence is based on **source review only**, not network tracing. The analyzer loads no credentials, reads no files, performs no provider request or live probe, and does not persist or mutate operational state. Live authorization, paging, retries, rate limits and upstream cancellation remain outside qualification. Shared runtime admission and cooperative cancellation are unchanged. MIT, free, standalone and self-hosted operation remains the product boundary.

