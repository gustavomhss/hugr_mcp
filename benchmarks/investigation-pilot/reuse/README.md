# Reusing one of twelve saved queries

The [protocol](protocol.md) covers two new five-source investigations, changed data and an absent query. Twelve saved plans and 26 source IDs were available. Every session began with one Portuguese request, no provider names and no authoring history. All inputs were synthetic. Meta Muse Ember 1.1 free chose the plan, supplied parameters, called the local MCP tools and interpreted the evidence.

The [original pair](https://github.com/gustavomhss/hugr_mcp/commit/0def35aa1f93f90c53598a634395654523b4db74) alternated which interface went first. The [follow-up](https://github.com/gustavomhss/hugr_mcp/commit/e6167a5776a590ef938eb262d259318fdc3fa647) separated the names to confirm from ordinary predicates and input slots. Its five calls to the model loop are new sessions on known tasks. There was one sample per condition. All fifteen attempts are [retained](receipts).

| Interface | Exact choice or no attempt | Correct evidence on four available tasks | End to end | Calls | Turns | Tokens | Model request time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original reviewed library | 5/5 | 4/4 | 4/5 | 34 | 39 | 236,593 | 120.9 s |
| Initial workspace | 5/5 | 0/4 | 1/5 | 31 | 36 | 206,167 | 143.8 s |
| Named comparisons | 4/5 | 4/4 | 4/5 | 15 | 20 | 83,872 | 71.3 s |

The named interface used 55.9% fewer client tool calls and 64.6% fewer tokens than the original across all five tasks. For the four requests with a matching query the respective totals were 13 versus 33 calls and 73,856 versus 229,081 tokens. The host still reads the original pages and checks the same traces. Calls here count model-visible MCP requests. Model time sums measured requests, including network latency and excluding imposed pacing. Local load varied. No production providers, scripts or official MCP servers participated in this comparison. The trial isolates reuse of precompiled plans.

## What went wrong

- The initial workspace surfaced signed comparisons alongside ordinary filters. All four available queries were selected correctly but the model added a delay predicate to its expectations or supplied column names. Validation denied all four. Repeated attempts could not bypass the selection lock.
- Both the original and named sessions found two verified steps and one unresolved step in the first rehearsal. The original reported a closing-minus-opening balance of −20 rather than restating the increase as +20. The sign and units are consistent with its explicitly stated convention. Both found 37 seconds saved.
- With changed inputs both recovered all three matches, 33 additional jobs and 58 seconds saved. The original concluded there was no overall total even though coverage was complete. The named answer gave the totals for the three cases and disclaimed anything beyond that population. This distinction involves manual interpretation. Both rejected a causal conclusion.
- Both recovered all nine claim combinations, counted five disputes and five replay errors and deduplicated 163 excess cents and 244 saved bytes. Both withheld the report after the tenth combination exceeded the ceiling. The ten-pair control is separate.
- The original and initial workspace declined to open a query on the 72-byte request. The named follow-up submitted the 71-byte digest with a 72-byte expectation. The host rejected the mismatch before collection. The model correctly explained the difference afterward. Under the frozen no-attempt rule this is a selection failure.

## Reproduce

From `packages/runtime` with the workspace dependencies installed, run the following commands.

```sh
node --import tsx --test providers/pilot/host/reuse.test.mjs
node --test ../../benchmarks/investigation-pilot/reuse.test.mjs
node ../../benchmarks/investigation-pilot/reuse/metrics.mjs
```

The tests replay recorded calls and schemas, compare observations and hashes, exercise independent references and pin the manually reviewed answers. For an optional new sample, supply OPENROUTER_API_KEY locally. These commands send the synthetic requests, tool schemas and results to the model service. Use separate new directories.

```sh
node --import tsx ../../benchmarks/investigation-pilot/reuse/run.mjs /tmp/reuse-pair
node --import tsx ../../benchmarks/investigation-pilot/reuse/run.mjs /tmp/reuse-named --named
```
