# pd_change_window_association_snapshot — offline qualification record

## Identity and scope

- Catalog ID: `pagerduty/deployment_rca`; MCP name: `pd_change_window_association_snapshot`.
- Qualification scope: **offline_snapshot**; the imported live handler and legacy name remain unqualified and unregistered.
- Exact analytical and isolated stdio candidate: [`40cefb6c7b77d5d4caa30c690b78526df78df913`](https://github.com/gustavomhss/hugr_mcp/commit/40cefb6c7b77d5d4caa30c690b78526df78df913).
- Operator question: Which supplied changes fall within the selected review window around an event reference, how do their times compare, and which comparisons lack time evidence?
- Source: [snapshot.ts](../../packages/pagerduty/src/tools/tl_deployment_rca/snapshot.ts). Analytical fixtures: [snapshot.test.ts](../../packages/pagerduty/src/tools/tl_deployment_rca/snapshot.test.ts).

No clock alignment, causal ranking, root-cause proof, onset inference, operational relevance or impact conclusion, service-health determination, financial estimate, live provider access or action.

Only strict, bounded supplied observations are accepted. Alias identity, source provenance, normalization and selection completeness remain caller assertions. The implementation uses no credentials, provider clients, persistence or mutation. Its synchronous bounded calculation uses the existing runtime admission, output-size and cooperative cancellation behavior; it adds no independent cancellation guarantee.

## Analytical and transport semantics

The operator supplies common-origin integer offsets within a coordinate window of at most 31 days. The inclusive review endpoints must fit that window when the event time is known. Change offset minus event offset preserves exact signed deltas. Five known temporal positions distinguish outside-before, inside-before, exact-event, inside-after and outside-after. Three unavailable-time states distinguish unknown event, change or both.

Score is the share of comparable selected changes inside the inclusive review window. Confidence is comparable changes divided by all selected changes. Partial selection remains degraded even with complete comparison coverage. All nearest-before and nearest-after ties inside the window are retained, while exact-event ties remain separate. All known change times sort chronologically even when the event reference is unavailable; unknown change times follow them.

An unknown event, no known comparable change times or an empty selection returns full unscored findings. Radii, chronology, supplied coordinates and any known review endpoints survive. A comparable selection entirely outside the window produces a legitimate scored zero. The unscored stdio fixture preserves two known change offsets, their order and a separate unknown-both-times row.

Valid observations with no defensible denominator preserve their complete typed findings in `hugr/unscored/1`, retaining `isError: true` and the original `insufficient_evidence` first text block. The second JSON block equals structured content. No successful decision, score or confidence is fabricated. Malformed inputs produce sanitized `invalid_arguments` without unsupported details. Unscored JSON and Summary responses are identical.

## Candidate validation

[Foundation CI 48819567216](https://github.com/gustavomhss/hugr_mcp/actions/runs/48819567216) passed the complete candidate gate: **18/18 jobs**.

The [provider job 150104535134](https://github.com/gustavomhss/hugr_mcp/actions/runs/48819567216/job/150104535134) passed **185 tests**, including **21 new analytical cases**. The [runtime job 150104535117](https://github.com/gustavomhss/hugr_mcp/actions/runs/48819567216/job/150104535117) passed **122 tests**, including four new real-stdio tests for this batch. Candidate-stage standalone installation exercised the preceding 55 registered tools, their 55 unscored fixtures and three retained distinction cases in both text modes.

| Gate | Result | Evidence |
| --- | --- | --- |
| Relevant frozen installation, typechecks and retained regressions | PASS | Provider and runtime jobs linked above |
| Arithmetic, missing/empty/partial evidence, strict bounds and determinism | PASS | 21 analytical cases and independent source review |
| Bounded canonical output without dropped evidence | PASS | Maximum-selection publication assertions and measurements below |
| Official SDK discovery/invocation and scored JSON/Summary parity | PASS | Actual stdio subprocess with a fixed publication clock |
| Complete unscored findings and error-block parity | PASS | Exact findings and both fallback blocks asserted in both modes |
| Candidate/legacy quarantine and sanitized invalid inputs | PASS | Candidates remain unregistered at the candidate head |
| Provider permissions and live integration | N/A | Offline scope; imported provider paths are not invoked |
| Independent analytical and runtime integration reviews | PASS | Separate read-only reviewers found no blocking defects |

Reviewed review-window containment, inclusive boundaries and zero radii, exact equality, signed deltas, every nearest tie, distinct unknown states, empty versus scored-zero behavior, chronology and handoff arithmetic. Runtime review checked exact imports/IDs, explicit offline and unscored opt-ins, fixed clock, discovery before structured-result validation, full expected handoff findings and candidate quarantine. Original live source and tests are unchanged.

## Serialization measurements

The 24-row fixture uses 48-character aliases and eight ties before, at and after the event, preserving every nearest tie. Its scored envelope measured 8,482 bytes. The corresponding unknown-event payload preserved all 24 known coordinates and measured 4,152 bytes.

| Synthetic stdio fixture | Serialized UTF-8 bytes |
| --- | ---: |
| Scored response with full JSON text policy | 10454 |
| Scored response with Summary text policy | 5383 |
| Identical scored structured content in either policy | 5001 |
| Unscored structured content, identical in either policy | 1067 |

These are exercised fixture measurements, not exhaustive maximum-size proofs, token counts, latency, live-provider performance or decision-quality measurements. Summary compacts the duplicate scored text while preserving full structured evidence; it does not compact unscored errors. The literal `providerCalls: 0` marker is supported by pure-source inspection, not instrumented network tracing. No superiority claim is made from byte size.

## Decision and production registration

Accept the bounded offline implementation only after the complete candidate CI and independent reviews pass. Register only the explicit snapshot name and retain rejection of the original live name. Catalog, registry, production invocation and both standalone matrices must agree on all **58** qualified tools.

The exact promotion commit and final Linux CI are recorded in [PR #29](https://github.com/gustavomhss/hugr_mcp/pull/29) before merge. That separate gate must pass every Foundation lane and invoke 58 scored plus 58 unscored fixtures and the three existing distinction cases in both modes, from an unrelated working directory after a production-dependencies-only frozen installation. No live integration or public distribution release is certified by this record.
