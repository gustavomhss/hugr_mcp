# Auth identity chronology — offline qualification

- Catalog ID: `supabase/session_compromise_assessment`.
- MCP name: `supabase_auth_identity_chronology_snapshot`; qualification scope: `offline_snapshot`; contract: `hugr/1`.
- Export: `@hugr/supabase/auth-identity-chronology-snapshot`.
- Public symbols: `TOOL`, `AuthIdentityChronologyInput`, `AuthIdentityChronologyFindings`, `assessAuthIdentityChronology`.
- Analyzer and strict schemas: [snapshot.ts](https://github.com/gustavomhss/hugr_mcp/blob/ce50a37012258f825af2c2b54047731b8d8fedd9/packages/supabase/src/tools/tl_session_compromise_assessment/snapshot.ts); [operator specification](https://github.com/gustavomhss/hugr_mcp/blob/ce50a37012258f825af2c2b54047731b8d8fedd9/packages/supabase/src/tools/tl_session_compromise_assessment/MIGRATION.md); [provider tests](https://github.com/gustavomhss/hugr_mcp/blob/ce50a37012258f825af2c2b54047731b8d8fedd9/packages/supabase/src/tools/tl_session_compromise_assessment/snapshot.test.ts).
- Local provider commit: `7027256ba4638bfe313e4e135fa84880a8de245c`; tree `7a868ebbb2c130f597dd47e0d2f85ce63cdd9a0a`.
- Four-file digest, using sorted UTF-8 relative path + NUL + file bytes + NUL: `06372cc966de57dbcd21b7d1ca5c27c70a6d7b8460896d7b01a6f2922a9aa791`.

| Reviewed file | Git blob |
| --- | --- |
| `snapshot.ts` | `eeb30d5ce642d77df4d80be510a4ecbe34ba1e77` |
| `snapshot.test.ts` | `aa89f9c32da5fee007b7c484ea62110bbc2cfabf` |
| `MIGRATION.md` | `2b99ce5f47e19df5923d0e2cfd422d010ac54341` |
| `packages/supabase/package.json` | `4ba7a066bfe6aded50ef2bad8e15f4077946fbaf` |

## Operator question and bounded observations

For a focal user, which supplied identity sign-in observations precede, equal or follow the identity-checked profile's last sign-in? Which remain unresolved because ownership, profile evidence or a timestamp is unknown? The composite retains provider group witnesses and independent profile chronology without inferring active sessions or compromise.

Strict input requires `scopeAlias`, `userAlias`, `capturedAt`, basis `supplied_profile_identity_signin_observations`, `profile` and `identities`. Every field is required; every object rejects additional fields. Aliases are 1–48 ASCII letters/digits/underscores/hyphens. Known times are integer epoch seconds from 1 through 4,102,444,800.

| Source | Required observations |
| --- | --- |
| `profile` | State, outcome, nullable returned user alias, nullable role alias and nullable `createdAt`, `updatedAt`, `lastSignInAt`, `confirmedAt`, `emailConfirmedAt` |
| `identities` | State and at most **8** unique identity aliases, each with nullable user alias, provider alias, creation time and last-sign-in time |

Source states are complete, partial or unavailable. A found profile requires a known returned identity; confirmed-absent and unknown profiles require all identity/metadata fields null. An unavailable profile must have unknown outcome; an unavailable identity collection must be empty. Complete is a supplied-selection declaration, not verified full-account coverage, paging, permissions, simultaneous collection or clock synchronization. User, identity and provider aliases occupy separate namespaces; repeated provider aliases do not collapse identity rows.

The contract has no input time window and no ordering constraint among the five profile timestamps or between identity creation and sign-in. Every known date survives, including future and reversed observations. Null sign-in means unknown, not never signed in; null confirmation is not proof that an account is unconfirmed. Raw user profiles, email addresses, arbitrary metadata, sessions, tokens, OAuth grants, credentials and IP addresses have no dedicated fields. Alias syntax cannot authenticate provenance or anonymization.

## Identity checks, chronology and provider witnesses

Identity rows sort by ASCII alias. A found profile is matched only when its returned alias equals the focal user; other found identities are mismatched. Each identity row separately classifies its owner as matched, mismatch or unknown. Equality is exact and case-sensitive.

The first applicable reason determines whether a row can be compared:

| Ordered condition | `comparisonReason` |
| --- | --- |
| Known different row owner | `owner_mismatch` |
| Unknown row owner | `owner_unknown` |
| Unavailable profile source | `profile_unavailable` |
| Explicit profile absence | `profile_absent` |
| Unknown profile lookup outcome | `profile_lookup_unknown` |
| Different returned profile identity | `profile_identity_mismatch` |
| Unknown profile sign-in time | `profile_time_unknown` |
| Unknown identity sign-in time | `identity_time_unknown` |
| Both identity checks and both sign-in times known | `comparable` |

For comparable rows, `signInDeltaSeconds` is identity sign-in minus profile sign-in. Negative, zero and positive values respectively yield `before_profile`, `same_time` and `after_profile`. All other rows have an unknown relation and null trusted delta. Partial source selection and future dates do not erase an otherwise known comparison.

All five profile times and both identity times retain independent signed time-minus-capture offsets, within ±4,102,444,799 seconds. Provider aliases form sorted `providerGroups`, each retaining ascending canonical `identityIndexes`; each identity has its reciprocal `providerIndex`, or null for an unknown provider. Known provider labels on foreign-owner and unresolved rows remain grouped without implying ownership or authorization.

`identityAfterProfileSharePercent` and the score are **after-profile / comparable identities × 100**, rounded to two decimals. `comparisonCoverage` and confidence are exact **comparable / all supplied identity rows**. Foreign and unknown owners remain in that coverage denominator. The summary separately retains ownership counts, comparable/before/same/after/unknown counts, provider-group count and unknown-provider count. No role, provider label or independent confirmation date supplies a missing trusted sign-in pair.

Quality is unavailable only when both sources are unavailable. Complete quality requires complete sources, a found focal profile with known role and all five nonfuture dates, plus every identity's matching owner, known provider and both nonfuture dates. No chronological ordering is required. All other context is partial, including explicit profile absence. Numerical coverage and quality remain separate; an observed later identity sign-in is a descriptive relationship, not a compromise indicator.

No comparable row yields complete typed unscored findings with a null share. Empty selection gives null coverage; a nonempty unresolved selection gives zero. Every profile field, identity row, raw time, capture offset, owner classification, provider group and reciprocal index survives. The strict findings schema reconstructs input and recomputes all derived ordering, identities, reasons, groups, offsets, deltas, counts, ratios and quality.

The six original files remain byte-identical to main93. The legacy handler lists only the first 50 users regardless of page parameters, matches email, and uses an OAuth helper that unconditionally returns an empty list. Its formatter can present that fallback as no grants, null sign-in as never, and roles/multiple identities as indicators. Favorable legacy tests can catch `ToolExecutionError` instead of proving their success paths. The `supabase_session_compromise_assessment` handler and its session, grant, security and inactivity interpretations remain unqualified. No current live endpoint availability is inferred here.

## Frozen literal cases and independent provider review

The root authored both complete literal MCP expectations before reading implementation. Provider-only oracle SHA-256: `062a9be39fd97d87fc6eceda3d683d3f10de46cfeed306c9a3bfe44426d5e009`. The [combined checked-in fixture](https://github.com/gustavomhss/hugr_mcp/blob/ce50a37012258f825af2c2b54047731b8d8fedd9/packages/runtime/test/context-session-route-cases.mjs) has SHA-256 `c7e22c2e92b703d51c5e08e288e5cbff1726a07ecaee8a9887be8b3e197ca74b`.

The scored case retains 6 identities with 3 exact provider groups. Three identity-checked sign-in pairs have deltas **−50, 0 and +300 seconds**: one before, one same and one after. The score is **33.33** and coverage **3/6 = 0.5**. A future sign-in remains comparable while quality is partial. One different owner, one unknown owner and one missing identity sign-in remain unresolved, with all provider witnesses retained.

The unscored case changes only the profile's returned alias to a different user. All six rows, raw times, all profile metadata, signed offsets and provider groups survive. Four owner-matched rows report profile-identity mismatch, while owner mismatch and unknown owner retain their higher-priority reasons. Trusted deltas are null, comparable count zero and coverage zero. The Vercel code-agent reviewer manually checked both literal cases before reading source, then reviewed all four final files and six legacy files at the recorded digest: **PASS, no findings**. The root separately reviewed the source. No analyzer or suite was repeated during static review.

Local typecheck and the full Supabase suite passed on the first executions: **242 tests / 24 files**, comprising **34 new cases** and **208 prior regressions**. Verbose reporting captured the boundary marker in the full run, without a focused rerun. Full-suite log SHA-256: `9195d8c17bceadbf0d922700987eaa386f7ae0d8dd5d951afe4bb77b7161a5d6`. Package changes add only the explicit export; dependencies, lockfile and workflows remain unchanged.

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
| Maximum-cardinality dense input | 2,363 |
| Dense canonical scored envelope | 9,056 |
| Sparse canonical scored envelope | 9,414 |
| Mixed canonical scored envelope | 9,350 |
| Complete unscored outer object | 5,350 |

`HUGR_AUTH_IDENTITY_CHRONOLOGY_BOUND` records 8 identity rows, 8 provider groups, 48-character aliases, every metadata field and extreme accepted signed offsets/deltas at the fixed report clock `2026-01-01T00:00:00Z`. The marker states `providerCalls: 0` with `providerCallBasis: "source_review_only"`.

| Local isolated official-client object | UTF-8 bytes |
| --- | ---: |
| Full JSON MCP response | 14,370 |
| Summary MCP response | 7,271 |
| Identical scored structured content | 6,879 |
| Complete unscored structured object, identical in both modes | 2,836 |

`HUGR_CONTEXT_SESSION_ROUTE_STDIO` records the three scored sizes and zero provider calls. `HUGR_CONTEXT_SESSION_ROUTE_UNSCORED` records the full unscored outer-object size, `findingsParity: true` and `textModes: 2`.

The unchanged **20,000-byte cap applies to the canonical scored envelope or complete unscored outer record**. It does not cover duplicated text-plus-structured MCP transport. Inputs above the explicit cardinality bounds are rejected before analysis; no accepted observation is trimmed. These specified-fixture measurements are not exhaustive mathematical maxima, latency benchmarks, token estimates or model-utility comparisons.

Provider-call absence is based on **source review only**, not network tracing. The analyzer loads no credentials, reads no files, performs no provider request or live probe, and does not persist or mutate operational state. Live authorization, paging, retries, rate limits and upstream cancellation remain outside qualification. Shared runtime admission and cooperative cancellation are unchanged. MIT, free, standalone and self-hosted operation remains the product boundary.

