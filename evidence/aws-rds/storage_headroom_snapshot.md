# Storage headroom arithmetic — offline-only qualification record

- Catalog ID: `aws-rds/db_instance_health`; MCP name: `aws_rds_storage_headroom_snapshot`.
- Scope: **offline_snapshot** only. The original live handler and legacy name remain unqualified and unregistered.
- Reviewed analytical and isolated stdio head: `4b3e7ee0681ef08cca4d35ece53ed3b118eeb72d`.
- Only supplied normalized non-sensitive aliases and observations. The operator attests scope, measurement basis and completeness. No independent provider provenance, live calls, credentials, actual resource discovery, endpoints, file reads or mutation.

## Observed candidate evidence

[CI 48632863697](https://github.com/gustavomhss/hugr_mcp/actions/runs/48632863697): all 18 jobs passed. RDS job 149461312982 passed 73 tests, including ten new analytical tests. Runtime job 149461312975 passed 69 tests, including three isolated cross-provider stdio tests. Standalone job 149461199474 invoked the previous 21 registered tools.

| Gate | Result | Evidence |
| --- | --- | --- |
| Full frozen installation and typechecks | PASS | Exact candidate head CI |
| Original regressions retained | PASS | Original handlers and tests unchanged |
| Deterministic analysis and missing evidence | PASS | Ten analytical tests |
| Maximum tested sample | PASS | 32 rows; 3,339 input bytes, 10,009 envelope bytes |
| Isolated official SDK invocation | PASS | Real child process in both text modes |
| Direct provider integration | N/A | Offline scope only |
| Production registration and standalone installation | Proposed | Exact registration CI must invoke all 24 qualified tools |

Synthetic fixture full JSON: 6,354 bytes; Summary: 3,387 bytes; structured evidence: 3,013 bytes. Both text modes preserve identical structured evidence. Zero provider calls. These are serialized byte counts, not token savings, live latency or performance.

## Review disposition

Only matching supplied usable storage capacity and free space in integer MiB at a single capture time are compared. Unknown measurements, free greater than capacity and zero capacity remain explicit and unscored. Threshold classification uses integer comparisons before percentage rounding. The tool does not infer free space from allocated capacity, aggregate overlapping volumes, predict growth, establish health or recommend sizing. It is supplemental to the original unqualified live instance health handler.

Accept the bounded offline scope only subject to green full registration CI. No live integration, automated operational action or distributed package release is certified.
