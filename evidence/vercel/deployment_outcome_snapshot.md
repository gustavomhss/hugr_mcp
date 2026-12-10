# Deployment attempt outcomes — offline-only qualification record

- Catalog ID: `vercel/deployment_failure_triage`; MCP name: `vercel_deployment_outcome_snapshot`.
- Scope: **offline_snapshot** only. The original live handler and legacy name remain unqualified and unregistered.
- Reviewed analytical and isolated stdio head: `4b3e7ee0681ef08cca4d35ece53ed3b118eeb72d`.
- Only supplied normalized non-sensitive aliases and observations. The operator attests scope, measurement basis and completeness. No independent provider provenance, live calls, credentials, actual resource discovery, endpoints, file reads or mutation.

## Observed candidate evidence

[CI 48632863697](https://github.com/gustavomhss/hugr_mcp/actions/runs/48632863697): all 18 jobs passed. Vercel job 149461312969 passed 288 tests, including ten new analytical tests. Runtime job 149461312975 passed 69 tests, including three isolated cross-provider stdio tests. Standalone job 149461199474 invoked the previous 21 registered tools.

| Gate | Result | Evidence |
| --- | --- | --- |
| Full frozen installation and typechecks | PASS | Exact candidate head CI |
| Original regressions retained | PASS | Original handlers and tests unchanged |
| Deterministic analysis and missing evidence | PASS | Ten analytical tests |
| Maximum tested sample | PASS | 40 rows; 4,208 input bytes, 9,165 envelope bytes |
| Isolated official SDK invocation | PASS | Real child process in both text modes |
| Direct provider integration | N/A | Offline scope only |
| Production registration and standalone installation | Proposed | Exact registration CI must invoke all 24 qualified tools |

Synthetic fixture full JSON: 6,834 bytes; Summary: 3,584 bytes; structured evidence: 3,220 bytes. Both text modes preserve identical structured evidence. Zero provider calls. These are serialized byte counts, not token savings, live latency or performance.

## Review disposition

Only distinct supplied deployment attempts are counted. Succeeded, failed, cancelled, pending and unknown are distinct outcomes. Failure share uses observed succeeded and failed only; all unscorable outcomes result in insufficient evidence. Production, preview and unknown targets remain separate. No production-traffic, incident-cause, rollback suitability, readiness, release approval or runtime-health inference.

Accept the bounded offline scope only subject to green full registration CI. No live integration, automated operational action or distributed package release is certified.
