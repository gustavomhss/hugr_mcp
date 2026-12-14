# Smart Query plans, version 2

Did **install** get slower in the project where artifact growth was hidden by a flat total? In the [build fixture](../../packages/runtime/examples/build-growth.json), install stayed at 20 seconds. Compilation went from 40 to 90 seconds. Separate checks for an install row and a positive delta would mix two records.

Run this request against the build fixture through [the composition server](composition.md). The expected result is `not_observed`. Change `install` to `compile` and the result becomes `observed`, with one matching row and a new plan digest.

```json
{
  "plan": {
    "version": 2,
    "match": "all",
    "steps": [
      {
        "id": "vercel/artifact_storage_audit",
        "checks": [
          { "field": "complete", "op": "eq", "value": true, "guard": true },
          { "field": "netBytes", "op": "eq", "value": 0 },
          { "field": "knownGrowth", "op": "gt", "value": 0 }
        ]
      },
      {
        "id": "vercel/build_cache_health",
        "dependsOn": ["vercel/artifact_storage_audit"],
        "checks": [
          {
            "rows": "rows",
            "where": [
              { "field": "stage", "op": "eq", "value": "install" },
              { "field": "deltaSeconds", "op": "gt", "value": 0 }
            ],
            "aggregate": "count",
            "op": "gt",
            "value": 0
          }
        ]
      }
    ],
    "align": [
      {
        "kind": "identity",
        "fields": [
          { "id": "vercel/artifact_storage_audit", "field": "project" },
          { "id": "vercel/build_cache_health", "field": "project" }
        ]
      }
    ]
  }
}
```

## Filter before aggregating

Each step references one selected diagnostic. Paths start at `findings.answer`. For an aggregate, `rows` names an array. All conditions in `where` must hold on the **same** element. Write `[]` for no filter, or supply up to four conditions. Paths in the filter and the numeric measure are relative to each element.

- `count` counts matching elements and takes no `field`. Use a nonnegative integer threshold.
- `sum`, `min`, `max` and `avg` require a numeric `field`. For example, to test a 45-second threshold use `{"rows":"rows","where":[{"field":"stage","op":"eq","value":"compile"}],"aggregate":"max","field":"deltaSeconds","op":"gt","value":45}`.
- Compare with `eq`, `gt` or `lt`. No conversion of units, currencies or time zones occurs. Compare like quantities.
- Evidence includes the original array path, `rowCount`, `matches`, `unknown`, the first matching index when available, `actual` and `target`. An omitted row reported by `rowSummary.omittedRows` for the main rows, an unresolved candidate, an unsafe sum or declared partial data makes the aggregate inconclusive. Empty inputs require explicit completeness. Only count can give a number when no row matches.
- Version 1 keeps its independent existential checks. Version 2 rejects repeated `rows[].field`-style predicates on one array in a step as `ambiguous_rows`. Separate aggregates can select different rows. Put related filters in a single aggregate.

## Bind identities and times

An `align` entry can name one scalar path common to all sources. Alternatively, map two to six distinct sources explicitly. The fields can have different names. For example, the `cutover_review` template compares the baseline's `observedAt` to the backlog's `end`.

```json
{
  "kind": "time",
  "fields": [
    { "id": "sentry/pre_deploy_baseline_snapshot", "field": "observedAt" },
    { "id": "sentry/error_backlog_overview", "field": "end" }
  ]
}
```

Use `time` for exact equality of nonnegative safe integers in the same units or identical ISO timestamps with a timezone. Use `identity` for exact typed equality of nonempty identifiers, safe integers or boolean dimensions such as live mode. Missing and unknown identities cannot establish a match. Add a zero-based `check` to a field reference to read it from the single row selected by that aggregate. Zero, multiple or uncertain matches make the alignment inconclusive. Alignment reports which fields matched without echoing their values.

Confirm the account, scope and meaning of identifiers independently. Matching one endpoint does not confirm the other endpoint of a time window. List both when required. Alignment checks compare the collected evidence at the end of the run.

## Dependencies and validation

Version 2 accepts two to six distinct sources, one to four checks per step and up to four alignments. Each step needs a non-guard check. Dependencies can appear in any order. Cycles, repeated links and references outside the plan fail validation. Independent ready steps run in declaration order.

Every check and guard on every direct prerequisite must be observed for a dependent step to run, even with global `match: "any"`. A skipped step appears in `blocked` with its unmet dependencies and has no evidence. On-demand execution skips the corresponding collection. Startup snapshot mode has already collected the selection. Either mode gives `inconclusive` if a step was blocked, a guard failed, evidence was uncertain or an alignment failed. Otherwise `match` combines all non-guard checks across all steps. A failed diagnostic or expired snapshot fails the query.

Before on-demand collection the host checks the graph, IDs, argument names and answer types against published contracts. The active snapshot can narrow the available arguments. The engine verifies the bound contract before each diagnostic invocation. Host selection and collection settings stay outside the plan. Plans cannot run scripts, access files or request arbitrary provider URLs. Keep any plans containing sensitive diagnostic arguments local.
