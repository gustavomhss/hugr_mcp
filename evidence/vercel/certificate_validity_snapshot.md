# vercel_certificate_validity_snapshot — offline qualification record

## Identity and scope

- Catalog ID: `vercel/ssl_cert_health`; MCP name: `vercel_certificate_validity_snapshot`.
- Qualification scope: **offline_snapshot**. The original live handler and legacy name remain unqualified and unregistered.
- Exact analytical implementation and isolated stdio candidate: [`2899bd75082a271ef298fe1834bb1c049fab752a`](https://github.com/gustavomhss/hugr_mcp/commit/2899bd75082a271ef298fe1834bb1c049fab752a).
- Operator question: Which supplied certificate validity intervals are not yet valid, expired or within the supplied review horizon at the explicit assessment time?
- Source: [snapshot.ts](../../packages/vercel/src/tools/tl_ssl_cert_health/snapshot.ts). Analytical fixtures: [snapshot.test.ts](../../packages/vercel/src/tools/tl_ssl_cert_health/snapshot.test.ts).

No certificate parsing, signature/path/trust verification, hostname or revocation check, automatic-renewal assurance, live TLS behavior, domain-health assessment, provider access or action.

Only bounded normalized observations are accepted. Strict schemas reject unsupported fields. Aliases, provenance, selection completeness and the stated basis are caller assertions, not independently verified properties. The implementation imports no provider client and uses no credentials, persistence or mutation. Its synchronous bounded calculation uses the existing runtime admission, output-size and cooperative cancellation behavior; it adds no independent cancellation guarantee.

## Analytical and transport semantics

The strict input supplies an assessment time, a review horizon, and selected complete/partial/unavailable rows with explicit nullable endpoints. Only complete rows are comparable; a partial row stays incomplete even when both endpoints are supplied. Known endpoints retain their signed deltas independently. Unavailable rows require both endpoints to be null, and any known reversed interval is rejected.

Both endpoints are inclusive, following [RFC 5280 section 4.1.2.5](https://www.rfc-editor.org/rfc/rfc5280.html#section-4.1.2.5). The second before notBefore is not yet valid; the second after notAfter is expired. Exact notAfter remains inside the interval and within the review horizon, including a zero horizon. Known equal endpoints describe one inclusive instant. Score is the rounded share of comparable rows that are expired, not yet valid or inside the inclusive horizon; confidence is comparable rows divided by selected rows. No comparable rows yields unscored findings with a null percentage.

Valid unscorable input is published with complete typed findings through the explicit `hugr/unscored/1` contract. It retains `isError: true` and the exact first `insufficient_evidence` text block, followed by a full JSON fallback identical to `structuredContent`. No decision, score or confidence is fabricated. Malformed input returns sanitized `invalid_arguments` without unsupported details. JSON and Summary modes preserve identical unscored responses.

## Observed candidate validation

[Foundation CI 48813899768](https://github.com/gustavomhss/hugr_mcp/actions/runs/48813899768) passed the complete candidate gate: **18/18 jobs**. The [provider job 150084477250](https://github.com/gustavomhss/hugr_mcp/actions/runs/48813899768/job/150084477250) passed **340 tests**, including **18 new analytical cases**. The [runtime job 150084477819](https://github.com/gustavomhss/hugr_mcp/actions/runs/48813899768/job/150084477819) passed **118 tests**, including four new real-stdio tests across this batch. The candidate-stage standalone gate invoked the preceding 52 registered tools and their 52 unscored fixtures in both modes.

| Gate | Result | Evidence |
| --- | --- | --- |
| Relevant frozen installation, typechecks and retained provider regressions | PASS | Provider and runtime jobs linked above |
| Strict input, arithmetic, partial/unavailable evidence and deterministic results | PASS | 18 analytical cases and independent source review |
| Bounded canonical output | PASS | Tested selection fixture: 9053 UTF-8 bytes; 20,000-byte publication boundary |
| Official SDK discovery/invocation and scored text-policy parity | PASS | Actual stdio subprocess with fixed assessment clock |
| Complete unscored evidence and text-policy parity | PASS | Exact findings and both fallback blocks asserted in both modes |
| Candidate quarantine and invalid argument sanitization | PASS | Candidates/legacy names absent from production at this candidate head |
| Provider permissions and live integration | N/A | Offline scope; original provider paths are not invoked |
| Independent analytical and runtime integration reviews | PASS | Separate read-only reviewers; no blocking findings |

Reviewed both endpoints and their one-second neighbors, equal-endpoint intervals, inclusive zero/max horizons, independent signed partial deltas, chronology/state/null refinements, bounded timestamp differences and permutation determinism. Runtime review checked the explicit schemas and unscored opt-in, fixed clock, SDK discovery before structured-result calls, exact handoff findings and sanitized error paths. The original live source and tests are untouched.

## Serialization measurements

The analytical publication fixture uses 24 maximum-length aliases, maximum scope length, timestamp bounds and the maximum review horizon. Its complete envelope measured **9053 bytes**.

| Synthetic stdio fixture | Serialized UTF-8 bytes |
| --- | ---: |
| Scored result with full JSON text policy | 8498 |
| Scored result with Summary text policy | 4427 |
| Identical scored structured content in either policy | 4036 |
| Unscored structured content, identical in either policy | 704 |

For the unscored fixture, partial supplied endpoints and signed deltas remain distinct from an unavailable row, while the comparable count is zero and the percentage is null.

These are fixture byte measurements, not token counts, latency, live-provider performance or an exhaustive maximum-size proof. Summary changes the scored duplicate text fallback; complete findings remain in `structuredContent`. Unscored errors are not compacted. The benchmark's literal `providerCalls: 0` agrees with source inspection; it is not an instrumented network trace.

## Decision and registration gate

Accept the bounded offline implementation only after the complete candidate CI and independent review pass. Register its explicit snapshot name and preserve rejection of the legacy live name. Catalog, registry, production invocation tests and both standalone fixture matrices must agree on all **55** qualified tools.

The exact promotion commit and final Linux CI are recorded in [PR #28](https://github.com/gustavomhss/hugr_mcp/pull/28) before merge. That separate gate must pass every Foundation lane and invoke 55 scored plus 55 unscored fixtures and the three existing unscored distinction cases, in both text modes, from an unrelated working directory after a production-dependencies-only installation. No live integration or public distribution release is certified by this record.
