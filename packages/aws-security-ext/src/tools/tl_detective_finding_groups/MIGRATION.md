# Related-reference overlap: bounded offline scope

## Identity and source boundary

- Existing catalog ID: `aws-security-ext/detective_finding_groups`.
- Supplemental MCP name: `aws_detective_related_reference_overlap_snapshot`.
- Qualification scope: `offline_snapshot`; canonical scored contract: `hugr/1`.
- Pure implementation: `snapshot.ts`; narrow package export: `@hugr/aws-security-ext/related-reference-overlap-snapshot`.

The operator question is: across selected supplied investigation observations, which anonymous finding references and finding-group references recur, and how much observed reference overlap exists between the observations?

The imported handler is not a finding-group membership collector. It calls `ListIndicatorsCommand` once with `GraphArn`, `InvestigationId: entity_arn` and `MaxResults`, renders indicator types and truncated indicator details, and does not follow `NextToken`. Its metadata describes finding groups and member resource profiles, while its schema describes `entity_arn` as an entity ARN. The provider API actually expects an investigation identifier. These legacy mismatches are recorded here; the original handler, schema, types, metadata and regression tests remain unchanged and unqualified.

The [AWS ListIndicators contract](https://docs.aws.amazon.com/detective/latest/APIReference/API_ListIndicators.html) distinguishes `RELATED_FINDING` and `RELATED_FINDING_GROUP` indicators. [RelatedFindingDetail](https://docs.aws.amazon.com/detective/latest/APIReference/API_RelatedFindingDetail.html) contains a finding ARN, type and IP address. [RelatedFindingGroupDetail](https://docs.aws.amazon.com/detective/latest/APIReference/API_RelatedFindingGroupDetail.html) contains only a group ID. These are separate references related to an investigation; this response does not supply a finding-to-group membership edge. The snapshot therefore compares supplied related references across investigations and never constructs such an edge.

No Detective graph discovery, original live API request, credential loading, raw indicator detail, threat classification, remediation, persistence or external account access is part of this implementation. The score does not establish threat relationships, shared cause, attack campaigns, severity, detection coverage or response effectiveness. An observed reference overlap is not an independent validation of Detective's underlying analysis.

## Supplied input and bounds

The strict input accepts `scopeAlias`, `capturedAt`, `selectionState`, the literal basis `supplied_selected_investigation_related_references`, and `investigations`.

Each investigation observation has an anonymous `alias`, a `state` of `complete`, `partial` or `unavailable`, and separate `findingAliases` and `findingGroupAliases` lists. A complete row attests that its supplied related-reference projection is complete for that selected investigation. A partial row can contain known references without claiming that all references were supplied. An unavailable row must contain two empty lists. A complete empty row, a partial empty row and an unavailable row are distinct evidence states.

`selectionState` describes the caller's intended selection of investigations. It can be complete or partial independently of individual list states. `capturedAt` is supplied context, not a freshness check or a per-reference event time. The caller asserts comparable observation scope and consistent alias identity within each reference kind. The implementation does not independently verify completeness, provenance, alias anonymization, identity or comparability.

| Bound | Limit |
| --- | ---: |
| Selected investigation observations | 1–6 |
| Distinct typed references across all observations | 24 |
| Distinct finding references | 24, subject to the combined typed-reference limit |
| Distinct finding-group references | 6, subject to the combined typed-reference limit |
| Total reference occurrences across all lists | 64 |
| Unordered investigation pairs | 15 |
| Anonymous aliases | 1–48 ASCII letters, digits, underscores or hyphens |
| Capture time | Integer epoch seconds from 1 through 4,102,444,800 |
| Canonical payload | Existing 20,000 UTF-8 byte publication boundary |

Duplicate investigation aliases and duplicate references within a single typed list are invalid. The same typed reference may recur in different observations. A finding and a finding group may share the same alias text: they remain two distinct typed references, including for the combined limit and score denominator. Unsupported fields, raw provider identifier syntax, malformed state combinations and excess data fail input validation rather than being truncated.

## Derived evidence and interpretation

All supplied investigation rows and both lists survive in findings, sorted by alias. The reverse `references` index contains one entry per `(kind, alias)`, its sorted `investigationAliases`, and its `observedInvestigationCount`. It is the deduplicated union and the witness source for every overlap count. There is no second full union list and no repeated alias witness list on every pair.

Every selected unordered investigation pair receives a row. Same-kind reference intersections produce `observedFindingOverlapCount`, `observedFindingGroupOverlapCount` and their sum `observedReferenceOverlapCount`. A finding alias never matches a group alias. Pair state is complete when both observations are complete, partial when both are available and at least one is partial, and unavailable when either observation is unavailable. All three counts are null for unavailable pairs. Available complete or partial pairs report their observed counts, including zero.

Selection incompleteness changes overall coverage, not the completeness of a particular pair of complete supplied lists. Zero observed overlap does not establish independent investigations or a lack of threat relationships. A finding and group present in the same observation do not establish membership between them. No joins or correlations are asserted in the canonical envelope.

Counts retain observation states, total occurrences, distinct references by kind, repeated references and pair states. Coverage is complete only when the selection and every observation list are complete. `completeObservationListFraction` is complete rows divided by selected rows. It is also the envelope's confidence value and is explicitly completeness arithmetic, not a calibrated probability.

## Score and unscored evidence

`observedRepeatedReferenceSharePercent` is rounded to two decimal places:

`100 × distinct typed references observed in at least two investigation lists / distinct typed references in the supplied union`.

Each distinct typed reference contributes once to the denominator, even when it occurs in many observations. This is a descriptive score of the supplied observed subset. Partial lists contribute their known references. Missing evidence can change both numerator and denominator, so the score is neither an estimate nor a lower or upper bound for complete provider data.

A positive union permits a score. One nonempty investigation has a zero repetition score and no pair rows. Positive partial-only observations can be scored with a complete-list fraction of zero and a partial verdict. A partial selection or any partial/unavailable row produces `partial_reference_overlap`; otherwise the verdict is `observed_reference_overlap`.

For example, complete observation `a` supplies findings `f1, shared` and group `shared`; partial observation `b` supplies findings `f3, shared` and groups `g2, shared`. There are seven occurrences, five distinct typed references and two repeated typed references, giving 40%. The same text `shared` belongs to separate finding and group namespaces. The pair has one shared finding reference and one shared group reference; it has no inferred membership edge.

An empty observed union has no denominator and returns `not_scored` with `insufficient_evidence`. It does not become a zero or perfect score. Findings preserve the complete-empty, partial-empty and unavailable observations, reverse index, pair states and known zero or unavailable null counts. The reviewed runtime adapter opts into the existing `hugr/unscored/1` evidence contract so both JSON and Summary modes retain the same complete findings with `isError: true`. Malformed input instead follows `invalid_arguments` without supplied evidence. The 20,000-byte bound rejects excess payload explicitly without truncation.

## Dependency and execution boundary

The snapshot imports only Zod and the shared snapshot primitives. It does not import the provider adapter or any AWS SDK. The four pinned clients used by unqualified provider code (`client-detective`, `client-fms`, `client-macie2`, `client-sso-admin`, all `3.1055.0`) are development dependencies. The direct package export reaches only the pure snapshot file. Development typechecks and the original mocked suites still install the SDKs.

The bounded synchronous calculation uses the existing runtime admission, response-size and cooperative cancellation behavior; it adds no independent cancellation or timeout guarantee. `providerCalls: 0` is supported by source inspection of the pure import/call path, not an instrumented network trace. No paid service, HuGR account, hosted gateway or proprietary runtime is required by this offline tool.

## Qualification coverage

The checked-in analytical tests cover independent hand-calculated findings and scores, typed namespace collisions, deduplicated unions, reverse witnesses, pair nulls, partial-only positive observations, known-empty and unavailable unscored distinctions, selection/list completeness, strict validation, bounds, deterministic permutation and canonical payload size. A maximum-bound fixture preserves six investigations, 24 distinct typed references including six group references, 64 occurrences and all 15 pair rows. Tests emit `HUGR_ACTION_ROTATION_REFERENCE` with measured scored/unscored bytes and the source-reviewed provider-call statement when executed in Linux CI.

The checked-in source and fixtures are paired with the execution evidence recorded below. Explicit production registration and its separate complete CI gate remain required before merge.

## Recorded candidate gate

Candidate `08e6eddbf582cf77d2629b4bebc19713b00bcb08` passed [Foundation CI 48825832601](https://github.com/gustavomhss/hugr_mcp/actions/runs/48825832601) with 18/18 jobs. This provider passed 24 tests, including 17 new analytical cases; the runtime passed 126 tests. Full semantics, observed byte measurements, independent review and dependency-isolation evidence are recorded in [the qualification record](../../../../../evidence/aws-security-ext/related_reference_overlap_snapshot.md).

The separate production-registration commit and its final CI gate are recorded in [PR #30](https://github.com/gustavomhss/hugr_mcp/pull/30). Registration must retain every original live-name rejection and exercise all 61 scored and unscored tools in the clean production installation before merge.
