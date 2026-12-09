# Artifact storage snapshot — offline-only qualification record

- Catalog ID: `vercel/artifact_storage_audit`; MCP name: `vercel_artifact_storage_snapshot`.
- Scope: **offline_snapshot** only. The original live handler and historical live name remain unqualified and unregistered.
- Reviewed analytical and isolated transport implementation: `603238d5a4846d871abcb672fd650eae193392bd`.
- No provider calls, file reads, credential acquisition, cache retrieval, mutation, or provider-client imports in the snapshot implementation. The operator supplies normalized non-sensitive observations. The snapshot does not establish provider provenance or live account correctness.

## Verified implementation gates

[CI 48396479913](https://github.com/gustavomhss/hugr_mcp/actions/runs/48396479913): 17/17 jobs passed on the reviewed head. Vercel job 148634269210 passed 268 tests (248 prior regressions and 20 new analytical tests); runtime job 148634269383 passed 40 tests, including the three new Vercel child-process stdio tests. The shared helper refactor passed the existing Stripe suite.

| Gate | Result | Evidence |
| --- | --- | --- |
| Frozen installation and all typechecks | PASS | Reviewed full CI |
| Original regressions retained | PASS | Vercel suite, original handlers unchanged |
| Deterministic analysis and failure fixtures | PASS | Ten analytical tests for this tool |
| Live provider / credential integration | N/A | Offline scope only |
| Canonical output and supported size fixture | PASS | 50 unique artifacts and tags; 8,094 input bytes, 18,998 envelope bytes |
| Isolated MCP discovery and invocation | PASS | Official client / real child process in both text modes |
| Production registration | Proposed | Requires full CI and actual production CLI invocation on the registration head |
| Synthetic benchmark | PASS | Observed serialized results below |

## Measured fixture

| Representation | Serialized bytes |
| --- | ---: |
| Full MCP JSON result | 5,994 |
| Summary MCP result | 3,167 |
| Structured evidence | 2,819 |

The two modes preserve identical structured evidence. Zero provider calls. These are not model token counts, actual cache-hit measurements, financial estimates, or live-provider latency comparisons. The legacy handler uses different evidence and semantics, so the byte measurements do not establish superiority over a live handler.

## Review disposition

The report sums measured unique aliases only, preserves zero-byte observations, and retains missing states. Tag aggregation uses a map, not arbitrary object keys. No physical deduplication, retention, storage invoice or cost inference. Score is large / measured, and coverage is measured / selected. The publication follow-up includes a maximum-size production fixture.

Accept the bounded offline semantics subject to green full CI on the registration change. No live Vercel integration or package distribution is certified. No other tool is promoted.
