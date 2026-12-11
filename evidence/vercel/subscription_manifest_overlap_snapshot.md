# vercel_subscription_manifest_overlap_snapshot — offline qualification record

## Identity and scope

- Catalog ID: `vercel/webhook_registration_check`; MCP name: `vercel_subscription_manifest_overlap_snapshot`.
- Qualification scope: **offline_snapshot**; the original live handler and legacy MCP name remain unqualified and unregistered.
- Exact analytical implementation and isolated stdio candidate reviewed: [`a625756c48e28a2f5fb50857888db8fa9130c3b3`](https://github.com/gustavomhss/hugr_mcp/commit/a625756c48e28a2f5fb50857888db8fa9130c3b3).
- Operator question: Given supplied expected, observed and intersection cardinalities, how many manifest members were common, missing or unexpected?
- Inputs and findings: [snapshot.ts](../../packages/vercel/src/tools/tl_webhook_registration_check/snapshot.ts); reproducible analytical fixtures: [snapshot.test.ts](../../packages/vercel/src/tools/tl_webhook_registration_check/snapshot.test.ts).

No member enumeration, actual subscription types, endpoint URLs, resource identities, routing/configuration verification, delivery diagnosis or live Vercel access.

Only supplied normalized observations are accepted. Strict schemas reject unsupported fields. Aliases, provenance, comparability and any disjointness basis are caller assertions, not externally verified properties. No provider credentials, calls, persistence or mutation are used by this implementation. The synchronous bounded calculation uses the runtime's existing admission, response-size and cooperative cancellation behavior; it adds no independent cancellation guarantee.

## Semantics and evidence

The caller supplies 1–24 distinct aliases for disjoint ordinary manifest groups. Complete rows require all three nonnegative integer counts; unavailable rows require null counts, and incomplete rows remain outside comparable totals. Intersection cannot exceed either known set count. Union is expected + observed − common; missing and unexpected remain separate, and mismatch is their sum. Score is total mismatch divided by total union, weighted by members rather than averaged across rows. Confidence is comparable rows divided by selected rows. Partial selection or incomplete rows produces a partial verdict. Empty unions are unscorable; findings distinguish known-empty rows from unavailable rows locally. Equal cardinalities alone do not establish equal membership.

Valid but wholly unscorable input retains detailed findings in the analytical core; the current MCP adapter returns `insufficient_evidence` without those findings. Malformed input instead returns `invalid_arguments` without echoing unsupported details. This known transport limitation is tracked in [issue #16](https://github.com/gustavomhss/hugr_mcp/issues/16). Missing values are never replaced with a fabricated zero score.

## Observed candidate validation

[Foundation CI 48694504525](https://github.com/gustavomhss/hugr_mcp/actions/runs/48694504525) passed **18/18 jobs** on the candidate above. [Provider job 149678144095](https://github.com/gustavomhss/hugr_mcp/actions/runs/48694504525/job/149678144095) passed 322 tests, including eight new analytical tests. [Runtime job 149678144010](https://github.com/gustavomhss/hugr_mcp/actions/runs/48694504525/job/149678144010) passed 99 tests, including three new real-stdio tests across this batch. Candidate-stage standalone installation invoked the preceding 49 registered tools.

| Gate | Result | Evidence |
| --- | --- | --- |
| Frozen installation, relevant typechecks and retained original regressions | PASS | Exact candidate Foundation run |
| Deterministic arithmetic, partial/unknown/empty observations, invalid inputs and input bounds | PASS | Eight analytical fixtures and independent source review |
| Canonical findings and bounded output | PASS | Tested 24-row fixture: 9511 UTF-8 bytes; 20,000-byte publication boundary enforced |
| Official SDK discovery/invocation and JSON/Summary evidence equality | PASS | Three batch tests through the actual stdio subprocess |
| Provider permissions and live integration | N/A | Offline scope; no provider path is invoked |
| Data handling and semantic limitations | PASS | Independent read-only source review at the exact candidate head |

The independent review found no blocking defect. It checked the calculation invariants, null/empty handling, numeric limits, permutation determinism, strict schemas and pure imports. Original live implementations and their tests are retained.

## Serialization measurement

| Synthetic stdio fixture | Serialized bytes |
| --- | ---: |
| Full JSON text policy | 7032 |
| Summary text policy | 3721 |
| Identical structured content in either policy | 3337 |

These are fixture measurements, not token counts, latency, live-provider performance or an exhaustive maximum-size proof. Summary changes only the duplicate text fallback; clients must consume `structuredContent` to retain the complete evidence. The benchmark's literal `providerCalls: 0` field is consistent with the source review; it is not an instrumented network trace.

## Decision and registration gate

Accept the bounded offline implementation after the successful candidate CI and independent review. Register only its explicit snapshot name, preserving rejection of the original live name. Catalog, registry, production CLI tests and standalone fixtures must agree on all 52 qualified tools.

The exact registration commit and final Linux CI outcome are recorded in [PR #26](https://github.com/gustavomhss/hugr_mcp/pull/26) before merge. That separate gate must pass all Foundation lanes and invoke all 52 tools in both text modes from an unrelated working directory after a production-dependencies-only installation. No live integration or distribution release is certified by this record.
