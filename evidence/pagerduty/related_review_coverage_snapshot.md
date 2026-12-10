# pd_related_review_coverage_snapshot — offline-only qualification record

- Catalog ID: `pagerduty/related_incident_audit`; MCP name: `pd_related_review_coverage_snapshot`.
- Scope: **offline_snapshot** only; original live handler and legacy name remain unqualified and unregistered.
- Exact reviewed analytical and isolated stdio head: `3d676d933658380a4db8955eee751c54f2437c8c`.

## Scope and semantics

Supplied aggregate disjoint candidate-pair review outcomes, partitioned into reviewed related, reviewed separate and unreviewed. Score weights by reviewed pairs; coverage is reviewed / selected pairs. No independent relationship inference, chronology, incident discovery or merge decision. The operator attests selection completeness, comparability and counting basis; the tool does not independently establish those properties. Only supplied normalized aggregate observations; no provider access, credentials, raw identifiers, logs or mutation. Wholly unscorable evidence fails explicitly; the existing wire limitation is tracked in #16.

## Observed candidate evidence

[Foundation CI 48654516614](https://github.com/gustavomhss/hugr_mcp/actions/runs/48654516614): 18/18 jobs passed. Provider job 149538738806 passed 126 tests, including eight new analytical tests. Runtime job 149538738733 passed 81 tests, including three new real-stdio tests. Standalone job 149538556906 invoked the previous 31 registered tools.

| Gate | Result | Evidence |
| --- | --- | --- |
| Frozen install, typechecks and existing regressions | PASS | Exact candidate CI |
| Deterministic analysis, validation and missing evidence | PASS | Eight analytical tests |
| Tested 24-row envelope | PASS | 6723 serialized bytes in recorded fixture |
| Official SDK real stdio discovery and invocation | PASS | Both text policies, isolated fixture |
| Direct provider integration | N/A | Offline scope only |
| Production registration and standalone installation | Proposed | Exact final head must invoke all 34 qualified tools |

Synthetic fixture full JSON: 5718 bytes; Summary: 3077 bytes; structured content: 2708 bytes. Identical structured evidence across text modes, zero provider calls. Serialized byte counts only, not token savings or live performance.

## Disposition

Accept only the bounded offline scope subject to complete registration CI. The legacy live handler and existing regression tests remain unchanged. No distribution release or live integration is certified.
