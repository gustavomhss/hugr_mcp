# Release error-rate comparison — offline-only qualification record

- Catalog ID: `sentry/deploy_regression_report`; MCP name: `sentry_release_error_rate_snapshot`.
- Scope: **offline_snapshot** only. The original live handler and legacy MCP name remain unqualified and unregistered.
- Reviewed candidate head: `e3db5d55e9b1a194fa53518e1026a6afd7415a80`.
- Only supplied normalized non-sensitive aliases and observations. The operator attests the measurement basis and scope. No independent provider provenance, live integration, credentials, resource discovery, endpoints, logs, file reads or mutation.

## Observed candidate evidence

[CI 48470053845](https://github.com/gustavomhss/hugr_mcp/actions/runs/48470053845): all 18 jobs passed. Sentry job 148891763884 passed 761 tests, including ten new analytical tests. Runtime job 148891763849 passed 63 tests including three new cross-provider isolated stdio tests. The shared protocol job passed. The clean installation job 148891706089 invoked the previous 15 registered tools.

| Gate | Result | Evidence |
| --- | --- | --- |
| Full frozen installation and typechecks | PASS | Exact candidate head CI |
| Original regressions retained | PASS | Original handlers and tests unchanged |
| Deterministic analysis and missing evidence | PASS | Ten analytical tests |
| Maximum tested sample | PASS | 24 rows; 5,527 input bytes, 12,304 envelope bytes |
| Isolated official SDK invocation | PASS | Real child process, both text modes |
| Direct provider integration | N/A | Offline scope only |
| Production registration and standalone install | Proposed | Exact registration CI must exercise all eighteen tools |

Synthetic fixture full JSON: 7,990 bytes; Summary: 4,186 bytes; structured evidence: 3,799 bytes. Both modes preserved identical structured evidence; zero provider calls. These are serialized byte counts, not model token savings or live-provider performance.

## Review disposition

Counts represent distinct requests and distinct requests with an error under the same counting definition. The supplied release time lies between the two equal-duration windows. Partial or unavailable counts and insufficient populations do not enter the comparison. The shared exact rational comparison does not establish causation, onset, significance, release readiness or the appropriateness of rollback.

Accept only the bounded offline semantics subject to complete green registration CI. No live provider integration, automated operational decision or distributed release is certified.
