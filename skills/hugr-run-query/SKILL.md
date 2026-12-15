---
name: hugr-run-query
description: Execute an existing saved HuGR Smart Query, change its input values, page through its report or interpret missing evidence. Requires a saved plan or smart_query_saved. For a standalone diagnostic call that tool directly. Use hugr-compose-query to edit a declaration.
---

# Run a saved HuGR Smart Query

Check which query and host the user intends. Stay within the authorized read-only scope. For a local query file use [the source launcher](references/launcher.md). When the user wants a different join, source or output contract, switch to query authoring.

## Use an attached MCP server

1. Inspect the tools and input schema. Pass only declared arguments directly to `smart_query_saved`. Use `{}` for fixed queries. Preserve types, units and bounds. Never supply a path, token or provider configuration as an MCP argument.
2. Read `structuredContent.findings` on success. Check status, gaps, source receipts, time and coverage before interpreting counts. A tool error provides no result. If the user asks only for a count, use the evaluated summary. When `matchedRows` is zero or null, stop before paging. Report zero for an evaluated empty result. For null, report the gap codes and withhold the count.
3. For row evidence call `smart_query_page` if available. If the summary returned a `reportId`, pass it on every page. Otherwise start with `{}`. Pass each non-null `next` as `cursor` on the next request. Stop at null or when the requested evidence is sufficient. Disclose partial retrieval. Never infer a total from one page.
4. For parameterized compositions, finish the current pages before changing inputs. A successful change replaces the active report. Discard old IDs and cursors. The snapshot lasts up to five minutes and changing a filter does not refresh it. Count the shared provider reads once. A new collection requires a new session and may incur provider costs.

## Answer from evidence

- Distinguish an evaluated zero from a withheld count. If inconclusive, name the missing evidence and the decision it prevents. Do not convert null into zero.
- State the scope, parameters and unit of observation. `matchedRows` covers returned diagnostic answers. A many-to-many join counts combinations. Verify unique entity IDs before summing amounts or counting customers.
- For a material finding cite the source alias and its `trace` index where available. In compositions the offset is zero-based within the returned array. A scalar has a null offset. Keep independent context separate from entity evidence. A coincidence cannot establish cause.
- Report the decision, the values supporting it and any remaining uncertainty. Keep synthetic runs labeled. Never execute remediation.
