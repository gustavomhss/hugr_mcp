# pd_dependency_reachability_snapshot — offline qualification record

## Identity and scope

- Catalog ID: `pagerduty/service_topology_snapshot`; MCP name: `pd_dependency_reachability_snapshot`.
- Qualification scope: **offline_snapshot**. The original live handler and legacy name remain unqualified and unregistered.
- Exact analytical implementation and isolated stdio candidate: [`2899bd75082a271ef298fe1834bb1c049fab752a`](https://github.com/gustavomhss/hugr_mcp/commit/2899bd75082a271ef298fe1834bb1c049fab752a).
- Operator question: Which selected non-focus services have an observed dependency path to any selected focus service, and which cycles are present in the supplied graph?
- Source: [snapshot.ts](../../packages/pagerduty/src/tools/tl_service_topology_snapshot/snapshot.ts). Analytical fixtures: [snapshot.test.ts](../../packages/pagerduty/src/tools/tl_service_topology_snapshot/snapshot.test.ts).

No service discovery, actual incident impact, real service health, organizational orphan classification, independence proof, complete-graph assurance, live provider access or action.

Only bounded normalized observations are accepted. Strict schemas reject unsupported fields. Aliases, provenance, selection completeness and the stated basis are caller assertions, not independently verified properties. The implementation imports no provider client and uses no credentials, persistence or mutation. Its synchronous bounded calculation uses the existing runtime admission, output-size and cooperative cancellation behavior; it adds no independent cancellation guarantee.

## Analytical and transport semantics

Edges record dependent to supporting dependency. A reverse traversal from the union of all foci yields the direct and transitive dependent sets. The transitive set includes direct dependents, deduplicates multiple paths and excludes every focus. All selected non-focus services form the denominator. Tarjan strongly connected components retain cycles throughout the supplied graph, including disconnected cycles and singleton self-loops. All input rows, adjacency lists, foci and derived sets are normalized deterministically.

Score is the rounded share of selected non-focus services with an observed path to any focus. It is descriptive reachability, not a good/bad or impact score. Confidence is the exact complete dependency-list row fraction. Partial-only observations can score with confidence zero and explicit partial coverage. Missing paths do not prove independence. All-unavailable observations or no non-focus denominator return unscored findings, preserving the graph, coverage and any observed cycles.

Valid unscorable input is published with complete typed findings through the explicit `hugr/unscored/1` contract. It retains `isError: true` and the exact first `insufficient_evidence` text block, followed by a full JSON fallback identical to `structuredContent`. No decision, score or confidence is fabricated. Malformed input returns sanitized `invalid_arguments` without unsupported details. JSON and Summary modes preserve identical unscored responses.

## Observed candidate validation

[Foundation CI 48813899768](https://github.com/gustavomhss/hugr_mcp/actions/runs/48813899768) passed the complete candidate gate: **18/18 jobs**. The [provider job 150084477533](https://github.com/gustavomhss/hugr_mcp/actions/runs/48813899768/job/150084477533) passed **164 tests**, including **14 new analytical cases**. The [runtime job 150084477819](https://github.com/gustavomhss/hugr_mcp/actions/runs/48813899768/job/150084477819) passed **118 tests**, including four new real-stdio tests across this batch. The candidate-stage standalone gate invoked the preceding 52 registered tools and their 52 unscored fixtures in both modes.

| Gate | Result | Evidence |
| --- | --- | --- |
| Relevant frozen installation, typechecks and retained provider regressions | PASS | Provider and runtime jobs linked above |
| Strict input, arithmetic, partial/unavailable evidence and deterministic results | PASS | 14 analytical cases and independent source review |
| Bounded canonical output | PASS | Tested selection fixture: 13024 UTF-8 bytes; 20,000-byte publication boundary |
| Official SDK discovery/invocation and scored text-policy parity | PASS | Actual stdio subprocess with fixed assessment clock |
| Complete unscored evidence and text-policy parity | PASS | Exact findings and both fallback blocks asserted in both modes |
| Candidate quarantine and invalid argument sanitization | PASS | Candidates/legacy names absent from production at this candidate head |
| Provider permissions and live integration | N/A | Offline scope; original provider paths are not invoked |
| Independent analytical and runtime integration reviews | PASS | Separate read-only reviewers; no blocking findings |

Reviewed edge direction, multi-focus union and deduplication, focus exclusion, bounded reverse traversal, Tarjan SCC handling, self-loops, disconnected components, unavailable/partial rows and both unscored cases. Runtime review checked the explicit schemas and unscored opt-in, fixed clock, SDK discovery before structured-result calls, exact handoff findings and sanitized error paths. The original live source and tests are untouched.

## Serialization measurements

The analytical publication fixture uses 24 aliases of length 48, four foci and exactly 64 directed edges, including a cycle containing all selected services. Its complete envelope measured **13024 bytes**.

| Synthetic stdio fixture | Serialized UTF-8 bytes |
| --- | ---: |
| Scored result with full JSON text policy | 8216 |
| Scored result with Summary text policy | 4287 |
| Identical scored structured content in either policy | 3909 |
| Unscored structured content, identical in either policy | 789 |

For the unscored fixture, a complete focus-only self-loop retains its graph and cycle while reporting a null percentage because there is no eligible non-focus denominator.

These are fixture byte measurements, not token counts, latency, live-provider performance or an exhaustive maximum-size proof. Summary changes the scored duplicate text fallback; complete findings remain in `structuredContent`. Unscored errors are not compacted. The benchmark's literal `providerCalls: 0` agrees with source inspection; it is not an instrumented network trace.

## Decision and registration gate

Accept the bounded offline implementation only after the complete candidate CI and independent review pass. Register its explicit snapshot name and preserve rejection of the legacy live name. Catalog, registry, production invocation tests and both standalone fixture matrices must agree on all **55** qualified tools.

The exact promotion commit and final Linux CI are recorded in [PR #28](https://github.com/gustavomhss/hugr_mcp/pull/28) before merge. That separate gate must pass every Foundation lane and invoke 55 scored plus 55 unscored fixtures and the three existing unscored distinction cases, in both text modes, from an unrelated working directory after a production-dependencies-only installation. No live integration or public distribution release is certified by this record.
