# supabase_build_repeat_size_snapshot — offline-only qualification record

- Catalog ID: `supabase/edge_deploy_readiness`; MCP name: `supabase_build_repeat_size_snapshot`.
- Scope: **offline_snapshot** only; original live handler and legacy name remain unqualified and unregistered.
- Exact reviewed analytical and isolated stdio head: `373a3a4357b75fd9439a1304670cdd7649a4a22a`.

## Scope and semantics

Supplied anonymous repeated artifact-size measurements on the same operator-attested build and artifact-size basis. Score counts comparable pairs exceeding an absolute supplied tolerance; equality is within tolerance, and exact size equality remains distinct. Signed differences and incomplete observations are preserved. Equal lengths do not establish byte identity, reproducibility, integrity or readiness. The operator attests comparable observations, basis and selection completeness. Only normalized supplied observations; no provider access, credentials, raw identifiers, logs or mutation. Wholly unscorable evidence fails explicitly; the existing wire limitation is tracked in #16.

## Observed candidate evidence

[Foundation CI 48691607683](https://github.com/gustavomhss/hugr_mcp/actions/runs/48691607683): 18/18 jobs passed. Provider job 149668209897 passed 132 tests including eight new analytical tests. Runtime job 149668209627 passed 96 tests, including three new real-stdio tests. Standalone job 149668145552 invoked the previous 46 registered tools.

| Gate | Result | Evidence |
| --- | --- | --- |
| Frozen install, typechecks and existing regressions | PASS | Exact candidate CI |
| Deterministic analysis, validation and missing evidence | PASS | Eight analytical tests |
| Tested 24-row envelope | PASS | 8856 serialized bytes in recorded fixture |
| Official SDK real stdio discovery and invocation | PASS | Both text policies, isolated fixture |
| Direct provider integration | N/A | Offline scope only |
| Production registration and standalone installation | Proposed | Exact final head must invoke all 49 qualified tools |

Synthetic fixture full JSON: 7152 bytes; Summary: 3758 bytes; structured content: 3381 bytes. Identical structured evidence across text modes; zero provider calls. Serialized byte counts only, not token savings or live performance.

## Disposition

Accept only the bounded offline scope subject to complete registration CI. The legacy live handler and existing regression tests remain unchanged. No distribution release or live integration is certified.
