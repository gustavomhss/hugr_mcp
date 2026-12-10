# stripe_terminal_inventory_count_snapshot — offline-only qualification record

- Catalog ID: `stripe/terminal_fleet_audit`; MCP name: `stripe_terminal_inventory_count_snapshot`.
- Scope: **offline_snapshot** only; original live handler and legacy name remain unqualified and unregistered.
- Exact reviewed analytical and isolated stdio head: `c33e807c5630809a98eea58f9a794ffb16180b69`.

## Scope and semantics

Supplied disjoint anonymous aggregate inventory counts compared with supplied expected counts. Complete known pairs are comparable, including zero. Shortfalls and excesses remain separate, even if their net difference is zero. No device identity, location, configuration compliance, payment processing or operational readiness assessment. The operator attests comparable observations, counting basis and selection completeness. Only normalized supplied observations; no provider access, credentials, raw identifiers, logs or mutation. Wholly unscorable evidence fails explicitly; the existing wire limitation is tracked in #16.

## Observed candidate evidence

[Foundation CI 48670833424](https://github.com/gustavomhss/hugr_mcp/actions/runs/48670833424): 18/18 jobs passed. Provider job 149596193665 passed 413 tests including eight new analytical tests. Runtime job 149596193761 passed 87 tests, including three new real-stdio tests. Standalone job 149596112026 invoked the previous 37 registered tools.

| Gate | Result | Evidence |
| --- | --- | --- |
| Frozen install, typechecks and existing regressions | PASS | Exact candidate CI |
| Deterministic analysis, validation and missing evidence | PASS | Eight analytical tests |
| Tested 24-row envelope | PASS | 6960 serialized bytes in recorded fixture |
| Official SDK real stdio discovery and invocation | PASS | Both text policies, isolated fixture |
| Direct provider integration | N/A | Offline scope only |
| Production registration and standalone installation | Proposed | Exact final head must invoke all 40 qualified tools |

Synthetic fixture full JSON: 6034 bytes; Summary: 3216 bytes; structured content: 2853 bytes. Identical structured evidence across text modes; zero provider calls. Serialized byte counts only, not token savings or live performance.

## Disposition

Accept only the bounded offline scope subject to complete registration CI. The legacy live handler and existing regression tests remain unchanged. No distribution release or live integration is certified.
