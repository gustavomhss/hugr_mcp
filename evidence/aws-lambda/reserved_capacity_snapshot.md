# Reserved capacity snapshot — offline-only qualification record

- Catalog ID: `aws-lambda/concurrency_capacity_planner`.
- MCP name: `aws_lambda_reserved_capacity_snapshot`.
- Scope: **offline_snapshot** only. Original live handler and historical live name remain unqualified and unregistered. No AWS access, provider discovery, credentials, actual function identifiers, endpoints, network configuration, logs, file reads, or mutation.
- Reviewed candidate head: `a38946bf73ffcbb2a75c4e0b75839cc3c5877f10`. The operator supplies normalized non-sensitive aliases and observations. No independent source provenance is established.
- Registration proposal keeps the Lambda SDK as a development dependency for existing regression tests, not a production dependency.

## Observed candidate evidence

[CI 48465997891](https://github.com/gustavomhss/hugr_mcp/actions/runs/48465997891): all 18 jobs passed. Lambda job 148878119559 passed 32 tests (12 prior and 20 new analytical tests). Runtime job 148878119542 passed 57 tests, including three new Lambda stdio tests. Standalone job 148878059003 invoked all eleven existing tools.

| Gate | Result | Evidence |
| --- | --- | --- |
| Relevant typechecks and regression tests | PASS | Exact candidate CI above |
| Deterministic analysis and missing evidence | PASS | Ten analytical tests per tool |
| Maximum tested sample | PASS | 32 rows; 3,586 input bytes, 6,467 envelope bytes |
| Isolated SDK/stdio invocation | PASS | Both text modes, identical structured evidence |
| Direct provider integration | N/A | Offline scope only |
| Production registration and standalone install | Proposed | Full CI of registration head must invoke all thirteen tools |

Observed candidate benchmark: full JSON 5,622 bytes, Summary 3,016 bytes, structured 2,658 bytes. Zero provider calls. Serialized bytes only; not token counts, live performance, billing estimates, or a comparison against the original live handler. The registration change adds a required explicit accounting basis and must remeasure the updated result.

## Review disposition

Known reserved, unconfigured and unknown states are distinct; reserved zero is a known configured value. Exact selected sum requires all rows known. Reconciliation requires complete declared inventory and compatible supplied budget. The registration proposal explicitly requires the operator-attested reserved-only partition; no direct equivalence to raw AWS quota fields, live availability, utilization or throttling is claimed. Score is observed known-state coverage, not service health.

Accept the bounded offline semantics only after the full registration CI gate passes, including production discovery, invocation and clean standalone installation. No live provider integration or distributed package release is certified.
