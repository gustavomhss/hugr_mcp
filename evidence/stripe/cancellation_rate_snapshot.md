# Cancellation cohort-rate comparison — offline-only qualification record

- Catalog ID: `stripe/cancellation_spike_analysis`; MCP name: `stripe_cancellation_rate_snapshot`.
- Scope: **offline_snapshot** only. The original live handler and legacy MCP name remain unqualified and unregistered.
- Reviewed candidate head: `e3db5d55e9b1a194fa53518e1026a6afd7415a80`.
- Only supplied normalized non-sensitive aliases and observations. The operator attests the measurement basis and scope. No independent provider provenance, live integration, credentials, resource discovery, endpoints, logs, file reads or mutation.

## Observed candidate evidence

[CI 48470053845](https://github.com/gustavomhss/hugr_mcp/actions/runs/48470053845): all 18 jobs passed. Stripe job 148891763893 passed 369 tests, including ten new analytical tests. Runtime job 148891763849 passed 63 tests including three new cross-provider isolated stdio tests. The shared protocol job passed. The clean installation job 148891706089 invoked the previous 15 registered tools.

| Gate | Result | Evidence |
| --- | --- | --- |
| Full frozen installation and typechecks | PASS | Exact candidate head CI |
| Original regressions retained | PASS | Original handlers and tests unchanged |
| Deterministic analysis and missing evidence | PASS | Ten analytical tests |
| Maximum tested sample | PASS | 24 rows; 5,453 input bytes, 12,189 envelope bytes |
| Isolated official SDK invocation | PASS | Real child process, both text modes |
| Direct provider integration | N/A | Offline scope only |
| Production registration and standalone install | Proposed | Exact registration CI must exercise all eighteen tools |

Synthetic fixture full JSON: 7,822 bytes; Summary: 4,094 bytes; structured evidence: 3,718 bytes. Both modes preserved identical structured evidence; zero provider calls. These are serialized byte counts, not model token savings or live-provider performance.

## Review disposition

Only complete counts with sufficient denominators enter the comparison. The numerator counts distinct cancelled members of the active cohort at the corresponding window start. Equal-duration non-overlapping windows and a common counting basis are required. The shared arithmetic uses exact integer cross-products before rounding the display values. A selected cohort increase is neither a cause classification nor an estimate of MRR loss or recoverability.

Accept only the bounded offline semantics subject to complete green registration CI. No live provider integration, automated operational decision or distributed release is certified.
