# aws_cloudwatch_log_event_selection_snapshot — offline qualification record

## Identity and scope

- Catalog ID: `aws-cloudwatch/filter_log_events`; MCP name: `aws_cloudwatch_log_event_selection_snapshot`.
- Qualification scope: **offline_snapshot**; the imported live handler and legacy name remain unqualified and unregistered.
- Exact analytical and isolated stdio candidate: [`40cefb6c7b77d5d4caa30c690b78526df78df913`](https://github.com/gustavomhss/hugr_mcp/commit/40cefb6c7b77d5d4caa30c690b78526df78df913).
- Operator question: Which supplied normalized events match the requested time, category and severity selectors, which are conclusively excluded, and which remain indeterminate?
- Source: [snapshot.ts](../../packages/aws-cloudwatch/src/tools/tl_filter_log_events/snapshot.ts). Analytical fixtures: [snapshot.test.ts](../../packages/aws-cloudwatch/src/tools/tl_filter_log_events/snapshot.test.ts).

No raw-message parsing, AWS filter syntax, regex, live log retrieval, source-completeness proof, error-rate estimate, incident onset, cause or service-health determination.

Only strict, bounded supplied observations are accepted. Alias identity, source provenance, normalization and selection completeness remain caller assertions. The implementation uses no credentials, provider clients, persistence or mutation. Its synchronous bounded calculation uses the existing runtime admission, output-size and cooperative cancellation behavior; it adds no independent cancellation guarantee.

## Analytical and transport semantics

Each event retains its supplied timestamp, category, severity and stream observation. Selection uses the explicit half-open time window, exact case-sensitive category equality and the documented normalized severity order. Disabled category/severity selectors are marked not_requested. A known mismatch resolves exclusion even when another criterion is unknown. Unknown stream identity does not prevent event selection.

Score is matched events divided by resolved selector decisions among events known to be inside the window. Unknown-time and outside-window events never enter that denominator. Confidence is the separate global selection-resolution fraction: matched plus excluded divided by all supplied events. Every original row and criterion result is retained, including excluded and indeterminate rows; matched known-stream counts and unknown-stream counts remain distinct. Sorting is by known time then alias, with unknown times last.

A zero eligible in-window denominator produces unscored findings. Empty, all-outside, unknown-time and unresolved-selector observations retain distinct counts and resolution fractions. A positive denominator with no matches produces a legitimate scored zero. The unscored stdio fixture retains one indeterminate in-window event, one outside event and one unknown-time event excluded by category; its resolution fraction is 2/3 while query yield remains null.

Valid observations with no defensible denominator preserve their complete typed findings in `hugr/unscored/1`, retaining `isError: true` and the original `insufficient_evidence` first text block. The second JSON block equals structured content. No successful decision, score or confidence is fabricated. Malformed inputs produce sanitized `invalid_arguments` without unsupported details. Unscored JSON and Summary responses are identical.

## Candidate validation

[Foundation CI 48819567216](https://github.com/gustavomhss/hugr_mcp/actions/runs/48819567216) passed the complete candidate gate: **18/18 jobs**.

The [provider job 150104535166](https://github.com/gustavomhss/hugr_mcp/actions/runs/48819567216/job/150104535166) passed **74 tests**, including **15 new analytical cases**. The [runtime job 150104535117](https://github.com/gustavomhss/hugr_mcp/actions/runs/48819567216/job/150104535117) passed **122 tests**, including four new real-stdio tests for this batch. Candidate-stage standalone installation exercised the preceding 55 registered tools, their 55 unscored fixtures and three retained distinction cases in both text modes.

| Gate | Result | Evidence |
| --- | --- | --- |
| Relevant frozen installation, typechecks and retained regressions | PASS | Provider and runtime jobs linked above |
| Arithmetic, missing/empty/partial evidence, strict bounds and determinism | PASS | 15 analytical cases and independent source review |
| Bounded canonical output without dropped evidence | PASS | Maximum-selection publication assertions and measurements below |
| Official SDK discovery/invocation and scored JSON/Summary parity | PASS | Actual stdio subprocess with a fixed publication clock |
| Complete unscored findings and error-block parity | PASS | Exact findings and both fallback blocks asserted in both modes |
| Candidate/legacy quarantine and sanitized invalid inputs | PASS | Candidates remain unregistered at the candidate head |
| Provider permissions and live integration | N/A | Offline scope; imported provider paths are not invoked |
| Independent analytical and runtime integration reviews | PASS | Separate read-only reviewers found no blocking defects |

Reviewed three-valued conjunction, half-open boundaries, severity/category rules, null and unrequested criteria, independent denominators, explicit unscored distinctions, stable time/tie ordering, stream accounting and complete handoff arithmetic. Runtime review checked exact imports/IDs, explicit offline and unscored opt-ins, fixed clock, discovery before structured-result validation, full expected handoff findings and candidate quarantine. Original live source and tests are unchanged.

## Serialization measurements

The 24-row maximum-alias matched fixture measured 15,510 envelope bytes; a separate 24-row mixed matched/excluded/indeterminate fixture measured 12,545 bytes. The suite also asserts the complete maximum-selection unscored payload stays under 20,000 bytes; that fixture's exact unscored size is not logged.

| Synthetic stdio fixture | Serialized UTF-8 bytes |
| --- | ---: |
| Scored response with full JSON text policy | 11932 |
| Scored response with Summary text policy | 6018 |
| Identical scored structured content in either policy | 5649 |
| Unscored structured content, identical in either policy | 1353 |

These are exercised fixture measurements, not exhaustive maximum-size proofs, token counts, latency, live-provider performance or decision-quality measurements. Summary compacts the duplicate scored text while preserving full structured evidence; it does not compact unscored errors. The literal `providerCalls: 0` marker is supported by pure-source inspection, not instrumented network tracing. No superiority claim is made from byte size.

## Decision and production registration

Accept the bounded offline implementation only after the complete candidate CI and independent reviews pass. Register only the explicit snapshot name and retain rejection of the original live name. Catalog, registry, production invocation and both standalone matrices must agree on all **58** qualified tools.

The exact promotion commit and final Linux CI are recorded in [PR #29](https://github.com/gustavomhss/hugr_mcp/pull/29) before merge. That separate gate must pass every Foundation lane and invoke 58 scored plus 58 unscored fixtures and the three existing distinction cases in both modes, from an unrelated working directory after a production-dependencies-only frozen installation. No live integration or public distribution release is certified by this record.
