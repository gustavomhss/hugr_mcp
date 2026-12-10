# sentry_incident_phase_duration_snapshot — offline-only qualification record

- Catalog ID: `sentry/postmortem_builder`; MCP name: `sentry_incident_phase_duration_snapshot`.
- Scope: **offline_snapshot** only; original live handler and legacy name remain unqualified and unregistered.
- Exact reviewed analytical and isolated stdio head: `fcb8d9fdff4c8b4a114d2023b670d0ffdf250d02`.

## Scope and semantics

Supplied anonymous software-service incident milestone timestamps. Score counts comparable detection-to-resolution intervals meeting an explicit supplied duration threshold. Ordered known endpoints can be compared even when an intermediate milestone is missing; adjacent durations are never inferred. Contradictory chronology and future timestamps remain unscored. No incident discovery, cause, responder performance or recovery certification. The operator attests selection completeness and comparability. Only normalized supplied observations; no provider access, credentials, raw identifiers, logs or mutation. Wholly unscorable evidence fails explicitly; the existing wire limitation is tracked in #16.

## Observed candidate evidence

[Foundation CI 48663967709](https://github.com/gustavomhss/hugr_mcp/actions/runs/48663967709): 18/18 jobs passed. Provider job 149572089217 passed 789 tests including eight new analytical tests. Runtime job 149572089227 passed 84 tests, including three new real-stdio tests. Standalone job 149572019277 invoked the previous 34 registered tools.

| Gate | Result | Evidence |
| --- | --- | --- |
| Frozen install, typechecks and existing regressions | PASS | Exact candidate CI |
| Deterministic analysis, validation and missing evidence | PASS | Eight analytical tests |
| Tested 24-row envelope | PASS | 10763 serialized bytes in recorded fixture |
| Official SDK real stdio discovery and invocation | PASS | Both text policies, isolated fixture |
| Direct provider integration | N/A | Offline scope only |
| Production registration and standalone installation | Proposed | Exact final head must invoke all 37 qualified tools |

Synthetic fixture full JSON: 6420 bytes; Summary: 3432 bytes; structured content: 3050 bytes. Identical structured evidence across text modes; zero provider calls. Byte counts only, not tokens or live performance.

## Disposition

Accept only the bounded offline scope subject to complete registration CI. The legacy live handler and existing regression tests remain unchanged. No distribution release or live integration is certified.
