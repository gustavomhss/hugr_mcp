# Prevent repository context — bounded offline qualification

The preserved live handler treats every finding status except `resolved` as unresolved, derives a blast-radius label from finding severity, and substitutes an empty findings array after some upstream failures. It displays unknown visibility as private, fetches a repository list without using it, and computes integration health without using that result in the decision. Those observations do not establish exposure, secret validity, scanning effectiveness, compromise or readiness. The original handler, handler tests, schema, types, metadata and index remain unchanged and unqualified.

## Operator question and public API

For an explicitly chosen focal repository, what does the supplied finding selection report about resolution and severity, and what independent repository-lookup and VCS-integration observations accompany it? The snapshot exposes the selection's identities, known and unknown statuses, metadata, dates and contextual disagreements without inventing a security verdict.

- MCP name: `sentry_prevent_repository_context_snapshot`.
- Explicit package export: `@hugr/sentry/prevent-repository-context-snapshot`.
- Symbols: `TOOL`, `PreventRepositoryContextInput`, `PreventRepositoryContextFindings`, `assessPreventRepositoryContext`.
- Existing catalog ID: `sentry/prevent_security_context`.
- Qualification scope: `offline_snapshot`; the original live handler remains unregistered.

The pure analyzer accepts caller-supplied normalized observations. It imports only Zod and shared offline snapshot primitives. It does not invoke a provider, load credentials, read files, discover accounts, scan secrets, execute supplied code, persist evidence, change integration settings or perform remediation.

## Strict normalized input

All fields are required and every object is strict. The top-level fields are `scopeAlias`, `ownerAlias`, `repositoryAlias`, `providerAlias`, `capturedAt`, `basis`, `repository`, `findings` and `integrations`. Basis is exactly `supplied_prevent_repository_findings`.

Aliases contain 1–48 ASCII letters, digits, underscores or hyphens. Known times are integer epoch seconds from 1 through 4,102,444,800. Nullable fields retain explicit unknowns. The caller must normalize provider labels consistently; these enums are evidence labels, not a claim that an arbitrary provider response already has this schema.

| Source | Required fields and bounds |
| --- | --- |
| `repository` | `state`, `outcome`, `returnedOwnerAlias`, `returnedRepositoryAlias`, `reportedStatus`, `scanEnabled`, `visibility`, `lastSyncAt` |
| `findings` | `state`, nullable `ownerAlias`, nullable `repositoryAlias`, and at most **8** `records` |
| Finding row | `alias`, nullable `typeAlias`, `severity`, `reportedStatus`, nullable `createdAt`, nullable `exposureAlias`, nullable `commitAlias`, nullable `pathAlias` |
| `integrations` | `state` and at most **8** `records` |
| Integration row | `alias`, nullable `providerAlias`, `reportedStatus`, nullable `createdAt` |

Every source state is `complete`, `partial` or `unavailable`. Unavailable findings and integrations must be empty, and unavailable findings must have null owner and repository identities. Aliases must be unique within each collection; the same alias may occur in both collections because they have independent namespaces. Complete means the caller considers this supplied selection complete. It does not certify pagination, authorization, repository history or provider coverage.

Repository outcome is `found`, `confirmed_absent` or `unknown`. Found requires both returned identities. Nonfound requires null returned identities, unknown reported status and visibility, null scan setting, and null last-sync time. An unavailable repository lookup must have unknown outcome. An omitted, denied, failed or unavailable lookup cannot silently become confirmed absence.

| Observation | Allowed normalized values |
| --- | --- |
| Repository `reportedStatus` | `active`, `inactive`, `pending`, `other`, `unknown` |
| Repository `scanEnabled` | `true`, `false`, `null` |
| Repository `visibility` | `public`, `private`, `other`, `unknown` |
| Finding `severity` | `critical`, `high`, `medium`, `low`, `info`, `other`, `unknown` |
| Finding `reportedStatus` | `unresolved`, `resolved`, `other`, `unknown` |
| Integration `reportedStatus` | `active`, `inactive`, `other`, `unknown` |

Known false is preserved independently of unknown scan configuration. Repository status and visibility `other`, and severity `other`, are known normalized buckets; they make no inference about the actual provider label. Integration status `other` does not establish either active or inactive state. No dedicated field accepts raw secret values, source paths, source code, commit payloads, credentials or provider identifiers. Alias syntax alone cannot authenticate authorization, provenance or anonymization.

## Identity, classification and canonical findings

Findings retain every normalized input field. Both row collections are sorted by alias using ASCII order without mutating the input. The repository adds `identity` and `lastSyncOffsetSeconds`; the findings source adds `scopeIdentity`; each finding adds `resolution` and `createdOffsetSeconds`; each integration adds `providerComparison`, `activity` and `createdOffsetSeconds`.

| Derived field | Exact interpretation |
| --- | --- |
| Repository `identity` | A found lookup is matched only when both returned aliases equal the focal aliases; any other found pair is mismatch. Nonfound outcomes become confirmed absent or unknown. |
| Findings `scopeIdentity` | Any known differing owner or repository is a decisive mismatch, even when the other key is null. Both keys known and equal means matched; otherwise unknown. |
| Finding `resolution` | Explicit unresolved and resolved labels retain that classification. Both other and unknown become unknown resolution. |
| Integration `providerComparison` | Null provider is unknown, exact equality with the focal provider is matched, and any other known value is different. |
| Integration `activity` | Explicit active and inactive labels retain that classification. Both other and unknown become unknown activity. |
| Capture-relative offset | A known time minus `capturedAt`, including negative, zero and future values. Unknown time gives null. |

All identity comparisons are case-sensitive. Lookup identity and findings collection identity are independent. A missing, confirmed-absent or mismatched repository lookup does not erase finding rows whose explicitly supplied collection scope matches the focal repository. Integration provider equality cannot prove repository access or repair a wrong findings scope.

The summary retains these exact fields:

- `findings`, `knownResolutionFindings`, `unresolvedFindings`, `resolvedFindings`, `unknownResolutionFindings`, `comparableFindings`.
- `knownUnresolvedDates`, `earliestKnownUnresolvedCreatedAt`, `severityCounts` with all seven severity buckets.
- `integrations`, `matchingProviderIntegrations`, `differentProviderIntegrations`, `unknownProviderIntegrations`, `matchingProviderActive`, `matchingProviderInactive`, `matchingProviderUnknownStatus`.

All resolution, severity and unresolved-date counts describe every supplied finding row, including rows in an unknown or mismatched collection scope. `knownResolutionFindings` is unresolved plus resolved. `comparableFindings` equals that known count only for a matched collection scope and is zero otherwise. Integration activity counts describe only rows whose provider matches; other and unknown providers remain visible in their own counts and complete rows.

`knownUnresolvedDates` counts explicitly unresolved rows with known creation time. `earliestKnownUnresolvedCreatedAt` is their minimum, or null when none is known. Resolved and unknown-resolution rows never enter this minimum. No hidden temporal selection excludes future observations: they retain their dates, arithmetic and descriptive counts while degrading context quality.

The strict findings validator reconstructs the original strict input and recomputes every identity, classification, ordering, signed offset, count, ratio and quality value. It rejects inconsistent derived output. It cannot establish whether the caller's observations are true.

## Denominator, quality and complete unscored evidence

For a matched findings scope with at least one known-resolution row, `unresolvedSharePercent` and the decision score are **unresolved findings / comparable findings × 100**, rounded to two decimals. This is a descriptive resolution share. Severity, exposure metadata, integration activity and repository scan configuration do not weight it or change its denominator.

`resolutionCoverage` and decision confidence are the exact **comparable finding rows / supplied finding rows** fraction. A nonempty collection with no comparable row has zero coverage; an empty collection has null coverage. Confidence describes numerical evidence coverage, not calibrated certainty. Unknown statuses are excluded from the share denominator and remain visible through unknown-resolution counts and lower coverage.

`dataQuality` is unavailable only when all three sources are unavailable. It is complete only when all sources are complete, the findings scope matches, the repository lookup is either confirmed absent or matched with all applicable metadata known, every finding's resolution/severity/metadata/date is known, every integration's provider/activity/date is known, and no known timestamp is later than capture. All other states are partial. Metadata on an unrelated integration still participates in quality. Schema-required placeholders on a nonfound repository do not degrade quality by themselves; unknown lookup outcome does.

Repository status/visibility `other` and severity `other` count as known. Finding status `other` and integration status `other` leave their derived resolution or activity unknown and therefore degrade quality. Numerical coverage can remain one with partial independent context, including a repository lookup mismatch, unavailable integration source, missing metadata or future dates. That distinction remains visible even when the numerical confidence penalty is zero.

When there is no comparable finding denominator, the analyzer returns `not_scored` with `insufficient_evidence` and complete typed findings. Every supplied row, reported label, scope disagreement, known date, offset, severity bucket and integration observation survives. A wrong-scope collection with known statuses retains all descriptive counts while its comparable count is zero and its share is null. A complete empty selection remains different from unavailable evidence and does not manufacture a zero score. A matched all-resolved selection with known rows can return a real score of zero.

This snapshot does not establish blast radius, actual exposure, compromise, exploitability, secret validity, repository access, scan effectiveness, onboarding readiness, remediation needs or financial impact. Its report has no remediation actions or affected-resource claim.

## Verification and publication boundary

The handwritten two-finding fixture retains one unresolved high-severity finding and one resolved critical-severity finding, plus independent matched and different-provider integrations. Its resolution share is **50**, numerical coverage is **1**, and context is complete. Tests separately cover scope and lookup mismatches, known mismatch precedence over an unknown key, explicit absence, unknown statuses, partial and unavailable sources, all severity buckets, true zero, future dates, case-sensitive identity, ASCII ordering, input immutability, strict validation and forged derived output. The root authors independent complete MCP oracles before reading this implementation.

The input caps each collection at eight before analysis. The maximum-cardinality cases use all sixteen rows, 48-character aliases and extreme accepted offsets. Dense, sparse and mixed scored envelopes pass through the canonical publication validator; the unscored measurement includes the complete `hugr/unscored/1` outer object and all findings. The suite emits `HUGR_PREVENT_REPOSITORY_CONTEXT_BOUND` with exact UTF-8 receipts.

At the fixed reporting time `2026-01-01T00:00:00Z`, the specified maximum-cardinality fixtures produced:

| Specified record | UTF-8 bytes |
| --- | ---: |
| Dense supplied input | 5,300 |
| Dense canonical scored envelope | 11,439 |
| Sparse canonical scored envelope | 9,921 |
| Mixed canonical scored envelope | 11,497 |
| Complete unscored outer object | 7,240 |

Local typecheck and the complete Sentry suite passed on the first run: **969 tests / 26 files**, including **39 new cases** and the existing 930 regressions. The complete suite used the verbose reporter from the start and emitted the boundary receipt in that run. No extraction rerun was needed. The scored dense, sparse and mixed cases respectively retain scores of 50, 100 and 40, with numerical coverage of 1, 0.125 and 0.625. The full unscored case retains eight known-resolution findings and eight integrations while a mismatched selection scope leaves zero comparable findings.

The unchanged 20,000-byte cap applies to a complete canonical scored envelope or complete unscored outer object. It does not describe duplicated text-plus-structured MCP transport. These concrete fixtures are measurements, not an exhaustive mathematical maximum, latency benchmark, token estimate or model-utility study. Oversized canonical results fail explicitly; no evidence trimming or cap relaxation occurs.

Provider-call absence is based on source review, not network tracing. Shared runtime admission and cooperative cancellation remain unchanged. Live provider permissions, retries, paging, rate limits and upstream cancellation remain outside this qualification. The six legacy files, dependencies, lockfile and workflows remain unchanged. Candidate MCP verification, complete Foundation CI and a separate explicit registration/install gate remain prerequisites for promotion.
