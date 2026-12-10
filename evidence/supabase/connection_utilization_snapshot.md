# Connection utilization — offline-only qualification record

- Catalog ID: `supabase/connection_pool_diagnostics`; MCP name: `supabase_connection_utilization_snapshot`.
- Scope: **offline_snapshot** only. The original live handler and legacy MCP name remain unqualified and unregistered.
- Reviewed analytical and isolated stdio head: `ec372ad5183174d333ab8966d08f0e4ee3b223df`.
- The operator supplies normalized non-sensitive aliases and observations, with explicitly declared scope, measurement basis and completeness. No independent provenance or real provider access. No credentials, actual resource discovery, network queries, SQL, file reads or mutation.

## Observed implementation evidence

[CI 48467843470](https://github.com/gustavomhss/hugr_mcp/actions/runs/48467843470): all 18 jobs passed. Supabase job 148884354616 passed 90 tests (70 prior regressions and 20 new analytical tests); runtime job 148884354593 passed 60 tests including three new isolated stdio tests. Standalone job 148884302608 passed for the previous 13 registered tools.

| Gate | Result | Evidence |
| --- | --- | --- |
| Relevant typechecks and regression tests | PASS | Reviewed CI above |
| Deterministic analysis and missing evidence | PASS | Ten analytical tests per tool |
| Tested maximum sample | PASS | 32 rows; 3,612 input bytes and 9,845 envelope bytes |
| Isolated SDK invocation | PASS | Real subprocess in both text modes |
| Direct provider integration | N/A | Offline scope only |
| Production registration and standalone install | Proposed | Full CI on registration head must exercise all fifteen tools |

Synthetic fixture measured full JSON 6,728 bytes, Summary 3,571 bytes, structured evidence 3,192 bytes. Both modes preserved identical structured evidence; zero provider calls. These are serialized bytes, not model tokens, actual billing savings, or live performance.

## Review disposition

Each ratio uses supplied matching connection counts and positive capacity within one normalized measurement basis. Zero capacity and missing pairs are explicit, excluded from the denominator. Threshold comparisons use integer products rather than rounded percentages. No aggregation across pools, root-cause classification, connection leak diagnosis, resource discovery or configuration recommendations.

Accept only the bounded offline semantics subject to complete green registration CI, including production CLI discovery and invocation and clean installation. No live provider integration or distributed package release is certified.
