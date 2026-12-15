# Run from the source checkout

Run in `packages/runtime` with dependencies installed. This is the source pilot. Supply absolute paths for the private host JSON and the operator's query YAML or saved JSON. Keep credentials in the host environment. Set `reads` to 0 for local data or use the authorized remote allowance up to 192.

```sh
node bin/local-pilot.mjs plan "$host" "$query" "$reads"
```

Check readiness, selected providers, scope, expected units and read limits. If the host lacks a required selection or the contract changed, resolve it before running. Never strip the digest from a saved declaration.

For a parameterized composition, provide the declared values as a separate UTF-8 JSON object in an absolute file up to 32 KiB. Omit `--inputs` and its file for a fixed query.

```sh
node bin/local-pilot.mjs run "$host" "$query" "$reads" --inputs "$values"
```

A one-shot composition prints `summary` and the first `page`. If `hasMore` is true, a full result needs an MCP session. Prefer starting in that mode if the user needs every row. Starting another process collects again. Never splice pages across collections.

Configure the MCP client's stdio command with absolute launcher, host and query paths. Pass input values at invocation time.

```sh
node "$PWD/bin/local-pilot.mjs" serve "$host" "$query" "$reads"
```

For ordered correlations, `run` prints the summary under `findings`. Read the count for the selected entity (`matchedOrders`, `matchedServices`, `matchedRevisions` or `matchedApplications`). A null count withholds the result. Check `gaps` and `omittedGroups`. An order's original value in minor units cannot establish loss or recovered cash.

For event evidence, use `serve` with a rows projection. Call `smart_query_saved` with `{}` and page the same session. A projected `trace` shows one matching sequence of event references and UTC seconds per entity. Multiple possible sequences still count once.
