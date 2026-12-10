# cf_workload_throughput_snapshot — offline-only qualification record

- Catalog ID: `cloudflare/platform_incident_triage`; MCP name: `cf_workload_throughput_snapshot`.
- Scope: **offline_snapshot** only; original live handler and legacy name remain unqualified and unregistered.
- Exact reviewed analytical and isolated stdio head: `c38b935c5961eb3331c5178928463f2a8465e1f4`.

## Scope and semantics

Supplied anonymous distinct completed-work counts and elapsed durations compared to operator-supplied per-minute reference targets. Classification precedes display rounding and equality is not below target. Partial and unavailable observations remain unscored. No actual resource attribution, traffic data, maximum capacity, health, incident cause or operational action. The operator attests comparable observations, counting basis and selection completeness. Only normalized supplied observations; no provider access, credentials, raw identifiers, logs or mutation. Wholly unscorable evidence fails explicitly; the existing wire limitation is tracked in #16.

## Observed candidate evidence

[Foundation CI 48673861630](https://github.com/gustavomhss/hugr_mcp/actions/runs/48673861630): 18/18 jobs passed. Provider job 149606765095 passed 102 tests including eight new analytical tests. Runtime job 149606765032 passed 90 tests, including three new real-stdio tests. Standalone job 149606644302 invoked the previous 40 registered tools. Cloudflare uses only an existing workspace link; frozen installation passed.

| Gate | Result | Evidence |
| --- | --- | --- |
| Frozen install, typechecks and existing regressions | PASS | Exact candidate CI |
| Deterministic analysis, validation and missing evidence | PASS | Eight analytical tests |
| Tested 24-row envelope | PASS | 7473 serialized bytes in recorded fixture |
| Official SDK real stdio discovery and invocation | PASS | Both text policies, isolated fixture |
| Direct provider integration | N/A | Offline scope only |
| Production registration and standalone installation | Proposed | Exact final head must invoke all 43 qualified tools |

Synthetic fixture full JSON: 5752 bytes; Summary: 3084 bytes; structured content: 2726 bytes. Identical structured evidence across text modes; zero provider calls. Serialized byte counts only, not token savings or live performance.

## Disposition

Accept only the bounded offline scope subject to complete registration CI. The legacy live handler and existing regression tests remain unchanged. No distribution release or live integration is certified.
