# EC2 selected check states — offline-only qualification record

- Catalog ID: `aws-ec2/instance_health_triage`; MCP name: `aws_ec2_status_check_snapshot`.
- Scope: **offline_snapshot** only. Original live handler and legacy name remain unqualified and unregistered.
- Reviewed analytical and isolated stdio head: `0e8d4cf9582c796136fe8ce41d00e76c087e5073`.
- Only operator-supplied normalized non-sensitive aliases and observations. The operator attests the scope, measurement basis and completeness. No independent provider provenance, live calls, credentials, actual resource discovery, endpoints, file reads or mutation.

## Observed candidate evidence

[CI 48636722591](https://github.com/gustavomhss/hugr_mcp/actions/runs/48636722591): all 18 jobs passed. EC2 job 149475105206 passed 26 tests, including ten new analytical tests. Runtime job 149475105269 passed 72 tests, including three isolated cross-provider stdio tests. Standalone installation passed for the previous 24 registered tools.

| Gate | Result | Evidence |
| --- | --- | --- |
| Full frozen installation and typechecks | PASS | Exact candidate head CI |
| Original regressions retained | PASS | Legacy handlers and tests unchanged |
| Deterministic analysis and missing evidence | PASS | Ten analytical tests |
| Maximum tested sample | PASS | 24 rows; 3,967 input bytes, 8,553 envelope bytes |
| Isolated official SDK invocation | PASS | Real child process in both text modes |
| Direct provider integration | N/A | Offline scope only |
| Production registration and standalone installation | Proposed | Exact registration CI must invoke all 27 tools |

Synthetic fixture full JSON: 6,972 bytes; Summary: 3,674 bytes; structured evidence: 3,296 bytes. Both text modes preserve identical structured evidence. Zero provider calls. These are serialized byte counts, not token savings, live latency or provider performance.

## Review disposition

Only supplied normalized check categories for selected instance aliases are evaluated. A known impaired check is retained even when another check is unknown. All three must be explicitly OK for a selected running-instance observation to count as OK. Not-running and unknown instance state are not called healthy or impaired. Score is impaired over comparable selected running observations, not a health probability, root cause or evidence of actual cloud availability. The original live EC2/CloudWatch/Datadog composite remains unqualified.

Accept the bounded offline scope only subject to green full registration CI. No live provider integration, automated operational action, or distributed package release is certified.
