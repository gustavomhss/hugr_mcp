# vercel_env_presence_transition_snapshot — offline qualification record

## Identity and scope

- Catalog ID: `vercel/broken_env_recovery_check`; MCP name: `vercel_env_presence_transition_snapshot`.
- Qualification scope: **offline_snapshot**; the imported live handler and legacy name remain unqualified and unregistered.
- Exact analytical and isolated stdio candidate: [`40cefb6c7b77d5d4caa30c690b78526df78df913`](https://github.com/gustavomhss/hugr_mcp/commit/40cefb6c7b77d5d4caa30c690b78526df78df913).
- Operator question: Which supplied environment presence expectations remain matched, newly match, newly mismatch or remain mismatched across baseline and current observations, and what independent evidence survives incomplete comparisons?
- Source: [snapshot.ts](../../packages/vercel/src/tools/tl_broken_env_recovery_check/snapshot.ts). Analytical fixtures: [snapshot.test.ts](../../packages/vercel/src/tools/tl_broken_env_recovery_check/snapshot.test.ts).

No variable values, secret resolution, deployment application or readiness assessment, successful-recovery claim, root-cause conclusion, live provider access, redeployment or configuration mutation.

Only strict, bounded supplied observations are accepted. Alias identity, source provenance, normalization and selection completeness remain caller assertions. The implementation uses no credentials, provider clients, persistence or mutation. Its synchronous bounded calculation uses the existing runtime admission, output-size and cooperative cancellation behavior; it adds no independent cancellation guarantee.

## Analytical and transport semantics

Each selected alias retains one expectation and two ordered presence observations for one declared target and scope. Expected absence is separate from observed confirmed absence; unknown never implies absent. Baseline and current expectation checks are independent. Known presence changes remain observable even when the expectation is unknown.

Both baseline and current mismatch percentages use exactly the same cohort of fully comparable expectation/baseline/current triples. The current cohort mismatch percentage is the decision score. Independent side-specific counts and current mismatched aliases also retain one-sided evidence outside that cohort, so their counts can differ from the score numerator. Confidence is comparable triples divided by selected rows. Partial selection or an incomplete triple produces a degraded result.

With no comparable triple, both mismatch percentages are null and full unscored findings remain available. The unscored fixture retains an affirmative baseline mismatch, an affirmative current mismatch, a known presence transition under unknown expectation, and a wholly unknown row. Scope, target, both timestamps and all supplied states survive.

Valid observations with no defensible denominator preserve their complete typed findings in `hugr/unscored/1`, retaining `isError: true` and the original `insufficient_evidence` first text block. The second JSON block equals structured content. No successful decision, score or confidence is fabricated. Malformed inputs produce sanitized `invalid_arguments` without unsupported details. Unscored JSON and Summary responses are identical.

## Candidate validation

[Foundation CI 48819567216](https://github.com/gustavomhss/hugr_mcp/actions/runs/48819567216) passed the complete candidate gate: **18/18 jobs**.

The [provider job 150104535082](https://github.com/gustavomhss/hugr_mcp/actions/runs/48819567216/job/150104535082) passed **379 tests**, including **39 new analytical cases**. The [runtime job 150104535117](https://github.com/gustavomhss/hugr_mcp/actions/runs/48819567216/job/150104535117) passed **122 tests**, including four new real-stdio tests for this batch. Candidate-stage standalone installation exercised the preceding 55 registered tools, their 55 unscored fixtures and three retained distinction cases in both text modes.

| Gate | Result | Evidence |
| --- | --- | --- |
| Relevant frozen installation, typechecks and retained regressions | PASS | Provider and runtime jobs linked above |
| Arithmetic, missing/empty/partial evidence, strict bounds and determinism | PASS | 39 analytical cases and independent source review |
| Bounded canonical output without dropped evidence | PASS | Maximum-selection publication assertions and measurements below |
| Official SDK discovery/invocation and scored JSON/Summary parity | PASS | Actual stdio subprocess with a fixed publication clock |
| Complete unscored findings and error-block parity | PASS | Exact findings and both fallback blocks asserted in both modes |
| Candidate/legacy quarantine and sanitized invalid inputs | PASS | Candidates remain unregistered at the candidate head |
| Provider permissions and live integration | N/A | Offline scope; imported provider paths are not invoked |
| Independent analytical and runtime integration reviews | PASS | Separate read-only reviewers found no blocking defects |

Independently reviewed all 27 expectation/baseline/current combinations, fixed-cohort percentages versus independent counts, one-sided findings, unknown-expectation presence changes, chronology, current-field naming, payload bounds and handoff arithmetic. Runtime review checked exact imports/IDs, explicit offline and unscored opt-ins, fixed clock, discovery before structured-result validation, full expected handoff findings and candidate quarantine. Original live source and tests are unchanged.

## Serialization measurements

Both maximum fixtures use 24 aliases of 48 characters and bounded timestamp extremes. The scored fixture includes all current mismatch aliases and degraded-selection metadata, measuring 11,731 envelope bytes. The complete unscored maximum fixture measured 7,055 bytes.

| Synthetic stdio fixture | Serialized UTF-8 bytes |
| --- | ---: |
| Scored response with full JSON text policy | 10880 |
| Scored response with Summary text policy | 5561 |
| Identical scored structured content in either policy | 5160 |
| Unscored structured content, identical in either policy | 1417 |

These are exercised fixture measurements, not exhaustive maximum-size proofs, token counts, latency, live-provider performance or decision-quality measurements. Summary compacts the duplicate scored text while preserving full structured evidence; it does not compact unscored errors. The literal `providerCalls: 0` marker is supported by pure-source inspection, not instrumented network tracing. No superiority claim is made from byte size.

## Decision and production registration

Accept the bounded offline implementation only after the complete candidate CI and independent reviews pass. Register only the explicit snapshot name and retain rejection of the original live name. Catalog, registry, production invocation and both standalone matrices must agree on all **58** qualified tools.

The exact promotion commit and final Linux CI are recorded in [PR #29](https://github.com/gustavomhss/hugr_mcp/pull/29) before merge. That separate gate must pass every Foundation lane and invoke 58 scored plus 58 unscored fixtures and the three existing distinction cases in both modes, from an unrelated working directory after a production-dependencies-only frozen installation. No live integration or public distribution release is certified by this record.
