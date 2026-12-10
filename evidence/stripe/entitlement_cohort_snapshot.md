# Entitlement cohort reconciliation — offline-only qualification record

- Catalog ID: `stripe/entitlement_rollout_verifier`; MCP name: `stripe_entitlement_cohort_snapshot`.
- Scope: **offline_snapshot** only. The original live handler and legacy name remain unqualified and unregistered.
- Reviewed analytical and isolated stdio head: `85f50c914f2b4ab0cbfeb8f00de0849961522ba1`.
- Only supplied disjoint aggregate non-sensitive cohorts of distinct expected recipients for one feature and capture time. The operator attests completeness, disjointness and counting basis; the tool cannot independently establish these properties or recipient eligibility. No provider calls, credentials, actual customer/product/feature IDs, lookup or mutation.

## Observed candidate evidence

[CI 48638801395](https://github.com/gustavomhss/hugr_mcp/actions/runs/48638801395): all 18 jobs passed. Stripe job 149482529016 passed 389 tests, including ten new analytical tests. Runtime job 149482528926 passed 75 tests, including three isolated stdio tests. Standalone job 149482375826 invoked the previous 27 registered tools.

| Gate | Result | Evidence |
| --- | --- | --- |
| Frozen installation and typechecks | PASS | Exact candidate CI |
| Original regressions retained | PASS | Existing handler and tests unchanged |
| Deterministic analysis and missing evidence | PASS | Ten analytical tests |
| Maximum tested sample | PASS | 24 cohorts; 3,648 input bytes, 10,003 envelope bytes |
| Isolated official SDK invocation | PASS | Real stdio in both text modes |
| Direct provider integration | N/A | Offline scope only |
| Production registration and standalone installation | Proposed | Exact registration CI must invoke all 28 qualified tools |

Synthetic fixture full JSON: 6,924 bytes; Summary: 3,667 bytes; structured evidence: 3,295 bytes. Both modes preserve identical structured evidence; zero provider calls. Serialized byte counts, not token savings, live latency or performance.

## Review disposition

Counts must partition the supplied expected-recipient population exactly. Score is confirmed absent / (present + confirmed absent), weighted by distinct recipients rather than subscriptions or cohort-rate averaging. Unknown evidence is excluded from that denominator; measured empty and wholly unknown cohorts are distinct. Coverage is the observed fraction of selected expected recipients, not calibrated confidence or fleet completeness. Entirely unscorable input returns the existing explicit insufficient-evidence error (wire-contract limitation tracked in #16). No access eligibility, provisioning cause, rollout readiness, financial claim or operational action follows from this analysis.

Accept only this bounded offline scope subject to green registration CI. No live Stripe integration or distributed release is certified.
