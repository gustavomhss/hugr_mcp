# Selected log-drain configuration and probe evidence — offline-only qualification record

- Catalog ID: `vercel/log_drain_health_check`; MCP name: `vercel_log_drain_evidence_snapshot`.
- Scope: **offline_snapshot** only. Original live handler and legacy name remain unqualified and unregistered.
- Reviewed analytical and isolated stdio head: `0e8d4cf9582c796136fe8ce41d00e76c087e5073`.
- Only operator-supplied normalized non-sensitive aliases and observations. The operator attests the scope, measurement basis and completeness. No independent provider provenance, live calls, credentials, actual resource discovery, endpoints, file reads or mutation.

## Observed candidate evidence

[CI 48636722591](https://github.com/gustavomhss/hugr_mcp/actions/runs/48636722591): all 18 jobs passed. Vercel job 149475105278 passed 298 tests, including ten new analytical tests. Runtime job 149475105269 passed 72 tests, including three isolated cross-provider stdio tests. Standalone installation passed for the previous 24 registered tools.

| Gate | Result | Evidence |
| --- | --- | --- |
| Full frozen installation and typechecks | PASS | Exact candidate head CI |
| Original regressions retained | PASS | Legacy handlers and tests unchanged |
| Deterministic analysis and missing evidence | PASS | Ten analytical tests |
| Maximum tested sample | PASS | 24 rows; 4,129 input bytes, 8,734 envelope bytes |
| Isolated official SDK invocation | PASS | Real child process in both text modes |
| Direct provider integration | N/A | Offline scope only |
| Production registration and standalone installation | Proposed | Exact registration CI must invoke all 27 tools |

Synthetic fixture full JSON: 7,048 bytes; Summary: 3,702 bytes; structured evidence: 3,332 bytes. Both text modes preserve identical structured evidence. Zero provider calls. These are serialized byte counts, not token savings, live latency or provider performance.

## Review disposition

Explicit observed probe failures, disabled configuration and absent sources are review flags. Missing, untested or unavailable configuration/probe evidence cannot become a positive observation. An observed positive probe requires supplied complete, enabled, source-present and observed-success evidence. Neither positive probes nor configuration status certifies ongoing delivery, destination health, authentication or log completeness. No endpoint or URL is accepted.

Accept the bounded offline scope only subject to green full registration CI. No live provider integration, automated operational action, or distributed package release is certified.
