# Run a saved measurement with another provider

The [checkout YAML](../../packages/runtime/providers/pilot/planner/examples/compose-checkout.yaml) asks for posted sales, deployments, request latency and the share of payment failures. The private host identifies the providers. The saved query contains the measurement IDs, filters, key fields and output contract. Provider credentials, file locations and account mappings stay with the host.

Run the examples from `packages/runtime` after the [source install](yaml.md). They use synthetic local files and make no provider calls.

```sh
queries="$PWD/providers/pilot/planner/examples"
host="$PWD/examples/recipes/checkout.host.json"
node bin/local-pilot.mjs catalog http.route_sample_p95.v1
node bin/local-pilot.mjs plan "$host" "$queries/compose-checkout.yaml"
saved="$(mktemp)"
node bin/local-pilot.mjs save "$host" "$queries/compose-checkout.yaml" > "$saved"
node bin/local-pilot.mjs run "$host" "$saved"
```

Each alias uses the same scope, environment, route and two adjacent UTC windows as the join key. A row describes a window comparison. It cannot connect an individual payment to a deployment. The [tests](../../packages/runtime/providers/pilot/host/portable.test.mjs) replay this saved query with each of the 16 provider combinations on matching fixtures.

## Change payment providers without editing the query

```sh
host="$PWD/examples/recipes/portable.host.json"
node bin/local-pilot.mjs save "$host" "$queries/compose-paid.yaml" > "$saved"
node bin/local-pilot.mjs run "$host" "$saved"
```

The [example host](../../packages/runtime/examples/recipes/portable.host.json) prefers AbacatePay. Change `measurements.payments.prefer` to `stripe` in a copy in the same directory and reuse the saved file. Both examples return 1,200 and 2,300 BRL minor units for the same selected orders. Each order must link to the chosen provider and pass its full payment checks. An unresolved order withholds the result. Face value and posted sales have separate contracts.

## Supported measurements

| Source in YAML | Host group | Adapters | Meaning of before and after |
| --- | --- | --- | --- |
| `commerce.order.fully_paid_face_value.v1` | payments | Stripe, AbacatePay | Fully paid one-time BRL order value by creation time, in minor units |
| `cost.selected_resource_usage_billed.v1` | focus | AWS, Azure | FOCUS Usage BilledCost in millionths of the selected currency |
| `work.completed.v1` | work | CSV, JSON, REST, GraphQL | Completed records for the selected cohorts |
| `commerce.posted_brl_sales.v1` | checkout.revenue | Stripe, AbacatePay | Verified ledger postings in BRL minor units |
| `release.success_report.v1` | checkout.deploy | Vercel, GitHub | Successful deployment reports |
| `http.route_sample_p95.v1` | checkout.latency | Sentry, CloudWatch | Sample p95 in ms with at least 20 observations per window |
| `payments.terminal_failure_share.v1` | checkout.failures | Mercado Pago, Stripe | Failed fraction from 0 to 1, with attempt counts in `beforeCount` and `afterCount` |

A direct diagnostic ID such as `stripe/payment_failure_triage` stays pinned to that diagnostic. Only the reviewed measurement IDs opt in to provider selection. The 108 diagnostics remain available alongside those IDs through [catalog composition](compose.md).

## Host rules

- Use an existing version 2 checkout host directly, or put it under `measurements.checkout` in a version 1 provider selection. For the other groups, put the corresponding recipe host under `measurements.payments`, `measurements.focus` or `measurements.work` and omit its fixed `bindings`. Keep mappings private. File paths resolve relative to the host JSON. The launcher also accepts the existing API profiles with `asOf: now`. Remote reads require an explicit allowance.
- Only declared sources with complete coverage are eligible. For payment or revenue roles all selected orders need provider IDs. With exactly one eligible candidate the planner chooses it. With several, set the group's `prefer` to the provider name. For checkout, a role accepts one source or a list of alternatives and `prefer` is a map such as `{"latency":"cloudwatch"}`. An unresolved tie, missing profile or missing complete source prevents execution. Inspect `plan.bindings` and `plan.issues` before running.
- Both periods come from the same chosen provider. The plan resolves anew for each authorized host. It never switches providers after an error, failed validation or incomplete evidence. Evidence receipts include provider, unit, synthetic flag and digests. An adapter's published contract establishes the measurement. The operator still has to verify that accounts, routes, orders or workloads are equivalent.
- For cost, attest the workload mapping and require the intended currency on the alias, for example `require: [{field: currency, op: eq, value: USD}]`. Incompatible currencies fail before collection. Cost numbers can differ across clouds. No currency conversion, total invoice or provider savings is inferred.
- Portable measurements expose scalar context. Use explicit keys to align scopes and windows when joining. Context repeated across multiple detail rows must be counted only once. A partial source cannot justify a definitive total. Synthetic exercises cover the listed pairs. No live account comparison is claimed.
