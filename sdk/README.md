# Typed Smart Queries

This source-checkout preview uses the same local planner, authorized host selection,
read limits, report pages and pinned contracts as [compose](../docs/investigation-pilot/compose.md).
It adds a TypeScript authoring surface. The installed stable MCP package is unchanged.

## Try the build investigation

From the repository root with Node 22 and the workspace dependencies installed,
run the [sample](build-growth.mts) against the bundled synthetic host.

```sh
cd packages/runtime
host="$PWD/examples/build-growth.json"
file="$PWD/../../sdk/build-growth.mts"
node bin/local-pilot.mjs plan "$host" "$file"
saved="$(mktemp)"
node bin/local-pilot.mjs save "$host" "$file" > "$saved"
node bin/local-pilot.mjs run "$host" "$saved" 0
```

The CLI accepts a single `query(...)` expression in a local `.mts` file for
`plan` and `save`. The compiler reads literal objects and approved chains,
then type-checks them. It never imports a submitted file. Use the saved JSON
with `run` or `serve`. Save it once and reuse it across fresh sessions.
Open a copy in this directory to get contextual types from the local tsconfig.

## Use in a trusted TypeScript project

```ts
import {query,from,type RowOf} from './index.mjs'

const plan=query({
  build:from('vercel/build_cache_health').on('project').metric('stageChange','gt',0),
  files:from('vercel/artifact_storage_audit').on('project')
    .require('complete','eq',true).where('knownGrowth','gt',0).where('netBytes','eq',0)
}, {
  stage:'build.rows[].stage', delta:'build.rows[].deltaSeconds', bytes:'files.knownGrowth'
}, {pageSize:25})

type Row=RowOf<typeof plan>
```

Serialize `plan` as JSON and use `--compact` with the pilot planner to infer the
pinned output. The source IDs and field paths come from 108 diagnostics and seven
portable measurements. `RowOf` describes the selected data columns, excluding
trace metadata. A nullable column retains its null case. An absent report is a
separate status.

- Chain `on(...keys)` once per joined alias. Composite key order matters.
- Chain `where(field,op,value)` for row filters or scalar conditions. `require`
  takes a scalar prerequisite and withholds the report on failure.
- Use `metric(name,op,value)` for named signed comparisons. Ordering requires
  a numeric field. Use `eq` for strings and booleans.
- Set `maxRows` for a bounded many-to-many join. Use `coverage:'verified'` and
  `auditKeys:true` only for questions permitting a partial verified subset.

The planner still checks authorization, join compatibility, array cardinality,
pagination bounds and readiness. Types cannot establish that a key represents
the intended business relation. This first builder handles literal predicates.
Use the full declaration for input variables and per-source argument overrides.

## Verify

```sh
node_modules/.bin/tsc -p sdk
cd packages/runtime
node --import tsx --test ../../sdk/*.test.mjs
node --import tsx ../../sdk/generate.mjs
```

The generator reads local published contracts without provider calls. Commit
the regenerated declaration together with any catalog changes.
