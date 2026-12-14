# Ask two checkout questions with the same host

A release operator wants to know which orders failed within 30 seconds of a request served by the candidate revision and remained failed at cutoff. A payments operator wants to find orders that recovered after a failure, grouped by the revision served. The same three collections support both questions. The operator can change the declaration without editing a collector.

From `packages/runtime` after the [source install](yaml.md), run the two declarations against the synthetic shop.

```sh
host="$PWD/examples/pilot/shop.json"
queries="$PWD/providers/pilot/planner/examples"
node bin/local-pilot.mjs run "$host" "$queries/failed-after-release.yaml"
node bin/local-pilot.mjs run "$host" "$queries/recovered-after-retry.yaml"
```

| Declaration | Matched order refs | Value of distinct orders |
| --- | --- | --- |
| [Failures after candidate exposure](../../packages/runtime/providers/pilot/planner/examples/failed-after-release.yaml) | o5, o6, o7 | BRL 300 |
| [Recovery on either revision](../../packages/runtime/providers/pilot/planner/examples/recovered-after-retry.yaml) | o4 | BRL 100 |

The second declaration asks for the following sequence.

```yaml
question: investigate_payment_failure
use: [payment_outcome, release_exposure]
operation: correlate
by: order
sequence:
  - {from: requests, revision: any}
  - {from: attempts, state: failed, withinSeconds: 30}
  - {from: attempts, state: captured, withinSeconds: 120}
outcome: recovered
groupBy: revision
output:
  view: rows
  fields: [ref, revision, trace]
  limit: 50
```

For order `o4`, the trace shows request `r4` at second 105, failed attempt `a4` at 110 and capture `retry_4` at 218. The capture arrived 108 seconds after the failure. Setting the final bound to 107 removes this order. Other attempts can occur between steps.

For a single query spanning three or four providers, try [application sequences](applications.md).

## How to compose a query

1. Use `find` with a checkout question. When both measurements are returned, `correlation` lists the supported steps, outcome filters, grouping keys and row projections. Choose either `investigate_deployment_regression` or `investigate_payment_failure`.
2. Specify the exact order key with `by: order`. Include both sources across two to four steps. Requests accept revision roles `baseline`, `candidate` and `any`. Attempts accept `failed`, `captured` and `pending`. Every step after the first requires a positive integer `withinSeconds` up to 2,592,000. Each gap uses the previous matched event. A zero-second gap cannot establish order at this precision.
3. Filter by the whole order's state at cutoff with `failed_only`, `recovered`, `unresolved` or `any`. An individual capture can be partial. Recovery requires a failure before full capture. Group by `revision` or `route`.
4. Review `plan`, then use `save`, `run` or `serve` as in the [launcher guide](yaml.md). The same declaration works with the [Stripe and Sentry binding](checkout-api.md) when the host supplies the required keys and coverage. Each execution opens its own snapshot. A saved declaration contains no snapshot data.

## Reading results

The matcher keeps reachable event paths for each order so an early dead end cannot discard a later valid retry. Each matching order contributes its original amount once, regardless of the number of matching paths. `orderValueMinor` measures the original order value in minor currency units. It does not establish loss, recovered cash or a causal effect of the release.

The summary includes the plan, scope, declared coverage, counters, total matches and up to 12 groups with an omitted count. Choose a row projection to retrieve all matched orders via `smart_query_page`. The optional `trace` contains one deterministic sequence of opaque references and UTC seconds per match. The order's final outcome uses its full history through cutoff. Pages expose only the selected fields.

Incomplete coverage or ambiguous order linkage withholds totals and rows. An unrepresentable amount becomes null with an overflow gap. Unknown sources, joins on time alone, arbitrary fields and free-form expressions are rejected. The [service example](services.md) uses the same operator with Vercel deployments and PagerDuty incident openings.

## Adding a domain

The [revision example](revisions.md) joins deploys with actual request outcomes using the same engine. For mapped event histories, [entities.json](../../packages/runtime/providers/pilot/catalog/entities.json) selects the population, identity, streams and dimensions.

The [relation catalog](../../packages/runtime/providers/pilot/catalog/relations.mjs) defines an entity, approved capabilities, required collections, event fields and values, grouping keys, projections and allowed questions. Discovery, validation, saved fingerprints and the matcher read those definitions. Keep the meaning of an existing contract stable or change its version. Readers verify provider scope, clocks and event semantics. The shared runtime validates coverage and prepares sorted streams per entity. The shared matcher yields at most one witness path per entity. Domain reports own the units and interpretation of their totals.
