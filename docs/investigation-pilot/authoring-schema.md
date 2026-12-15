# Inspect the query grammar for a host

For an order investigation, `groupBy: route` groups matches by route. To return the revision too, put it in `output.fields`. The two grouping choices in the schema are alternatives. Supply one string for `groupBy`.

```yaml
groupBy: route
output:
  view: rows
  fields: [ref, revision, route, trace]
  limit: 25
```

## Get the schema

From `packages/runtime` in an [installed source checkout](yaml.md), request the Draft 7 JSON Schema for a fresh YAML or JSON declaration. The command takes an absolute host path and one operation. It reads the local selection without collecting provider data.

```sh
node bin/local-pilot.mjs schema "$PWD/examples/pilot/shop.json" correlate
node bin/local-pilot.mjs schema "$PWD/examples/build-growth.json" compose
```

For a local integration, import `authoringSchema` from [host/authoring.mjs](../../packages/runtime/providers/pilot/host/authoring.mjs) under the same `tsx` loader as the pilot. Pass the parsed host and the operation. Keep the host private. The returned object lists public catalog identifiers and grammar constraints. A mismatched host or unsupported operation fails before collection.

## Read the contract

- **Correlate** uses the host's order, service, revision or application relation. Choose a question from `properties.question.enum`. The first event follows `sequence.items[0]`. Every later event follows `sequence.additionalItems` and requires `withinSeconds` relative to the preceding event. Include each participating card once in `use`, even when a stream occurs twice. Omit `output` for a summary, use `{view: summary}`, or specify all three row settings above. The allowed fields depend on the entity.
- **Compose** lists selected identifiers in `properties.from.items.properties.source.enum`. Use `node bin/local-pilot.mjs catalog vercel/build_cache_health` or replace the ID with the selected source to inspect its arguments and fields. Use local paths in `where`, `require` and `on`. Prefix paths with the alias in `select`. Use the top-level `limit` for page size.

## Validate the complete declaration

The schema describes structure. The planner also checks source fields, types, compatible keys, parameter references, available evidence and the read allowance. Use `plan` before saving. Inspect `ready` and the stated limits. A ready plan does not establish complete coverage or a match.

```sh
node bin/local-pilot.mjs plan "$PWD/examples/pilot/shop.json" \
  "$PWD/providers/pilot/planner/examples/failed-after-release.yaml" 0
node bin/local-pilot.mjs plan "$PWD/examples/build-growth.json" \
  "$PWD/providers/pilot/planner/examples/compose-build.yaml" 0
```

For queries with parameters, the plan's `inputSchema` describes the values supplied at execution. The authoring schema describes the query itself. See [saved queries and input values](yaml.md) for the execution steps.

## Interpret nullable fields

The diagnostic catalog reports `nullableFields` from the published answer schema, including fields below nullable objects. Where present, `fieldNotes` explains population and units. Inspect both before declaring prerequisites. A nullable number can be exactly zero.

For example, `sentry/pre_deploy_baseline_snapshot` distinguishes the selected manifest's `exactTotal` from the release-wide `releaseExactTotal`. When the operator supplies the manifest directly, release exclusions are unknown. Requiring zero exclusions would withhold even a complete manifest result. In `supabase/fleet_cost_audit`, reconciliation deltas measure real changes in charges and can be nonzero on a complete comparison.

See the [end-to-end study](../../benchmarks/investigation-pilot/blind/README.md) for a worked failure on this distinction.
