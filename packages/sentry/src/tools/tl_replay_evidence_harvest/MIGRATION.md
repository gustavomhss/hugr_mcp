# Replay issue associations — bounded offline evidence audit

The preserved live handler searches for a replay, retrieves its detail, queries issues using up to ten replay `errorIds`, and joins those values directly to `issue.id`. Its tests use identical strings for both identifiers; those fixtures do not verify the identity relationship. It labels matched references an issue resolution rate, treats an empty error-reference list as a clean session, derives escalation grades from issue priority, and includes user details and URLs. The imported handler, schema, metadata, types and regression tests remain unchanged and unqualified.

Sentry's primary API documentation lists `error_ids` in the [replay response](https://docs.sentry.io/api/replays/retrieve-a-replay-instance/), shows separate `eventID` and `groupID` fields in the [project event response](https://docs.sentry.io/api/events/retrieve-an-event-for-a-project/), and identifies the [issue detail endpoint](https://docs.sentry.io/api/events/retrieve-an-issue/) by `issue_id`. These documents do not establish the equality assumed by the original join. This candidate requires explicitly supplied normalized associations and performs no live API validation.

## Operator question and API

For one selected replay, which supplied error references have an explicit association to a supplied issue observation, which have a confirmed association-evidence gap, and which remain unresolved? The audit retains the exact joins, omitted lookups, unused associations and independent issue statuses. Existing Sentry snapshots compare counts, rates, durations, quantiles or backlog metadata; this candidate audits a bounded relationship across three separate evidence collections.

- MCP name: `sentry_replay_issue_association_snapshot`.
- Package export: `@hugr/sentry/replay-issue-association-snapshot`.
- API: `ReplayIssueAssociationInput`, `ReplayIssueAssociationFindings`, `assessReplayIssueAssociation` and `TOOL`.
- Context: `scopeAlias`, `replayAlias`, `capturedAt`, and the literal basis `supplied_replay_error_issue_associations`.
- Input collections: `references: {state, errorAliases}`, `associations: {state, records: [{errorAlias, outcome, issueAlias}]}`, and `issues: {state, records: [{issueAlias, presence, status}]}`.

Each collection accepts zero to sixteen records. Aliases use the shared one-to-48-character ASCII alias syntax; capture time uses the shared bounded integer epoch schema. All objects are strict. Each collection key is unique. Error and issue aliases have independent namespaces: identical text does not create a link. The operator supplies an authorized, consistently scoped mapping; the snapshot cannot verify its provenance. Raw event, replay or issue identifiers, personal information, URLs, issue titles, stack traces, payloads, severity and credentials are outside this contract. Alias syntax alone cannot prove anonymization.

## Evidence and identity rules

Every source declares `complete`, `partial` or `unavailable`. An unavailable source must have an empty collection. Completeness concerns the caller's selected evidence; it is not organization-wide completeness or proof that every possible lookup was attempted. An omitted row remains unobserved even when the supplied table is complete.

An association has outcome `linked`, `confirmed_unlinked` or `unknown`. Only `linked` carries a non-null issue alias. The other outcomes require `issueAlias: null`. An issue observation has presence `present`, `confirmed_absent` or `unknown`; its normalized status is `unresolved`, `resolved`, `other` or `unknown`. Status must be `unknown` unless presence is `present`. A present issue can have unknown status independently of its observed presence.

Confirmed-unlinked and confirmed-absent are explicit supplied observations within the declared scope at capture time. A failed, denied, omitted or unavailable lookup cannot be normalized to either negative observation. The states do not establish deletion, remediation or global nonexistence. No provider collection or identity coercion occurs here.

| Selected reference evidence | Classification | Reason |
|---|---|---|
| No association record supplied | `unresolved` | `association_not_supplied` |
| Association outcome unknown | `unresolved` | `association_unknown` |
| Explicitly confirmed unlinked | `confirmed_unlinked` | `association_confirmed_unlinked` |
| Explicit link, issue record omitted | `unresolved` | `issue_not_supplied` |
| Explicit link, issue presence unknown | `unresolved` | `issue_presence_unknown` |
| Explicit link, issue confirmed absent | `linked_issue_absent` | `issue_confirmed_absent` |
| Explicit link, issue present | `linked_issue_present` | `issue_present` |

Findings sort references and associations by error alias, and issue observations by issue alias. Reference rows contain the matching association and issue indexes, or null. Every association retains a reference index or null; every issue observation retains the sorted indexes of the selected references that actually reach it. Indexes are zero-based within those sorted output collections. An association or issue used by no selected reference remains present with null/empty usage indexes. Multiple distinct references may explicitly map to the same issue; no repeated issue detail is synthesized.

## Denominators, unknowns and full unscored evidence

A determinate reference is confirmed unlinked, linked to a present issue observation, or linked to a confirmed-absent issue observation. The evidence-gap numerator is confirmed-unlinked references plus references explicitly linked to confirmed-absent issue observations. Score is this numerator divided by determinate selected references, expressed as a percentage through the shared rounding helper. It is a descriptive evidence-gap share, never an error, failure, incident or resolution rate.

Confidence and `coverage.determinateReferenceFraction` are determinate references divided by all selected references. Each distinct selected error alias counts once, including when several reference one issue. Issue status, distinct issue count and unused records never enter either denominator. Every source's reported record count equals its supplied collection length; there are no inferred fetched totals or account-wide populations.

`coverage.state` summarizes all supplied evidence, not just selected-reference resolution. It is partial if any source is partial/unavailable, any selected reference is unresolved, any supplied association outcome is unknown, any supplied issue presence is unknown, or any present issue has unknown status. This includes unused unknown metadata. The schema-required unknown status on a confirmed-absent or unknown-presence issue is not an additional missing-status defect. A known unused linked association remains an association observation; an omitted issue detail for that unused association is not converted to a negative assertion. Source diagnostics separately disclose declaration/metadata unknowns and missing lookups needed by selected references. Full reference confidence can therefore coexist with degraded independent metadata and a zero numerical confidence penalty.

No determinate reference produces a complete typed `not_scored` result. The runtime can expose its full findings as `hugr/unscored/1`: all source states, sorted reference evidence, unused association records, independent issue statuses, usage indexes, counts and null share remain available. A nonempty all-unresolved selection has reference coverage zero; an empty selection has coverage null. An empty, partial-empty or unavailable reference source remains distinguishable and does not assert an error-free session. No missing observation becomes a zero score.

The handwritten four-reference example has one linked/present reference, one linked/confirmed-absent reference, one explicitly confirmed-unlinked reference and one omitted association. It retains a further unused association and a present/resolved unused issue. Its evidence-gap share is 2/3 = 66.67%, with reference confidence 3/4 = 0.75. Selecting only the omitted reference produces unscored evidence while retaining all four supplied associations and all three issue observations as unused.

## Bounds and publication boundary

The schemas cap every collection at sixteen, every alias at 48 characters, all indexes at 0–15 and all counts at 0–16. Findings validation reconstructs the normalized input and independently recomputes sorting, classifications, indexes, counts, usage, degradation state and share; internally inconsistent derived output is rejected. The byte fixture retains all maximum-cardinality observations and maximum-length aliases in both the complete scored canonical record and the complete unscored outer record. At a fixed report time of `2026-01-01T00:00:00Z`, three partial collections and sixteen explicit links to confirmed-absent issue observations produced these UTF-8 JSON measurements:

| Record | Bytes |
|---|---:|
| Supplied input | 5,383 |
| Complete scored `hugr/1` envelope | 13,301 |
| Complete `hugr/unscored/1` outer record after changing each issue presence to unknown | 8,317 |

Both output fixtures preserve all sixteen reference rows, sixteen associations and sixteen issue observations. The test records measurements as `HUGR_REPLAY_ISSUE_ASSOCIATION_BOUND`; the same fixtures were measured directly through the shared canonical preparation helper. These measurements are not an exhaustive proof for every accepted combination. Oversized canonical output must fail explicitly rather than trim evidence.

No replay recording, issue content, account discovery, SDK request, credential loading, persistence, escalation, remediation, customer impact, causal explanation, session health, issue-resolution outcome or live Sentry integration is claimed. This is the only proposed qualified implementation for the existing `sentry/replay_evidence_harvest` ID. The legacy name remains unregistered. Candidate review and official-client stdio verification, full Linux candidate CI, and subsequent production registry/install CI remain separate required gates.
