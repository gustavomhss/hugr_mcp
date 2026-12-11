# aws_ec2_address_binding_snapshot — offline qualification record

## Identity and scope

- Catalog ID: `aws-ec2/elastic_ip_inventory`; MCP name: `aws_ec2_address_binding_snapshot`.
- Qualification scope: **offline_snapshot**. The original live handler and legacy name remain unqualified and unregistered.
- Exact analytical implementation and isolated stdio candidate: [`2899bd75082a271ef298fe1834bb1c049fab752a`](https://github.com/gustavomhss/hugr_mcp/commit/2899bd75082a271ef298fe1834bb1c049fab752a).
- Operator question: Which selected, supplied address binding observations differ from their explicit target expectations?
- Source: [snapshot.ts](../../packages/aws-ec2/src/tools/tl_elastic_ip_inventory/snapshot.ts). Analytical fixtures: [snapshot.test.ts](../../packages/aws-ec2/src/tools/tl_elastic_ip_inventory/snapshot.test.ts).

No live inventory, unused-resource discovery, provider IDs, network connectivity or health assessment, cost or savings estimate, release recommendation, or action.

Only bounded normalized observations are accepted. Strict schemas reject unsupported fields. Aliases, provenance, selection completeness and the stated basis are caller assertions, not independently verified properties. The implementation imports no provider client and uses no credentials, persistence or mutation. Its synchronous bounded calculation uses the existing runtime admission, output-size and cooperative cancellation behavior; it adds no independent cancellation guarantee.

## Analytical and transport semantics

Each row supplies an address alias, an explicit expected target or null, an associated/unassociated/unknown observation, and an explicit observed target or null. An expected null means expected unassociated, not a missing expectation. Associated observations require a target; unassociated and unknown observations require null. Address aliases are unique; target aliases may repeat across addresses.

The six classes are matched association, matched unassociated, missing association, unexpected association, different target and unknown. Score is the rounded mismatch percentage among known observations; confidence is known observations divided by all selected rows. Partial selection or an unknown observation produces a partial verdict. All-unknown input has no score. Findings retain all expectations, observations, classifications, scope, capture time, basis, selection state, counts and the nullable percentage in deterministic alias order.

Valid unscorable input is published with complete typed findings through the explicit `hugr/unscored/1` contract. It retains `isError: true` and the exact first `insufficient_evidence` text block, followed by a full JSON fallback identical to `structuredContent`. No decision, score or confidence is fabricated. Malformed input returns sanitized `invalid_arguments` without unsupported details. JSON and Summary modes preserve identical unscored responses.

## Observed candidate validation

[Foundation CI 48813899768](https://github.com/gustavomhss/hugr_mcp/actions/runs/48813899768) passed the complete candidate gate: **18/18 jobs**. The [provider job 150084477302](https://github.com/gustavomhss/hugr_mcp/actions/runs/48813899768/job/150084477302) passed **48 tests**, including **22 new analytical cases**. The [runtime job 150084477819](https://github.com/gustavomhss/hugr_mcp/actions/runs/48813899768/job/150084477819) passed **118 tests**, including four new real-stdio tests across this batch. The candidate-stage standalone gate invoked the preceding 52 registered tools and their 52 unscored fixtures in both modes.

| Gate | Result | Evidence |
| --- | --- | --- |
| Relevant frozen installation, typechecks and retained provider regressions | PASS | Provider and runtime jobs linked above |
| Strict input, arithmetic, partial/unavailable evidence and deterministic results | PASS | 22 analytical cases and independent source review |
| Bounded canonical output | PASS | Tested selection fixture: 11430 UTF-8 bytes; 20,000-byte publication boundary |
| Official SDK discovery/invocation and scored text-policy parity | PASS | Actual stdio subprocess with fixed assessment clock |
| Complete unscored evidence and text-policy parity | PASS | Exact findings and both fallback blocks asserted in both modes |
| Candidate quarantine and invalid argument sanitization | PASS | Candidates/legacy names absent from production at this candidate head |
| Provider permissions and live integration | N/A | Offline scope; original provider paths are not invoked |
| Independent analytical and runtime integration reviews | PASS | Separate read-only reviewers; no blocking findings |

Reviewed all six classes, null/state refinements, repeated target aliases, exact known denominator, partial coverage, all-unknown findings, deterministic sorting, non-mutation and bounded publication. Runtime review checked the explicit schemas and unscored opt-in, fixed clock, SDK discovery before structured-result calls, exact handoff findings and sanitized error paths. The original live source and tests are untouched.

## Serialization measurements

The analytical publication fixture uses 24 rows with maximum-length address and target aliases, the maximum timestamp, and every selected address included among affected aliases. Its complete envelope measured **11430 bytes**.

| Synthetic stdio fixture | Serialized UTF-8 bytes |
| --- | ---: |
| Scored result with full JSON text policy | 9524 |
| Scored result with Summary text policy | 4922 |
| Identical scored structured content in either policy | 4540 |
| Unscored structured content, identical in either policy | 733 |

For the unscored fixture, two unknown rows retain different explicit target expectations, zero known observations and a null mismatch percentage.

These are fixture byte measurements, not token counts, latency, live-provider performance or an exhaustive maximum-size proof. Summary changes the scored duplicate text fallback; complete findings remain in `structuredContent`. Unscored errors are not compacted. The benchmark's literal `providerCalls: 0` agrees with source inspection; it is not an instrumented network trace.

## Decision and registration gate

Accept the bounded offline implementation only after the complete candidate CI and independent review pass. Register its explicit snapshot name and preserve rejection of the legacy live name. Catalog, registry, production invocation tests and both standalone fixture matrices must agree on all **55** qualified tools.

The exact promotion commit and final Linux CI are recorded in [PR #28](https://github.com/gustavomhss/hugr_mcp/pull/28) before merge. That separate gate must pass every Foundation lane and invoke 55 scored plus 55 unscored fixtures and the three existing unscored distinction cases, in both text modes, from an unrelated working directory after a production-dependencies-only installation. No live integration or public distribution release is certified by this record.
