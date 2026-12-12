# Release-target references — bounded offline evidence audit

The existing catalog ID is `vercel/canary_rollback_context`. The candidate MCP name is `vercel_release_target_reference_snapshot`, exported as `@hugr/vercel/release-target-reference-snapshot`. Its API is `TOOL`, `ReleaseTargetReferenceInput`, `ReleaseTargetReferenceFindings` and `assessReleaseTargetReference(raw, now)`.

## Operator question and preserved implementation

For the supplied release stages and alias observations, which explicit target references have supporting deployment-identity observations, which have an explicit gap or returned-identity mismatch, and which remain unknown? Separately, does the supplied current-stage reference identify a stage in the supplied configuration, and what traffic observation was actually reported for that stage?

The original handler chooses the newest custom alias as production, chooses an earlier deployment from a READY production-filtered list as stable, and substitutes zero traffic when it cannot find the current stage. It then emits abort/reassignment instructions. Those selection heuristics do not establish actual production routing, operational stability, a current traffic value or a suitable rollback target. The original handler, schema, types, metadata, index and regression tests remain unchanged and unqualified.

This candidate accepts explicit normalized references and lookup observations instead of selecting an alleged production alias or stable deployment. It does not invoke or repair the legacy collector. The existing canary snapshot reviews check evidence; release-flag and Edge Config snapshots compare supplied flag or metadata observations. This contract audits concrete references and returned identities across independently supplied collections.

## Strict input and limits

The input requires `scopeAlias`, `projectAlias`, `capturedAt`, the literal basis `supplied_release_target_references`, `releaseEnabled`, `releaseUpdatedAt`, `currentStage`, and three source collections.

| Evidence | Contract |
|---|---|
| Release metadata | `releaseEnabled` is boolean or null; `releaseUpdatedAt` is an epoch or null. These remain independent of stage-list availability. |
| References | Strict `{state: "known", alias}`, `{state: "none"}` or `{state: "unknown"}`. Used for current stage and every stage/alias target. |
| `stages` | `{state, records}` with at most six `{alias, target, trafficPercent, status}` rows. Traffic is a finite number from 0 through 100, or null. Status is `pending`, `active`, `complete`, `other` or `unknown`. |
| `aliases` | `{state, records}` with at most six `{alias, target, createdAt}` rows; the timestamp may be null. Alias labels are anonymous record identities, not hostnames. |
| `deployments` | `{state, records}` with at most twelve `{requestedAlias, outcome, returnedAlias, status, createdAt}` lookup observations. Outcome is `found`, `confirmed_absent` or `unknown`; normalized status is `ready`, `building`, `error`, `other` or `unknown`. |

All objects are strict. Each collection declares `complete`, `partial` or `unavailable`; an unavailable collection must be empty. Complete describes the caller's supplied selection, not a full project inventory or proof that every relevant lookup was attempted. Stage and alias identities are unique within their own separate namespaces; deployment lookup identities are unique by `requestedAlias`. Several references may intentionally share one deployment lookup.

A found lookup must have a non-null `returnedAlias`. Its status and timestamp can independently be unknown. A confirmed-absent or unknown lookup must have `returnedAlias: null`, `status: "unknown"` and `createdAt: null`; no returned deployment metadata can be attached to a non-found observation. Confirmed absence is an explicit scoped supplied observation. An omitted, denied, failed or unavailable lookup cannot be normalized to confirmed absence.

Aliases use the shared 1–48-character ASCII letter/digit/underscore/hyphen contract. All known timestamps use the shared integer epoch range 1 through 4,102,444,800. The input retains reported times before, equal to or after capture; it does not derive freshness, stability, chronology or causation. Stage traffic values can be successive configuration observations and are never summed as a simultaneous traffic partition.

Raw provider identifiers, URLs, domains, commit details, personal data, deployment payloads, credentials and commands are outside the contract. Alias syntax alone cannot establish anonymization, consistent scope or provenance; the caller must normalize authorized observations before invocation.

## Exact target joins and retained witnesses

Stage and alias rows are sorted independently by their alias. Deployment observations are sorted by `requestedAlias`. A known target joins only to the exact requested identity. The returned identity is compared after that join; it is never a substitute lookup key.

| Target/lookup evidence | Classification | Reason |
|---|---|---|
| Explicit target `none` | `gap_or_mismatch` | `reference_absent` |
| Unknown target | `unknown` | `reference_unknown` |
| Known target, no supplied lookup in complete/partial source | `unknown` | `lookup_not_supplied` |
| Known target, deployment source unavailable | `unknown` | `source_unavailable` |
| Matched requested identity, unknown outcome | `unknown` | `lookup_unknown` |
| Matched requested identity, confirmed absence | `gap_or_mismatch` | `deployment_confirmed_absent` |
| Found, returned identity different from requested target | `gap_or_mismatch` | `identity_mismatch` |
| Found, returned identity equals requested target | `supported` | `identity_matched` |

Every original stage/alias row remains with `deploymentIndex`, `classification` and `reason`. A null index means no lookup joined. Each deployment retains its original fields and two sorted reverse-witness arrays, `stageIndexes` and `aliasIndexes`; unknown or mismatched lookup observations still have witnesses when actually referenced. Indexes are zero-based in the canonical sorted collections. An unused lookup remains present with both arrays empty. A supported identity says nothing about deployment health or routing, even when the normalized status is ready or error.

Current-stage resolution is separate. `currentStageResolution` contains `stageIndex`, `classification` and `trafficPercent`. An exact stage match yields `stage_observed` and copies the supplied traffic, including explicit zero or null. Known current stage omitted from a complete stage collection yields `not_in_supplied_configuration`; omission from a partial collection yields `observation_not_supplied`; an unavailable stage source yields `source_unavailable`. Explicit `none` yields `reference_absent`, and unknown yields `reference_unknown`. Every non-matching case retains null traffic. Alias names and deployment target identities cannot satisfy a stage-identity lookup.

## Denominators, source quality and unscored retention

Each supplied stage row and alias row contributes one selected target reference. `supported` and `gap_or_mismatch` are determinate; unknown references are excluded from the score denominator. `gapOrMismatchSharePercent` and the canonical score equal gap/mismatch references divided by determinate references, multiplied by 100 and rounded with the shared helper. It describes absent target references, confirmed-absent requested deployments and mismatched returned identities. It is not a deployment failure rate, production routing assessment or rollback recommendation.

Canonical confidence and `coverage.referenceResolutionFraction` equal determinate references divided by all selected stage plus alias references. Counts retain selected, supported, gap/mismatch, unknown and determinate values separately for each family and in total, plus supplied/used/unused deployment lookup counts. Shared deployment targets do not deduplicate stage/alias rows, and current-stage resolution never adds a scored reference. Source record counts equal supplied collection sizes; the separately supplied release metadata is one observation bundle.

`coverage.state` describes all supplied evidence quality. It is partial when any source is partial/unavailable, any selected target reference is unknown, release enabled/update metadata is unknown, current stage is unresolved, stage traffic/status is unknown, alias creation time is unknown, or any deployment lookup outcome/returned-object metadata is unknown. This includes unused deployment observations. The required null/unknown placeholders on a confirmed-absent lookup are not additional metadata defects. A known current stage absent from the supplied complete configuration remains a distinct scoped result and degrades current-stage context without changing target-reference score or confidence. Full target-reference confidence can coexist with metadata degradation and a zero numerical confidence penalty.

No determinate reference returns `not_scored` with complete typed findings. The existing runtime unscored boundary can retain all accepted source states, release flags, traffic observations, lifecycle metadata, lookup rows, forward/reverse witnesses, current-stage resolution, counts and null share. Empty selected reference collections have null coverage; a nonempty all-unknown selection has coverage zero. Neither becomes a zero score. An observed all-supported selection can produce a scored zero.

The findings schema reconstructs the normalized input and recomputes exact sorting, identity joins, classifications, current-stage resolution, traffic copy, reverse witnesses, all family/total counts, quality and percentages. Fabricated or internally inconsistent output is rejected. No evidence is trimmed to fit publication limits.

## Handwritten fixtures and bounded verification

The provider fixture has three stage and three alias references. Two references share a supported deployment; one stage receives a different returned identity; one alias explicitly has no target; one stage target is unknown; and one alias lookup was not supplied. Counts are two supported, two gaps/mismatches and two unknown, yielding score 50 and confidence 2/3. The current stage separately reports traffic 50. Two further deployment observations remain unused, including a confirmed-absent observation and a ready status that is not designated stable.

The unscored variant retains all six rows and all deployment metadata, with all target references unknown or omitted. The current stage and its known traffic remain available. Inputs and complete expected findings are handwritten; expectations are not obtained from analyzer output.

Provider typecheck passed, and the complete Vercel suite passed 447 tests across 32 files. The added analytical cases cover exact requested-identity joins, mismatched returns, shared lookup witnesses, separate family denominators, all current-stage resolution states, known zero versus unknown traffic, independent metadata including unused rows, explicit absence versus missing/unknown lookups, all empty source states, strict admission bounds, fabricated derived findings, deterministic ordering and input immutability. Original live regressions remain intact.

Maximum-cardinality fixtures exercise six stages, six aliases and twelve lookup observations, all 48-character aliases, extreme accepted timestamps, and known fractional traffic. Sparse and dense identity joins exercise both unused and used reverse witnesses. The unscored variant retains every known deployment observation even though none matches a requested target. At the fixed reporting clock `2026-01-01T00:00:00Z`, the measured UTF-8 JSON sizes are:

| Record | Bytes |
|---|---:|
| Supplied maximum-cardinality input | 5,085 |
| Complete scored envelope with one determinate reference and unused lookups | 12,378 |
| Complete scored envelope with twelve determinate references | 12,357 |
| Complete `hugr/unscored/1` outer record retaining all rows | 7,325 |

The test emits `HUGR_RELEASE_TARGET_REFERENCE_BOUND`; these same fixtures were also measured directly through the shared canonical preparation helper. Both scored variants and the full unscored record preserve all six stages, six aliases and twelve deployment observations. Measurements are exercised fixtures, not an exhaustive maximum proof, token measurement, latency benchmark or utility comparison. Publication above the unchanged 20,000-byte canonical limit must fail explicitly. The zero-provider-call label is supported by source review rather than instrumented network tracing.

The analyzer imports only Zod and shared snapshot primitives. It performs no SDK/provider call, credential lookup, file access, persistence, deployment, alias reassignment, traffic change, command generation or rollback. Live provider permissions, paging, rate limiting, retries and network cancellation are outside this qualification. Existing runtime admission and cancellation behavior remain unchanged.

Provider typecheck and the complete Vercel regression suite are followed by root-owned official-client candidate stdio, independent review and Linux Foundation CI. Catalog promotion, production registry changes, clean production-install verification and an exact-head green merge remain separate gates. The preserved live handler and legacy name remain unqualified; this candidate does not publish a runtime release.
