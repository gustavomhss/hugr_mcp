# aws_cloudwatch_paired_count_series_snapshot — offline-only qualification record

- Catalog ID: `aws-cloudwatch/get_metric_data`; MCP name: `aws_cloudwatch_paired_count_series_snapshot`.
- Scope: **offline_snapshot** only; original live handler and legacy name remain unqualified and unregistered.
- Exact reviewed analytical and isolated stdio head: `c38b935c5961eb3331c5178928463f2a8465e1f4`.

## Scope and semantics

Supplied comparable aggregate count series on an explicit nonoverlapping slot grid. Every slot is declared; missing observations are null and only matched pairs contribute to totals. Score counts matched slots meeting the supplied inclusive absolute-difference threshold. Opposite signed differences remain separate. No query execution, metric identity, causal correlation or health inference. The operator attests comparable observations, counting basis and selection completeness. Only normalized supplied observations; no provider access, credentials, raw identifiers, logs or mutation. Wholly unscorable evidence fails explicitly; the existing wire limitation is tracked in #16.

## Observed candidate evidence

[Foundation CI 48673861630](https://github.com/gustavomhss/hugr_mcp/actions/runs/48673861630): 18/18 jobs passed. Provider job 149606765080 passed 51 tests including eight new analytical tests. Runtime job 149606765032 passed 90 tests, including three new real-stdio tests. Standalone job 149606644302 invoked the previous 40 registered tools. Cloudflare uses only an existing workspace link; frozen installation passed.

| Gate | Result | Evidence |
| --- | --- | --- |
| Frozen install, typechecks and existing regressions | PASS | Exact candidate CI |
| Deterministic analysis, validation and missing evidence | PASS | Eight analytical tests |
| Tested 24-row envelope | PASS | 4958 serialized bytes in recorded fixture |
| Official SDK real stdio discovery and invocation | PASS | Both text policies, isolated fixture |
| Direct provider integration | N/A | Offline scope only |
| Production registration and standalone installation | Proposed | Exact final head must invoke all 43 qualified tools |

Synthetic fixture full JSON: 6188 bytes; Summary: 3299 bytes; structured content: 2932 bytes. Identical structured evidence across text modes; zero provider calls. Serialized byte counts only, not token savings or live performance.

## Disposition

Accept only the bounded offline scope subject to complete registration CI. The legacy live handler and existing regression tests remain unchanged. No distribution release or live integration is certified.
