# Issue event detail evidence — bounded offline qualification

The preserved handler selects the first fetched issue event, requests one detail, keeps only the first exception and selected tail frames/breadcrumbs, and renders raw request/user/local-variable context. An event-list failure becomes an empty list in some presentation paths. The incident layer also substitutes sampled event buckets for missing histograms, equates events with requests for impact estimation, and derives regression/causal hypotheses from that evidence. Its imported handler, schema, metadata, types, verdict, skill, diagram, index and original regression tests remain unchanged and unqualified.

## Operator question and public API

For an explicitly supplied selection of one issue's event references, which have a detail lookup matching both the requested event identity and the focal issue identity, which have a confirmed-absent detail observation, and which remain unresolved? The snapshot keeps all normalized diagnostic metadata, timestamp discrepancies, missing lookups and unused records so an operator can inspect the evidence without treating missing detail as a diagnosis.

- MCP name: `sentry_issue_event_detail_snapshot`.
- Export: `@hugr/sentry/issue-event-detail-snapshot`.
- Symbols: `TOOL`, `IssueEventDetailInput`, `IssueEventDetailFindings`, `assessIssueEventDetail`.
- Existing catalog ID: `sentry/issue_triage_and_forensics`.
- Scope: `offline_snapshot`; the original live name stays unregistered.

Input requires `scopeAlias`, `issueAlias`, `capturedAt`, basis `supplied_issue_event_detail_evidence`, one issue lookup, an event selection and detail lookups. Every object is strict and every field is required. Aliases are 1–48 ASCII letters/digits/underscores/hyphens. Known times are integer epoch seconds from 1 through 4,102,444,800; observed counts are integers from zero through 1,000,000, or null when unknown.

| Source | Required fields and limits |
| --- | --- |
| `issue` | `state`, `outcome`, `returnedAlias`, `status`, `eventCount` |
| `events` | `state` and up to **8** records of `eventAlias`, `occurredAt`, `platformAlias` |
| `details` | `state` and up to **8** records of `requestedAlias`, `outcome`, `returnedAlias`, `issueAlias`, `occurredAt`, `exception: {state, typeAlias}`, `inAppFrames`, `breadcrumbs`, `requestContext`, `userContext` |

Source state is complete, partial or unavailable. An unavailable event/detail source must be empty; an unavailable issue lookup must have unknown outcome. Unique event aliases and unique requested detail aliases are required within their own collections. The arrays need not contain the same keys: missing detail lookups and unused detail rows are meaningful evidence. Completeness is the caller's assertion about the supplied selection; it does not prove complete provider paging, project coverage or an attempted lookup for every selected reference.

Lookup outcome is found, confirmed absent or unknown. A found lookup requires a returned alias. A nonfound lookup requires null returned identity and null/unknown metadata; in particular its detail exception is `{state: "unknown", typeAlias: null}`. Issue status is unresolved, resolved, ignored, reprocessing, other or unknown. Status and event count remain independent context.

A found detail can have unknown issue identity, timestamp, counts or other metadata. Exception, request-context and user-context states are present, confirmed absent or unknown. Only a present exception observation may carry a type alias, and its type can still be unknown. Frame/breadcrumb counts are caller-supplied normalized observations; known zero remains different from unknown. They do not certify that the entire original payload was inspected. Exception presence and the separate normalized frame count are independent observations, not a reconstruction of the original first-exception structure.

Supply consistently scoped, authorized observations. A denied, failed, omitted, expired or unavailable lookup cannot be silently normalized to confirmed absence. No raw event/issue IDs, exception text, stack frames, local variables, breadcrumb content, request URLs/headers, user identities or credentials are accepted as dedicated fields. Alias syntax cannot independently certify anonymization or provenance.

## Joins and canonical findings

Findings retain all input fields and source states, sorting events by `eventAlias` and details by `requestedAlias` using ASCII order. They add an identity result to the main issue lookup, a detail index/resolution to each selected event, a reverse event index to every supplied detail, independent event/issue identity comparisons, signed capture-relative offsets, and trusted list/detail timestamp comparisons. Indexes are zero-based in the canonical output arrays. Input arrays are never mutated.

| Selected event lookup | Resolution | Detail state |
| --- | --- | --- |
| No row and unavailable detail source | `source_unavailable` | unknown |
| No row in complete or partial source | `not_supplied` | unknown |
| Explicit unknown outcome | `lookup_unknown` | unknown |
| Explicit confirmed-absent outcome | `confirmed_absent` | confirmed absent |
| Found, returned event alias differs from requested alias | `event_identity_mismatch` | unknown |
| Found, event identity matches, issue alias unknown | `issue_identity_unknown` | unknown |
| Found, event identity matches, different issue alias | `issue_identity_mismatch` | unknown |
| Found, event and focal issue identities match | `matched` | present |

The requested alias chooses the selected event. A returned alias cannot redirect a lookup or fill another event's missing row. The event and issue identity comparisons are independent: an event mismatch can coexist with a matched issue identity. Event mismatch has precedence for the selected event's resolution. Nonfound detail rows have issue identity `not_applicable`; their required null metadata does not assert a missing issue or missing diagnostic context.

`usedDetails` counts requested keys that occur in the selection, including mismatched, absent or unknown lookups. All other detail rows remain present with a null event index. Neither unrelated alias equality across namespaces nor the main issue's metadata establishes an event/detail association. A mismatched or confirmed-absent main issue lookup does not erase a separately supplied detail whose explicit issue alias matches the selected focal alias.

Each known event/detail timestamp retains `occurredAt - capturedAt`, including negative, zero and future offsets. A selected event receives `timestampComparison` and `timestampDeltaSeconds` only when both identities match and both timestamps are known. The delta is detail time minus selected-event time. A known difference keeps detail presence while disclosing disagreement. Missing or mismatched evidence is not compared as if it described the same event.

The eight summary counts are `selectedEvents`, `detailsPresent`, `detailsAbsent`, `detailsUnknown`, `determinateEvents`, `suppliedDetails`, `usedDetails` and `unusedDetails`. The findings validator reconstructs the strict input and recomputes every identity, index, ordering, offset, count, ratio and quality classification. It rejects inconsistent derived findings; it does not authenticate the observations' provenance.

## Denominator, quality and complete unscored evidence

`detailGapSharePercent` and the scored decision are **confirmed-absent details / determinate selected event details × 100**, rounded to two decimals. Determinate means identity-and-issue-matched presence or explicitly confirmed absence. The ratio describes available detail-lookup evidence, not event loss, incident severity, forensic completeness or an issue-resolution rate.

Confidence and `coverage.determinateEventFraction` are the exact **determinate selected details / selected event references** fraction. Every selected alias counts once. Issue status/count, diagnostic metadata and unused details do not change either denominator. A present detail with unknown exception/count/context metadata remains present; it cannot certify a complete diagnosis.

`coverage.state` is partial if any source is incomplete, any selected detail is unresolved, main-issue identity or applicable metadata is unknown/mismatched, selected timestamp/platform is unknown or future, supplied found-detail identity or applicable metadata is unknown/mismatched/future, or trusted selected/detail timestamps differ. Unused supplied metadata is included. Schema-required null/unknown placeholders on explicitly absent lookups do not themselves degrade quality. Full numerical event coverage can therefore coexist with partial independent context and zero numerical confidence penalty.

With no determinate selected detail, the result is complete typed unscored evidence. An empty selection has null coverage; a nonempty wholly unresolved selection has zero coverage. All selected events, unused lookups, identity mismatches, source states, diagnostic metadata, signed offsets and null share survive. The runtime can expose these findings through `hugr/unscored/1` without inventing a successful decision. An empty selection does not establish an error-free issue.

The provider's complete handwritten two-event fixture has one matched detail and one explicit absence: gap share **50**, event coverage **1**, complete context. Its separate tests exercise missing/unavailable/unknown lookups, both independent identity mismatches, absent main issue context, unused rows, timestamp discrepancies/future values, zero versus unknown metadata, strict invalid inputs, output tampering and full unscored retention. The root prepares independent complete official-client oracles before reviewing this implementation.

## Bounds and execution boundary

The input caps both event selection and detail lookups at eight and rejects excess before analysis. All accepted observations and metadata remain present; no output trimming or cap relaxation occurs. Maximum-cardinality fixtures use all sixteen rows, 48-character aliases, extreme accepted timestamps and counts, and a fixed report clock. Separate dense, sparse/unused, mixed-identity and complete unscored records are measured through the canonical publication boundary. The test emits `HUGR_ISSUE_EVENT_DETAIL_BOUND` with exact UTF-8 byte receipts.

At the fixed reporting time `2026-01-01T00:00:00Z`, the maximum-cardinality fixtures produced:

| Specified record | UTF-8 bytes |
| --- | ---: |
| Dense supplied input | 5,224 |
| Dense canonical scored envelope | 12,229 |
| Sparse/unused canonical scored envelope | 12,129 |
| Mixed-identity canonical scored envelope | 11,928 |
| Complete unscored outer record | 7,383 |

Local typecheck and the complete Sentry suite passed on the first run: **930 tests / 25 files**, including **32 new cases** and the existing 898 regressions. The normal passing-suite reporter omitted console output, so the already passing boundary case was selected once with the verbose reporter to extract the receipt above; this extraction did not replace the complete suite. No original test, dependency, lockfile or workflow changed.

The unchanged 20,000-byte cap applies to a complete canonical scored envelope or complete unscored outer record, not duplicated text-plus-structured MCP transport. Specified fixtures are measurements rather than an exhaustive mathematical maximum or a token, latency or model-utility benchmark. An oversized canonical result fails explicitly.

This analyzer imports only Zod and shared offline snapshot primitives. Provider-call absence is based on source review, not network tracing. There is no provider call, credential loading, file access, persistence, account discovery, cross-system lookup, incident escalation or remediation. Shared runtime admission and cooperative cancellation remain unchanged; live provider permissions, retries, rate limits, paging and upstream cancellation remain outside qualification. Original regressions, candidate MCP verification, full candidate Foundation CI and a separate explicit registration/install gate are required before promotion.
