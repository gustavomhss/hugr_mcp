# Local authoring

Use a HuGR MCP source checkout with the pilot launcher and installed dependencies. Run from `packages/runtime`. Use absolute paths for the operator's host and query files. The published 1.4 CLI has a different interface. Discovery and planning make no provider reads.

```sh
node bin/local-pilot.mjs find "$host" "$question"
node bin/local-pilot.mjs schema "$host" compose
node bin/local-pilot.mjs catalog "$source"
node bin/local-pilot.mjs plan "$host" "$query" "$reads"
```

Use `schema` for the declaration structure and source IDs. Inspect each source with `catalog` for its actual field paths. Use `catalog` without an ID to list all registered IDs. Check `fields`, `allowedValues` and `input`. Use `args` for diagnostic arguments the host leaves open. Keep fixed scope private. For portable measurements check `bindings`, `issues`, units and windows in the plan. FOCUS costs require a literal currency equality guard. Resolve ambiguous provider choices through the host.

## Minimal example

For two Vercel reports, show build stages above a chosen slowdown and the project's artifact growth. The shared project cannot identify which artifact slowed a stage.

```yaml
operation: compose
inputs:
  seconds: {type: integer, min: 0, max: 3600}
from:
  - as: builds
    source: vercel/build_cache_health
    on: [project]
    where:
      - {field: 'rows[].deltaSeconds', op: gt, value: {input: seconds}}
  - as: files
    source: vercel/artifact_storage_audit
    on: [project]
    require:
      - {field: complete, op: eq, value: true}
select:
  project: builds.project
  stage: builds.rows[].stage
  slowerBySeconds: builds.rows[].deltaSeconds
  projectGrowthBytes: files.knownGrowth
limit: 20
```

Try this against `$PWD/examples/build-growth.json` with zero reads and `{"seconds":30}`. The example uses synthetic data.

- Provide 2–38 aliases or a single portable measurement. Use names starting with a lowercase letter, then letters, digits or underscores, up to 32 characters. Select 1–24 columns and reserve `trace` for the engine.
- Use `eq` for same-type equality, `gt` and `lt` for strict numeric comparisons. Up to 16 required inputs support bounded `integer` or `number` with `min` and `max`, `string` with `enum`, or `boolean`. No interpolation. Keep one UTF-8 document within 32 KiB without YAML anchors, tags, merge keys or duplicate keys.
- Join on 1–8 ordered equality keys. For intentional duplicate matches add a top-level `join: {mode: many_to_many, maxRows: 1000}` with an explicit ceiling from 1 to 1,000,000. Exceeding it withholds all matches. Avoid double counting repeated amounts. Page size is 1–100.
- Set `reads` to 0 for local inputs. For authorized remote collections use the agreed allowance up to 192. Check `ready`, `missing`, `providerSources`, `maxProviderReads`, join keys, context and projected types. A plan cannot certify live coverage.

Save only a ready query. Use a fresh private file. The saved JSON pins contracts and includes literal arguments and filters. Check the exit status before reusing it.

```sh
saved="$(mktemp)"
node bin/local-pilot.mjs save "$host" "$query" "$reads" > "$saved"
```
