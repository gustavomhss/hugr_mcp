# Reported recovery interval evidence — offline-only qualification record

- Catalog ID: `supabase/pitr_restore_readiness`; MCP name: `supabase_recovery_window_evidence_snapshot`.
- Scope: **offline_snapshot** only. Original live handler and legacy name remain unqualified and unregistered.
- Reviewed candidate head: `ec577bd410778709ac218525ce7e05032010e8bf`.
- Only supplied normalized non-sensitive aliases and observations. The operator attests the scope, measurement basis and completeness. No independent provider provenance, live calls, credentials, actual resource discovery, endpoints, file reads or mutation.

## Observed candidate evidence

[CI 48472296449](https://github.com/gustavomhss/hugr_mcp/actions/runs/48472296449): all 18 jobs passed. Supabase job 148899348126 passed 100 tests, including ten new analytical tests. Runtime job 148899347972 passed 66 tests, including three isolated cross-provider stdio tests. Standalone job 148899280988 invoked the previous 18 registered tools.

| Gate | Result | Evidence |
| --- | --- | --- |
| Full frozen installation and typechecks | PASS | Exact candidate head CI |
| Original regressions retained | PASS | Original handlers and tests unchanged |
| Deterministic analysis and missing evidence | PASS | Ten analytical tests |
| Maximum tested sample | PASS | 24 rows and 24 intervals; 2,432 input bytes, 7,764 envelope bytes |
| Isolated SDK invocation | PASS | Real child process in both text modes |
| Direct provider integration | N/A | Offline scope only |
| Production registration and standalone installation | Proposed | Exact registration CI must invoke all 21 qualified tools |

Synthetic fixture full JSON: 6,360 bytes; Summary: 3,398 bytes; structured evidence: 3,014 bytes. Both text modes preserve identical structured evidence. Zero provider calls. These are serialized byte counts, not token savings, live latency, financial savings or operational performance.

## Review disposition

Compares supplied target timestamps with explicitly supplied reported inclusive intervals. Gaps remain gaps; overlapping intervals retain all matching indexes without counting a target more than once. Outside incomplete interval evidence means unknown, not unavailable. Inside reported evidence is not verification of actual recoverability, backup contents, integrity, restoration feasibility or readiness. No database query, provider lookup, recovery command or restore authorization.

Accept the bounded offline scope only subject to green full registration CI. No live integration, automated operational action or distributed package release is certified.
