# Issue-event detail evidence — offline qualification

- Catalog ID: `sentry/issue_triage_and_forensics`.
- MCP name: `sentry_issue_event_detail_snapshot`; scope: `offline_snapshot`.
- Export: `@hugr/sentry/issue-event-detail-snapshot`.
- Public symbols: `TOOL`, `IssueEventDetailInput`, `IssueEventDetailFindings`, `assessIssueEventDetail`.
- Analyzer and strict schemas: [snapshot.ts](https://github.com/gustavomhss/hugr_mcp/blob/70c86f26e9df29560ab1424b99121fae564c1e84/packages/sentry/src/tools/tl_issue_triage_and_forensics/snapshot.ts); [operator specification](https://github.com/gustavomhss/hugr_mcp/blob/70c86f26e9df29560ab1424b99121fae564c1e84/packages/sentry/src/tools/tl_issue_triage_and_forensics/MIGRATION.md); [provider tests](https://github.com/gustavomhss/hugr_mcp/blob/70c86f26e9df29560ab1424b99121fae564c1e84/packages/sentry/src/tools/tl_issue_triage_and_forensics/snapshot.test.ts).
- Local provider commit: `994566a2c9eb7a295fb299d65efbe3beaa966b35`; tree `ce3f790e8e7b243c8c0c246a55979ddef56b4fc8`.
- Four-file sorted path-plus-NUL-plus-bytes-plus-NUL digest: `85980ed3759fdae07c27756197a9eed338f048650cdf8bab4f66755b687f2276`.

| Reviewed file | Git blob |
| --- | --- |
| `snapshot.ts` | `9a5f87285395bb47e0f764db9d4e2783204418bd` |
| `snapshot.test.ts` | `e9508817be2415f63da23e27da1bebe90f148ba3` |
| `MIGRATION.md` | `3348d7e6ad010070cd779f2b3bc8bf6532211c93` |
| `packages/sentry/package.json` | `afae9077a86bb68c2905aa9ad449e9a50300c20b` |

## Operator question and bounded observations

For an explicitly supplied selection of one issue's event references, which detail lookups match both the requested event identity and the focal issue identity, which have an explicit confirmed-absent observation, and which remain unresolved? Missing lookups, unused detail rows and independent diagnostic metadata remain available for inspection.

Strict input requires `scopeAlias`, `issueAlias`, `capturedAt`, basis `supplied_issue_event_detail_evidence`, an issue lookup, an event source and a detail source. Every field is required. Aliases are 1–48 ASCII letters/digits/underscores/hyphens; known times are integer epoch seconds from 1 through 4,102,444,800; known observed counts are integers from zero through 1,000,000.

| Source | Required observations |
| --- | --- |
| `issue` | Source state, outcome, returned alias, reported status and event count |
| `events` | Source state and at most **8** distinct event aliases with nullable occurrence time and platform alias |
| `details` | Source state and at most **8** distinct requested aliases with outcome, returned event alias, focal issue alias, occurrence time, exception presence/type, in-app-frame count, breadcrumb count and request/user context-presence states |

Source states are complete, partial or unavailable. Unavailable event/detail sources must be empty; an unavailable issue lookup must have unknown outcome. Complete is an assertion about supplied observations, not verified paging, project coverage or a completed lookup for every selected event. A failed, denied, omitted or unavailable lookup cannot become confirmed absence.

Found outcomes require a returned alias. Confirmed-absent and unknown outcomes require null identity and null/unknown metadata; those placeholders do not assert missing diagnostic context. Exception, request context and user context each distinguish present, confirmed absent and unknown. Only present exception evidence may have a type alias, whose value can still be unknown. Normalized frame and breadcrumb counts are independent observations, with zero distinct from unknown; they do not certify inspection of a complete original payload. Status and issue event count remain separate context.

Raw event/issue IDs, exception messages, stack frames, local variables, breadcrumb content, request URLs/headers, user identities and credentials have no dedicated input fields. Alias syntax alone cannot guarantee anonymization, authorized provenance or common scope.

## Identities, retained evidence and score

Events sort by event alias and details by requested alias. The requested key selects the corresponding event; a returned key cannot redirect a mismatched lookup or fill another event's missing row. Event and issue identities are compared independently, and event mismatch takes precedence in the selected event's resolution.

| Selected lookup evidence | Resolution and detail state |
| --- | --- |
| Missing row with unavailable source | `source_unavailable`, unknown |
| Missing row in a complete or partial source | `not_supplied`, unknown |
| Explicit unknown lookup | `lookup_unknown`, unknown |
| Explicit confirmed absence | `confirmed_absent`, confirmed absent |
| Found with different returned event | `event_identity_mismatch`, unknown |
| Event matches, focal issue unknown | `issue_identity_unknown`, unknown |
| Event matches, focal issue differs | `issue_identity_mismatch`, unknown |
| Both event and focal issue identities match | `matched`, present |

Each selected event retains its detail index, and every detail retains a reverse event index or null. `usedDetails` counts requested keys in the selection even when the outcome is absent, unknown or mismatched. Unused rows stay visible with all original metadata. A mismatched or absent main issue lookup does not erase a separately supplied detail explicitly associated with the focal alias.

All known event/detail times retain signed occurrence-minus-capture offsets, including future values. Trusted list/detail timestamps are compared only when both identities match and both times are known. A known discrepancy retains present detail evidence and its signed detail-minus-list delta while degrading context; mismatched identities never yield a trusted timestamp comparison.

The score `detailGapSharePercent` is **confirmed-absent selected details / determinate selected details × 100**, rounded to two decimals. Determinate means identity-and-issue-matched presence or explicitly confirmed absence. Confidence and `coverage.determinateEventFraction` are the exact **determinate / selected event references** fraction. Each selected event counts once. Reported status, diagnostic metadata, event counts and unused details cannot change those denominators.

Contextual `coverage.state` is partial for incomplete sources, unresolved selected details, unknown or mismatched applicable identities/metadata, future timestamps or a trusted timestamp discrepancy. Metadata on unused found details also matters. Schema-required placeholders on explicit absent observations do not themselves degrade quality. Full numerical detail coverage can coexist with partial independent context.

No determinate selected detail yields complete typed unscored findings: empty selection has null coverage; a nonempty wholly unresolved selection has zero coverage. Every accepted row, lookup outcome, identity, timestamp, diagnostic observation and unused reverse witness survives with null share. The strict findings validator reconstructs input and recomputes every derived ordering, identity, index, offset, summary count, ratio and quality classification.

The ten original handler, schema, metadata, type, verdict, skill, diagram, index and regression files remain byte-identical to main90. The preserved live handler selects the first fetched event and only one detail, narrows exceptions/frames/breadcrumbs, renders raw context and uses empty fallbacks. Its incident layer can substitute sampled buckets for missing histograms and infer impact or hypotheses. None of that legacy behavior or `sentry_issue_triage_and_forensics` is qualified here.

## Frozen literal MCP cases and independent review

The root authored and froze both complete literal expectations before reading the analyzer. The Sentry-only oracle SHA-256 is `a30fc30a98b876ec3e11661e4654d8d1b88e8e83e441acc9c258555584495ab1`. The [combined checked-in fixture](https://github.com/gustavomhss/hugr_mcp/blob/70c86f26e9df29560ab1424b99121fae564c1e84/packages/runtime/test/issue-warning-function-cases.mjs) has SHA-256 `e535741cc1f4a15d33075e5a059615560e01de53bb9ba06af8bef2992b981459`. No expectation is calculated by the implementation under test.

The scored case keeps six selected events and six detail lookups. One trusted present detail and one explicit absence yield **score 50** with exact **coverage 2/6 (`0.3333333333333333`)**; four selected details remain unresolved. A mismatched main issue retains its reported resolved status and count 999. Separate event and issue mismatches, two missing lookups, two unused details, a +50-second trusted timestamp discrepancy, future offsets and independent diagnostic fields remain available. There are four used and two unused detail rows.

The unscored case changes the previously matched detail to a returned-event mismatch and the explicit absence to unknown. All six selected details become unresolved while all six detail rows, their independent identities, diagnostic fields, signed offsets and two unused observations remain present. An explicitly absent main issue does not remove those supplied rows or prove anything about event detail. Score share is null, coverage zero and contextual state partial.

Independent Supabase code-agent review passed at the provider commit and digest above. It manually checked both root literal oracles before reading the implementation, then reviewed source, migration, tests, export and preservation of all ten original files without running the analyzer or suites. The Sentry author did not inspect those oracles before the initial handoff.

## Local provider validation

Typecheck and the full Sentry suite passed on the first execution: **930 tests / 25 files**, comprising **32 new tests** and all **898 previous regressions**. No test failed and no correction-driven rerun occurred. The normal passing-suite reporter suppressed console output, so the already passing boundary case was selected once with the verbose reporter to extract its byte marker. That focused extraction did not replace or add a second full-suite result. No original test, dependency, lockfile or workflow changed.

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
| [Provider CI](https://github.com/gustavomhss/hugr_mcp/actions/runs/48923501797) | **930 tests / 25 files PASS**, typecheck PASS | Actual candidate checkout; exact provider byte marker agrees with the local receipt |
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
| Maximum-cardinality dense input | 5,224 |
| Dense canonical scored envelope | 12,229 |
| Sparse/unused canonical scored envelope | 12,129 |
| Mixed-identity canonical scored envelope | 11,928 |
| Complete unscored outer object | 7,383 |

`HUGR_ISSUE_EVENT_DETAIL_BOUND` records 8 selected events, 8 detail rows and 48-character aliases at the fixed report clock. It records `providerCalls: 0` with `providerCallBasis: "source_review_only"`. Extreme accepted timestamps/counts and complete retained metadata are included in the specified fixtures.

| Local isolated official-client object | UTF-8 bytes |
| --- | ---: |
| Full JSON MCP response | 18,052 |
| Summary MCP response | 9,005 |
| Identical scored structured content | 8,605 |
| Complete unscored structured object, identical in both modes | 4,104 |

`HUGR_ISSUE_WARNING_FUNCTION_STDIO` records the scored objects and zero provider calls; `HUGR_ISSUE_WARNING_FUNCTION_UNSCORED` records complete equality with `findingsParity: true` and `textModes: 2`. The candidate provider and runtime CI markers exactly match these local measurements; root and the independent CI reviewer confirmed all nine batch receipts.

The unchanged **20,000-byte cap applies to the canonical scored envelope or complete unscored outer record**, not duplicated text-plus-structured MCP transport. Excess input rows are rejected before analysis; no accepted row or observation is trimmed. Specified-fixture bytes are not exhaustive mathematical maxima or a token, latency or model-utility benchmark.

No event loss, issue severity, forensic completeness, incident cause, request impact or resolution rate is established. No provider call, credential loading, file read, persistence, incident escalation or remediation occurs. Provider-call absence is **source-review-only**, not network tracing. Live permissions, retry/rate-limit behavior, pagination and upstream cancellation remain outside qualification. The shared runtime retains its existing admission and cooperative cancellation behavior. MIT, free, standalone operation is unchanged.
