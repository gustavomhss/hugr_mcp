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

## Optional discovery integration for a local host

The source pilot's [discovery registry](../../packages/runtime/providers/pilot/host/discovery.mjs) accepts a map of named scopes. An operator may opt in separately to publishing data modes and checking currency. The public CLI and stable package remain unchanged.

```js
const scopes = new Map([['workspace', {
  host, reads, deps, publishDataModes: true, publishCurrency: true,
}]]);
const author = discovery(scopes, guides);
```

- Inspect `catalog` with `sources` and a `scope` when several workspaces exist. A path in `optionalFields` can be omitted. A path in `nullableFields` can have an explicit null. A path can belong to both lists. Missing scope selection in a multi-scope session yields public schema information only.
- Enabling `publishDataModes` exposes configured live or synthetic flags where known. It also permits the registry to report `unavailableFields` inferred from [reviewed collector modes](../../packages/runtime/providers/pilot/host/availability.mjs). For example, a local invoice list lacks the resumable scan receipt. If the question requires that receipt, report the missing prerequisite. Other optional fields can still be absent at execution.
- `publishCurrency` allows the host to reject impossible predicates on reviewed scope currencies. A rejection reveals incompatibility with the requested value. Both flags default to off. Choose these settings only for scopes where disclosing those facts is appropriate.
- Saving and revising a composition checks for conflicting predicates on the same alias and field, including allowed enum values and bounds on typed inputs. The check does not infer business rules or relationships between different fields. Known absent fields cannot be used as predicates or join keys. An unsuccessful revision leaves the active plan and its report intact. Existing pinned declarations are not rewritten.
- Read `_meta["hugr/pagination"]` on the summary and each page. Follow `action` for paging. For `completion: "continue"`, fetch the next authorized page. For `"answer"`, verify the report covers the request and respond. For `"abstain"`, explain gaps and withhold unsupported conclusions. A requested new threshold or revision can still require another run. For `"partial"`, label the verified subset and withhold the overall total. See [output contracts](compose.md#output-contracts-and-verified-subsets). The signal applies to one report and cannot certify that the model expressed the user's intent correctly.

For example, a query may allow up to 32 combinations and request pages of two. Use `join.maxRows: 32` together with `limit: 2`. See the [frozen trial](../../benchmarks/investigation-pilot/boundary) for independent checks of output rows and paging.
