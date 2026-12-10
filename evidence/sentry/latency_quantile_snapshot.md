# Latency quantile comparison — offline-only qualification record

- Catalog ID: `sentry/latency_spike_investigation`; MCP name: `sentry_latency_quantile_snapshot`.
- Scope: **offline_snapshot** only. The original live handler and legacy name remain unqualified and unregistered.
- Reviewed analytical and isolated stdio head: `4b3e7ee0681ef08cca4d35ece53ed3b118eeb72d`.
- Only supplied normalized non-sensitive aliases and observations. The operator attests scope, measurement basis and completeness. No independent provider provenance, live calls, credentials, actual resource discovery, endpoints, file reads or mutation.

## Observed candidate evidence

[CI 48632863697](https://github.com/gustavomhss/hugr_mcp/actions/runs/48632863697): all 18 jobs passed. Sentry job 149461313048 passed 771 tests, including ten new analytical tests. Runtime job 149461312975 passed 69 tests, including three isolated cross-provider stdio tests. Standalone job 149461199474 invoked the previous 21 registered tools.

| Gate | Result | Evidence |
| --- | --- | --- |
| Full frozen installation and typechecks | PASS | Exact candidate head CI |
| Original regressions retained | PASS | Original handlers and tests unchanged |
| Deterministic analysis and missing evidence | PASS | Ten analytical tests |
| Maximum tested sample | PASS | 24 rows; 5,348 input bytes, 11,265 envelope bytes |
| Isolated official SDK invocation | PASS | Real child process in both text modes |
| Direct provider integration | N/A | Offline scope only |
| Production registration and standalone installation | Proposed | Exact registration CI must invoke all 24 qualified tools |

Synthetic fixture full JSON: 6,868 bytes; Summary: 3,609 bytes; structured evidence: 3,248 bytes. Both text modes preserve identical structured evidence. Zero provider calls. These are serialized byte counts, not token savings, live latency or performance.

## Review disposition

Only supplied latency quantiles p50/p95/p99 and comparable sample counts enter this bounded review. Equal-duration windows, matching quantile method, unit, sampling and workload are operator-attested. Missing, partial, insufficient-sample and zero-baseline observations are distinct. Classification precedes rounding. No averaging of percentiles, causal inference, statistical significance, availability or live metric query. The original live handler is query discovery only, not this latency metric review.

Accept the bounded offline scope only subject to green full registration CI. No live integration, automated operational action or distributed package release is certified.
