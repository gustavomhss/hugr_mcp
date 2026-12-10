# Selected alert-rule incident counts — offline-only qualification record

- Catalog ID: `sentry/alert_noise_audit`; MCP name: `sentry_alert_frequency_snapshot`.
- Scope: **offline_snapshot** only. Original live handler and legacy name remain unqualified and unregistered.
- Reviewed analytical and isolated stdio head: `0e8d4cf9582c796136fe8ce41d00e76c087e5073`.
- Only operator-supplied normalized non-sensitive aliases and observations. The operator attests the scope, measurement basis and completeness. No independent provider provenance, live calls, credentials, actual resource discovery, endpoints, file reads or mutation.

## Observed candidate evidence

[CI 48636722591](https://github.com/gustavomhss/hugr_mcp/actions/runs/48636722591): all 18 jobs passed. Sentry job 149475105267 passed 781 tests, including ten new analytical tests. Runtime job 149475105269 passed 72 tests, including three isolated cross-provider stdio tests. Standalone installation passed for the previous 24 registered tools.

| Gate | Result | Evidence |
| --- | --- | --- |
| Full frozen installation and typechecks | PASS | Exact candidate head CI |
| Original regressions retained | PASS | Legacy handlers and tests unchanged |
| Deterministic analysis and missing evidence | PASS | Ten analytical tests |
| Maximum tested sample | PASS | 32 rows; 3,761 input bytes, 9,451 envelope bytes |
| Isolated official SDK invocation | PASS | Real child process in both text modes |
| Direct provider integration | N/A | Offline scope only |
| Production registration and standalone installation | Proposed | Exact registration CI must invoke all 27 tools |

Synthetic fixture full JSON: 7,222 bytes; Summary: 3,803 bytes; structured evidence: 3,428 bytes. Both text modes preserve identical structured evidence. Zero provider calls. These are serialized byte counts, not token savings, live latency or provider performance.

## Review disposition

Counts describe explicitly supplied distinct rule-attributed incidents in one window. Partial counts are lower bounds, and incomplete counts are excluded from the complete denominator even when their lower bound meets the review threshold. An observed complete zero applies only to that window; it does not show the rule never fired. The score is the share of complete selected rules meeting the supplied count threshold, not a false-positive rate, alert quality measure or instruction to tune or mute rules.

Accept the bounded offline scope only subject to green full registration CI. No live provider integration, automated operational action, or distributed package release is certified.
