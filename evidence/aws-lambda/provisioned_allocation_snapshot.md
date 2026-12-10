# Provisioned allocation snapshot — offline-only qualification record

- Catalog ID: `aws-lambda/function_health_snapshot`.
- MCP name: `aws_lambda_provisioned_allocation_snapshot`.
- Scope: **offline_snapshot** only. Original live handler and historical live name remain unqualified and unregistered. No AWS access, provider discovery, credentials, actual function identifiers, endpoints, network configuration, logs, file reads, or mutation.
- Reviewed candidate head: `a38946bf73ffcbb2a75c4e0b75839cc3c5877f10`. The operator supplies normalized non-sensitive aliases and observations. No independent source provenance is established.
- Registration proposal keeps the Lambda SDK as a development dependency for existing regression tests, not a production dependency.

## Observed candidate evidence

[CI 48465997891](https://github.com/gustavomhss/hugr_mcp/actions/runs/48465997891): all 18 jobs passed. Lambda job 148878119559 passed 32 tests (12 prior and 20 new analytical tests). Runtime job 148878119542 passed 57 tests, including three new Lambda stdio tests. Standalone job 148878059003 invoked all eleven existing tools.

| Gate | Result | Evidence |
| --- | --- | --- |
| Relevant typechecks and regression tests | PASS | Exact candidate CI above |
| Deterministic analysis and missing evidence | PASS | Ten analytical tests per tool |
| Maximum tested sample | PASS | 32 rows; 3,314 input bytes, 9,144 envelope bytes |
| Isolated SDK/stdio invocation | PASS | Both text modes, identical structured evidence |
| Direct provider integration | N/A | Offline scope only |
| Production registration and standalone install | Proposed | Full CI of registration head must invoke all thirteen tools |

Observed candidate benchmark: full JSON 6,210 bytes, Summary 3,289 bytes, structured 2,931 bytes. Zero provider calls. Serialized bytes only; not token counts, live performance, billing estimates, or a comparison against the original live handler. The registration change retains the analytical contract and must pass the same transport checks.

## Review disposition

Requested and allocated values must describe comparable non-overlapping entries of the same supplied function. Missing data remains unknown. Signed differences and separate lifecycle states are retained. Score is matching positive requests divided by comparable positive requests; coverage is known pairs divided by selected. A missing denominator is unscorable. No cold-start, readiness, availability, or cost inference.

Accept the bounded offline semantics only after the full registration CI gate passes, including production discovery, invocation and clean standalone installation. No live provider integration or distributed package release is certified.
