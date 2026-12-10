# Anonymous aggregate assignment distribution — offline-only qualification record

- Catalog ID: `pagerduty/oncall_program_health_audit`; MCP name: `pd_assignment_burden_snapshot`.
- Scope: **offline_snapshot** only. Original live handler and legacy name remain unqualified and unregistered.
- Reviewed candidate head: `ec577bd410778709ac218525ce7e05032010e8bf`.
- Only supplied normalized non-sensitive aliases and observations. The operator attests the scope, measurement basis and completeness. No independent provider provenance, live calls, credentials, actual resource discovery, endpoints, file reads or mutation.

## Observed candidate evidence

[CI 48472296449](https://github.com/gustavomhss/hugr_mcp/actions/runs/48472296449): all 18 jobs passed. PagerDuty job 148899348057 passed 110 tests, including ten new analytical tests. Runtime job 148899347972 passed 66 tests, including three isolated cross-provider stdio tests. Standalone job 148899280988 invoked the previous 18 registered tools.

| Gate | Result | Evidence |
| --- | --- | --- |
| Full frozen installation and typechecks | PASS | Exact candidate head CI |
| Original regressions retained | PASS | Original handlers and tests unchanged |
| Deterministic analysis and missing evidence | PASS | Ten analytical tests |
| Maximum tested sample | PASS | 32 rows; 2,900 input bytes, 7,433 envelope bytes |
| Isolated SDK invocation | PASS | Real child process in both text modes |
| Direct provider integration | N/A | Offline scope only |
| Production registration and standalone installation | Proposed | Exact registration CI must invoke all 21 qualified tools |

Synthetic fixture full JSON: 6,774 bytes; Summary: 3,584 bytes; structured evidence: 3,214 bytes. Both text modes preserve identical structured evidence. Zero provider calls. These are serialized byte counts, not token savings, live latency, financial savings or operational performance.

## Review disposition

Only supplied anonymous aggregate unique assigned minutes are accepted. The operator has already normalized overlaps. No individual schedules, shift times, identities, contact details or availability data. Known zeros remain in the observed median; unknowns do not. Comparison requires at least five known values, 80% coverage and positive median. The strict threshold comparison preserves the exact half-minute median. No inference about actual work, fairness, personnel performance, wellbeing, staffing adequacy or individual availability.

Accept the bounded offline scope only subject to green full registration CI. No live integration, automated operational action or distributed package release is certified.
