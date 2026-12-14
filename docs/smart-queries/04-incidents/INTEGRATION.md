# Incident & Operations Intelligence — integration guide

**Lifecycle:** opt-in candidate, merged into `main` in [PR #106](https://github.com/gustavomhss/hugr_mcp/pull/106). No OPS release has been published. This lane uses the existing `packages/runtime/bin/local-decisions.mjs` / experimental bundle and MCP observation protocol. It does not modify the published release, the 108 stable diagnostic identities or the original six investigation contracts. No automatic external action, credentials in plans, background agent, or telemetry.

## Discover and run

From the repository root after the usual frozen pnpm installation, with Node.js 22.12+:

~~~sh
node packages/runtime/bin/local-decisions.mjs --ops-catalog
node packages/runtime/bin/local-decisions.mjs --ops-schema
node packages/runtime/bin/local-decisions.mjs --ops-plan /absolute/private/ops-plan.json
~~~

The plan is a strict JSON envelope: {"version":1,"candidate":"OPS-11","config":{...}}. The nested config is the candidate-specific schema printed by --ops-schema. The preview verifies structure, selected scope, identities, policy, and available host evidence declarations. It performs no provider access and does not attest the truth of host-supplied records. A preview that says evidence_incomplete does not authorize manufacturing data or broadening scope.

To use in an MCP client, set command to the trusted absolute Node executable and args to the absolute checkout launcher plus --investigate-ops and the absolute private plan path. In a freshly built and accepted experimental archive, use its bin/hugr-mcp.mjs path instead. The session collects once and exposes **only the selected** tool. The call takes {}; caller-supplied fields are rejected. Expiry requires a manually restarted session; no automatic background refresh or additional collection.

For a credential-free demonstration substitute --ops-demo and one of OPS-01, OPS-04, OPS-10, OPS-11, OPS-12. Demos are explicitly synthetic, with a digest of the corresponding frozen normalized case. They are not live-plan examples or provider evidence.

| Candidate | MCP tool | Minimum evidence / condition |
|---|---|---|
| OPS-01 | investigate_sustained_recovery | Certified interval history, complete business-service scope, aligned point; monitor and handoff only as required/configured. |
| OPS-04 | investigate_alert_grouping_vs_cadence | Sentry structured sender population, approved effective-dated cadence ledger, PagerDuty selected groups and independent per-alert problem labels, exact incident crosswalk. |
| OPS-10 | investigate_operational_handoff | Complete agenda, bound shift and transfer records, publication ledger, incident identity; Cloudflare attempt and independent destination receipts when required. |
| OPS-11 | investigate_dependency_frontier | Bounded selected technical-service topology, explicit log bindings, literal signature and complete origin checks. |
| OPS-12 | investigate_certified_recurrence | Certified historical intervals anchored to one authorized incident, one business service, at most six canonical episodes, one AWS account/log group and complete equal paired log windows. |

## Host responsibilities

Plans are private host configuration. Supply read-only credentials via the existing provider environment, never in JSON or tool arguments. AWS uses the existing trusted AWS CLI v2 and STS account check. The host attests PagerDuty, Sentry and Cloudflare account associations; the launcher does not independently authenticate their aliases. Restrict the allowed service/project/account resources and use explicit literal mappings. Do not supply an API endpoint, a credential, free-text evidence, or a user-selected file path as an MCP argument.

The implementation uses existing collectors, transport budgets and reviewed analyzers, with at most 180 seconds overall per configured operation. Provider histories and local evidence are bounded by the existing schemas. The result is a typed hugr/observation/1 envelope, scoped aliases, timestamps, limited witnesses and SHA-256 digests. The 20,000-byte envelope limit applies; evidence that cannot safely fit is not silently truncated into a positive conclusion. Source digests identify normalized evidence, not authentication or a proof of provider truth.

Historical cutoffs and acquisition times are distinct. OPS-01 is particularly conservative about exact cutoff alignment; ordinary live calls can be inconclusive. OPS-04 sender rule versions are supplied by the independent effective-dated ledger, not fabricated from Sentry records. Group parentage is observed at acquisition, not reconstructed at send time. OPS-12 associated episode seconds are not causal, avoidable or additive across signatures. See each experiment README and the five implementation receipts for exact semantic limitations.

## Qualification

The initial isolated suite covers 94 frozen cases with 394 minimum assertions, 219 candidate tests, and 146 selected existing regressions (365 total in the final isolated CI). Product integration adds tests for the typed envelope, scope immutability, credentials absent, expiration, source/package parity, and strict packaging provenance. These results are separate from live-account acceptance, independent reviewer acceptance and blinded manual-versus-product utility measurements. Consult the exact-head CI and integration receipt before promoting any artifact. No release or production go-live is implied.

The [product integration qualification receipt](QUALIFICATION.md) records the integrated CI evidence separately from Foundation and live-account acceptance.
