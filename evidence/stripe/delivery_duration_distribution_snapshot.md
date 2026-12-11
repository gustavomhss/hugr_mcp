# stripe_delivery_duration_distribution_snapshot — offline-only qualification record

- Catalog ID: `stripe/webhook_delivery_lag_vs_edge`; MCP name: `stripe_delivery_duration_distribution_snapshot`.
- Scope: **offline_snapshot** only; original live handler and legacy name remain unqualified and unregistered.
- Exact reviewed analytical and isolated stdio head: `307b12caa0214128d424337f483f4c20a2ef02e8`.

## Scope and semantics

Supplied disjoint completed-delivery duration bands and explicit overflow. Strictly increasing upper-inclusive band bounds and an exact supplied review boundary are required. Score counts observed completed deliveries above the boundary among observed deliveries in known bands. Unknown band counts are not zeros; no inference about unfinished deliveries, all-delivery lateness, endpoints, retry horizons, network or causes. The operator attests comparable observations, counting basis and selection completeness. Only normalized supplied observations; no provider access, credentials, raw identifiers, logs or mutation. Wholly unscorable evidence fails explicitly; the existing wire limitation is tracked in #16.

## Observed candidate evidence

[Foundation CI 48680149855](https://github.com/gustavomhss/hugr_mcp/actions/runs/48680149855): 18/18 jobs passed. Provider job 149628620415 passed 421 tests including eight new analytical tests. Runtime job 149628620391 passed 93 tests, including three new real-stdio tests. Standalone job 149628544356 invoked the previous 43 registered tools.

| Gate | Result | Evidence |
| --- | --- | --- |
| Frozen install, typechecks and existing regressions | PASS | Exact candidate CI |
| Deterministic analysis, validation and missing evidence | PASS | Eight analytical tests |
| Tested 24-row envelope | PASS | 4971 serialized bytes in recorded fixture |
| Official SDK real stdio discovery and invocation | PASS | Both text policies, isolated fixture |
| Direct provider integration | N/A | Offline scope only |
| Production registration and standalone installation | Proposed | Exact final head must invoke all 46 qualified tools |

Synthetic fixture full JSON: 6124 bytes; Summary: 3297 bytes; structured content: 2919 bytes. Identical structured evidence across text modes; zero provider calls. Serialized byte counts only, not token savings or live performance.

## Disposition

Accept only the bounded offline scope subject to complete registration CI. The legacy live handler and existing regression tests remain unchanged. No distribution release or live integration is certified.
