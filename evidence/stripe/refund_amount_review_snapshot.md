# Refund amount review — offline-only qualification record

- Catalog ID: `stripe/ops_charge_refund_resolver`; MCP name: `stripe_refund_amount_review_snapshot`.
- Scope: **offline_snapshot** only. Original live handler and legacy name remain unqualified and unregistered.
- Reviewed candidate head: `ec577bd410778709ac218525ce7e05032010e8bf`.
- Only supplied normalized non-sensitive aliases and observations. The operator attests the scope, measurement basis and completeness. No independent provider provenance, live calls, credentials, actual resource discovery, endpoints, file reads or mutation.

## Observed candidate evidence

[CI 48472296449](https://github.com/gustavomhss/hugr_mcp/actions/runs/48472296449): all 18 jobs passed. Stripe job 148899348050 passed 379 tests, including ten new analytical tests. Runtime job 148899347972 passed 66 tests, including three isolated cross-provider stdio tests. Standalone job 148899280988 invoked the previous 18 registered tools.

| Gate | Result | Evidence |
| --- | --- | --- |
| Full frozen installation and typechecks | PASS | Exact candidate head CI |
| Original regressions retained | PASS | Original handlers and tests unchanged |
| Deterministic analysis and missing evidence | PASS | Ten analytical tests |
| Maximum tested sample | PASS | 24 rows; 5,346 input bytes, 10,954 envelope bytes |
| Isolated SDK invocation | PASS | Real child process in both text modes |
| Direct provider integration | N/A | Offline scope only |
| Production registration and standalone installation | Proposed | Exact registration CI must invoke all 21 qualified tools |

Synthetic fixture full JSON: 6,926 bytes; Summary: 3,661 bytes; structured evidence: 3,289 bytes. Both text modes preserve identical structured evidence. Zero provider calls. These are serialized byte counts, not token savings, live latency, financial savings or operational performance.

## Review disposition

Compares complete consistent supplied confirmed refund amounts against supplied accounting expectations using integer minor units. Pending amounts are not confirmed amounts. Incomplete, unavailable, and contradictory observations remain explicit and are excluded from the comparable denominator. The expected amount is not an independently established refund obligation. No bank settlement, actual customer entitlement, payment action, financial loss or cause inference.

Accept the bounded offline scope only subject to green full registration CI. No live integration, automated operational action or distributed package release is certified.
