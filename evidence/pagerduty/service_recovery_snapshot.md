# Service recovery snapshot — offline-only qualification record

- Catalog ID: `pagerduty/incident_health_snapshot`; MCP name: `pd_service_recovery_snapshot`.
- Scope: **offline_snapshot** only. The original live handler and historical live name remain unqualified and unregistered.
- Reviewed analytical and isolated transport implementation: `f904706097a09f86be02fca8c179c921183a4019`.
- No actual field values, personal identities, endpoint or service discovery, provider queries, credentials, file reads or mutation. The operator supplies normalized non-sensitive aliases and observations. No independent provider provenance is established.

## Verified implementation gates

[CI 48401912152](https://github.com/gustavomhss/hugr_mcp/actions/runs/48401912152): All 18 jobs passed on the reviewed head. PagerDuty job 148653847473 passed 100 tests (80 prior regressions and 20 new analytical tests); runtime job 148653867517 passed 47 tests including three new isolated PagerDuty stdio tests. The production-only installation gate passed for the previous six registered tools.

| Gate | Result | Evidence |
| --- | --- | --- |
| Relevant frozen installation and typechecks | PASS | PagerDuty, runtime, inventory and shared/kernel jobs |
| Original regressions retained | PASS | Original PagerDuty handlers and tests unchanged |
| Deterministic analysis and missing evidence | PASS | Ten analytical tests for this tool |
| Provider integration and credentials | N/A | Offline scope only |
| Canonical output and tested maximum sample | PASS | 40 services; 4,786 input bytes, 10,543 envelope bytes |
| Isolated SDK invocation | PASS | Actual child process stdio in both text policies |
| Production registration and install invocation | Proposed | Requires full CI on registration head, including every registered tool in both modes |
| Synthetic benchmark | PASS | Observed serialized sizes below |

## Measured fixture

| Representation | Serialized bytes |
| --- | ---: |
| Full MCP JSON result | 6,140 |
| Summary MCP result | 3,239 |
| Structured evidence | 2,888 |

Identical structured evidence between modes. Zero provider calls. These are serialized byte counts, not model token savings, live account performance, or comparison to the original live handler.

## Review disposition

Recovery is measured only among previously impacted services with known current status. Newly impacted services and unknown transitions remain distinct. Current impact is retained even when the prior state is unknown. Neither a current operational status nor a selected cohort establishes fleet recovery or an all-clear. No dependency topology or incident causation is inferred.

Accept the bounded offline semantics subject to green full CI on the registration change. No live PagerDuty integration, remediation execution, or distributed package release is certified. No other tool is promoted.
