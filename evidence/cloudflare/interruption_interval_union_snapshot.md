# cf_interruption_interval_union_snapshot — offline qualification record

## Identity and scope

- Catalog ID: `cloudflare/incident_triage`; MCP name: `cf_interruption_interval_union_snapshot`.
- Qualification scope: **offline_snapshot**; the original live handler and legacy MCP name remain unqualified and unregistered.
- Exact analytical implementation and isolated stdio candidate reviewed: [`a625756c48e28a2f5fb50857888db8fa9130c3b3`](https://github.com/gustavomhss/hugr_mcp/commit/a625756c48e28a2f5fb50857888db8fa9130c3b3).
- Operator question: How much supplied observation time was covered, and how much of that covered time belonged to at least one supplied interruption interval?
- Inputs and findings: [snapshot.ts](../../packages/cloudflare/src/tools/tl_incident_triage/snapshot.ts); reproducible analytical fixtures: [snapshot.test.ts](../../packages/cloudflare/src/tools/tl_incident_triage/snapshot.test.ts).

Uncovered time is not classified. Covered time without a supplied interruption is not proof of service health. No actual incident timestamps, endpoint/zone/resource identities, traffic, network topology, causation or live Cloudflare access.

Only supplied normalized observations are accepted. Strict schemas reject unsupported fields. Aliases, provenance, comparability and any disjointness basis are caller assertions, not externally verified properties. No provider credentials, calls, persistence or mutation are used by this implementation. The synchronous bounded calculation uses the runtime's existing admission, response-size and cooperative cancellation behavior; it adds no independent cancellation guarantee.

## Semantics and evidence

The caller supplies up to 24 coverage intervals and up to 24 interruption intervals in one bounded relative window. Intervals must have positive length and remain inside the window. Overlap and adjacency are merged before measuring lengths; duplicate observations remain in findings but do not inflate union durations. Each interruption must fit entirely within merged coverage. Score is interruption-union duration divided by coverage-union duration; confidence is covered duration divided by window duration. Partial selection or uncovered time produces a partial verdict. Empty interruptions with coverage score zero; no coverage is unscorable.

Valid but wholly unscorable input retains detailed findings in the analytical core; the current MCP adapter returns `insufficient_evidence` without those findings. Malformed input instead returns `invalid_arguments` without echoing unsupported details. This known transport limitation is tracked in [issue #16](https://github.com/gustavomhss/hugr_mcp/issues/16). Missing values are never replaced with a fabricated zero score.

## Observed candidate validation

[Foundation CI 48694504525](https://github.com/gustavomhss/hugr_mcp/actions/runs/48694504525) passed **18/18 jobs** on the candidate above. [Provider job 149678144188](https://github.com/gustavomhss/hugr_mcp/actions/runs/48694504525/job/149678144188) passed 110 tests, including eight new analytical tests. [Runtime job 149678144010](https://github.com/gustavomhss/hugr_mcp/actions/runs/48694504525/job/149678144010) passed 99 tests, including three new real-stdio tests across this batch. Candidate-stage standalone installation invoked the preceding 49 registered tools.

| Gate | Result | Evidence |
| --- | --- | --- |
| Frozen installation, relevant typechecks and retained original regressions | PASS | Exact candidate Foundation run |
| Deterministic arithmetic, partial/unknown/empty observations, invalid inputs and input bounds | PASS | Eight analytical fixtures and independent source review |
| Canonical findings and bounded output | PASS | Tested 24-row fixture: 7934 UTF-8 bytes; 20,000-byte publication boundary enforced |
| Official SDK discovery/invocation and JSON/Summary evidence equality | PASS | Three batch tests through the actual stdio subprocess |
| Provider permissions and live integration | N/A | Offline scope; no provider path is invoked |
| Data handling and semantic limitations | PASS | Independent read-only source review at the exact candidate head |

The independent review found no blocking defect. It checked the calculation invariants, null/empty handling, numeric limits, permutation determinism, strict schemas and pure imports. Original live implementations and their tests are retained.

## Serialization measurement

| Synthetic stdio fixture | Serialized bytes |
| --- | ---: |
| Full JSON text policy | 7646 |
| Summary text policy | 4055 |
| Identical structured content in either policy | 3657 |

These are fixture measurements, not token counts, latency, live-provider performance or an exhaustive maximum-size proof. Summary changes only the duplicate text fallback; clients must consume `structuredContent` to retain the complete evidence. The benchmark's literal `providerCalls: 0` field is consistent with the source review; it is not an instrumented network trace.

## Decision and registration gate

Accept the bounded offline implementation after the successful candidate CI and independent review. Register only its explicit snapshot name, preserving rejection of the original live name. Catalog, registry, production CLI tests and standalone fixtures must agree on all 52 qualified tools.

The exact registration commit and final Linux CI outcome are recorded in [PR #26](https://github.com/gustavomhss/hugr_mcp/pull/26) before merge. That separate gate must pass all Foundation lanes and invoke all 52 tools in both text modes from an unrelated working directory after a production-dependencies-only installation. No live integration or distribution release is certified by this record.
