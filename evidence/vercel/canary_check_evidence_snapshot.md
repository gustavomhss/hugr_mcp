# Canary check evidence — offline-only qualification record

- Catalog ID: `vercel/canary_health_snapshot`; MCP name: `vercel_canary_check_evidence_snapshot`.
- Scope: **offline_snapshot** only. The original live handler and legacy MCP name remain unqualified and unregistered.
- Reviewed candidate head: `e3db5d55e9b1a194fa53518e1026a6afd7415a80`.
- Only supplied normalized non-sensitive aliases and observations. The operator attests the measurement basis and scope. No independent provider provenance, live integration, credentials, resource discovery, endpoints, logs, file reads or mutation.

## Observed candidate evidence

[CI 48470053845](https://github.com/gustavomhss/hugr_mcp/actions/runs/48470053845): all 18 jobs passed. Vercel job 148891763874 passed 278 tests, including ten new analytical tests. Runtime job 148891763849 passed 63 tests including three new cross-provider isolated stdio tests. The shared protocol job passed. The clean installation job 148891706089 invoked the previous 15 registered tools.

| Gate | Result | Evidence |
| --- | --- | --- |
| Full frozen installation and typechecks | PASS | Exact candidate head CI |
| Original regressions retained | PASS | Original handlers and tests unchanged |
| Deterministic analysis and missing evidence | PASS | Ten analytical tests |
| Maximum tested sample | PASS | 40 rows; 3,291 input bytes, 7,729 envelope bytes |
| Isolated official SDK invocation | PASS | Real child process, both text modes |
| Direct provider integration | N/A | Offline scope only |
| Production registration and standalone install | Proposed | Exact registration CI must exercise all eighteen tools |

Synthetic fixture full JSON: 5,554 bytes; Summary: 2,966 bytes; structured evidence: 2,617 bytes. Both modes preserved identical structured evidence; zero provider calls. These are serialized byte counts, not model token savings or live-provider performance.

## Review disposition

Selected check states remain disjoint: passed, failed, pending, skipped and unknown. The denominator includes all selected checks; coverage measures known states rather than passes. Unknown-only evidence is unscorable. Lifecycle observations are separate from the check score. Even every selected check passing does not certify health, readiness, eligibility, or authorization to change rollout traffic.

Accept only the bounded offline semantics subject to complete green registration CI. No live provider integration, automated operational decision or distributed release is certified.
