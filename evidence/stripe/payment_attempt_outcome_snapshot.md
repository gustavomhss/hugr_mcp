# stripe_payment_attempt_outcome_snapshot — offline-only qualification record

- Catalog ID: `stripe/payment_failure_triage`; MCP name: `stripe_payment_attempt_outcome_snapshot`.
- Scope: **offline_snapshot** only; original live handler and legacy name remain unqualified and unregistered.
- Exact reviewed analytical and isolated stdio head: `3d676d933658380a4db8955eee751c54f2437c8c`.

## Scope and semantics

Supplied aggregate distinct attempt outcomes partitioned into succeeded, failed, pending and unknown. Score is failed / (succeeded + failed), not conversion or monetary loss. Pending and unknown remain outside the denominator. No customer identities, payment methods, reason codes, fraud evaluation or financial actions. The operator attests selection completeness, comparability and counting basis; the tool does not independently establish those properties. Only supplied normalized aggregate observations; no provider access, credentials, raw identifiers, logs or mutation. Wholly unscorable evidence fails explicitly; the existing wire limitation is tracked in #16.

## Observed candidate evidence

[Foundation CI 48654516614](https://github.com/gustavomhss/hugr_mcp/actions/runs/48654516614): 18/18 jobs passed. Provider job 149538738768 passed 397 tests, including eight new analytical tests. Runtime job 149538738733 passed 81 tests, including three new real-stdio tests. Standalone job 149538556906 invoked the previous 31 registered tools.

| Gate | Result | Evidence |
| --- | --- | --- |
| Frozen install, typechecks and existing regressions | PASS | Exact candidate CI |
| Deterministic analysis, validation and missing evidence | PASS | Eight analytical tests |
| Tested 24-row envelope | PASS | 6562 serialized bytes in recorded fixture |
| Official SDK real stdio discovery and invocation | PASS | Both text policies, isolated fixture |
| Direct provider integration | N/A | Offline scope only |
| Production registration and standalone installation | Proposed | Exact final head must invoke all 34 qualified tools |

Synthetic fixture full JSON: 5844 bytes; Summary: 3134 bytes; structured content: 2767 bytes. Identical structured evidence across text modes, zero provider calls. Serialized byte counts only, not token savings or live performance.

## Disposition

Accept only the bounded offline scope subject to complete registration CI. The legacy live handler and existing regression tests remain unchanged. No distribution release or live integration is certified.
