# sentry_release_issue_delta_snapshot — offline-only qualification record

- Catalog ID: `sentry/release_regression_analysis`; MCP name: `sentry_release_issue_delta_snapshot`.
- Scope: **offline_snapshot** only; original live handler and legacy name remain unqualified and unregistered.
- Exact reviewed analytical and isolated stdio head: `373a3a4357b75fd9439a1304670cdd7649a4a22a`.

## Scope and semantics

Supplied comparable disjoint aggregate new and resolved issue counts. The score counts positive-delta cohorts among comparable supplied cohorts. Opposite signed differences remain separate; the count categories may overlap and do not establish backlog movement. No release attribution, actual issue identifiers, severity, cause or approval. The operator attests comparable observations, basis and selection completeness. Only normalized supplied observations; no provider access, credentials, raw identifiers, logs or mutation. Wholly unscorable evidence fails explicitly; the existing wire limitation is tracked in #16.

## Observed candidate evidence

[Foundation CI 48691607683](https://github.com/gustavomhss/hugr_mcp/actions/runs/48691607683): 18/18 jobs passed. Provider job 149668209780 passed 797 tests including eight new analytical tests. Runtime job 149668209627 passed 96 tests, including three new real-stdio tests. Standalone job 149668145552 invoked the previous 46 registered tools.

| Gate | Result | Evidence |
| --- | --- | --- |
| Frozen install, typechecks and existing regressions | PASS | Exact candidate CI |
| Deterministic analysis, validation and missing evidence | PASS | Eight analytical tests |
| Tested 24-row envelope | PASS | 6644 serialized bytes in recorded fixture |
| Official SDK real stdio discovery and invocation | PASS | Both text policies, isolated fixture |
| Direct provider integration | N/A | Offline scope only |
| Production registration and standalone installation | Proposed | Exact final head must invoke all 49 qualified tools |

Synthetic fixture full JSON: 6178 bytes; Summary: 3297 bytes; structured content: 2923 bytes. Identical structured evidence across text modes; zero provider calls. Serialized byte counts only, not token savings or live performance.

## Disposition

Accept only the bounded offline scope subject to complete registration CI. The legacy live handler and existing regression tests remain unchanged. No distribution release or live integration is certified.
