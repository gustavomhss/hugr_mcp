# Keep the measurement when changing providers

A team moving checkout from Stripe to AbacatePay wants the change in the full face value of paid orders created in two periods. The order aliases, amounts in BRL cents, creation windows and payment cutoff must stay fixed. A payment attempt, settlement amount or ledger posting would answer a different question.

A portable `semantic` question pins the capability, unit, grain, aggregation, time basis, population rule, currency policy and required coverage **for each role**. The operator selects adapters privately. A caller cannot add a provider, change a contract or choose a file through question JSON. The CLI checks the selected adapter before collection and checks the actual result against the plan. The base recipe engine enforces the per-provider evidence rules.

## Run the example locally

From a checkout with the frozen workspace dependencies installed, use Node 22.12+.

```sh
cd packages/runtime
q="$PWD/examples/semantic-orders.json"
h="$PWD/examples/recipes/orders.host.json"
node bin/local-decisions.mjs --query-plan "$h" "$q"
node bin/local-decisions.mjs --query-execute "$q" "$h"
```

The [question](../../packages/runtime/examples/semantic-orders.json) stays unchanged. In a copy of the [private host](../../packages/runtime/examples/recipes/orders.host.json) **in the same directory**, add a top-level role selection. Relative file paths resolve from the host's directory.

```json
{ "select": { "before": "abacatepay", "after": "abacatepay" } }
```

Run the same two commands with the new host path. The synthetic result remains +1,100 BRL cents. The plan reads only the selected adapter once. Try both roles with Stripe too. A two-provider reconciliation must still use distinct adapters. Partial capture or a pending payment blocks a definitive delta.

## Supported measurements

Inspect `semantic` in `--query-catalog` for exact versions. Each adapter retains its existing file and API limits. Provider credentials remain in the host environment.

| Measurement | Providers | Required meaning |
| --- | --- | --- |
| Completed work | CSV, JSON, REST, GraphQL | Same scoped cohorts and UTC completion windows, distinct records |
| Fully paid face value | Stripe, AbacatePay | One linked object per selected one-time BRL order per provider, common cutoff, no adjustments |
| Billed resource usage | AWS, Azure | Mapped resources attested by the operator, FOCUS Usage BilledCost in millionths of the same billing currency |
| Posted checkout sales | Stripe, AbacatePay | Ledger postings in BRL cents backed by verified orders |
| Deployment reports | GitHub, Vercel | Successful reports in the selected environment, counted by report time |
| Route p95 | Sentry, CloudWatch | Individual request samples in milliseconds, at least 20 per window |
| Terminal payment failure share | Stripe, Mercado Pago | Terminal attempts in the same checkout scope, by creation time |

The [cloud example](../../packages/runtime/examples/semantic-cloud.json) uses [mapped exports](../../packages/runtime/examples/recipes/cloud.host.json). Swap both bindings with `"select":{"before":"azure","after":"aws"}`. The measurement stays fixed. The values can differ. Review both resource mappings and the billing currency before comparing two hosts.

For [checkout](../../packages/runtime/examples/semantic-checkout.json), the [host](../../packages/runtime/examples/recipes/checkout.host.json) assigns a separate provider to each signal. Add one alternative per role and select it explicitly. For example, merge these two keys into the top-level host.

```json
{
  "alternatives": {
    "deploy": {
      "provider": "github",
      "coverage": "complete",
      "file": "checkout/deploy-github.json"
    }
  },
  "select": { "deploy": "github" }
}
```

The original source remains the default. An unavailable selection stops the run. No automatic provider fallback occurs. A shared route, environment and checkout mapping must be attested by the operator. The host validates projected identity, live mode and windows. A coincident change cannot establish causality.

## Boundaries

- Only role-based comparisons, reconciliations and checkout questions have reviewed adapter contracts here. Arbitrary diagnostic IDs cannot be interchanged by field name. Studio exports only questions representable by its controls.
- The host can override providers only for existing roles. The contract requires complete selected coverage and adjacent equal-length windows. Known invalid bindings fail before collection. Missing or contradictory data discovered later may produce an inconclusive or conflict result.
- The population digest describes the chosen evidence scope. It cannot independently establish that two accounts, workloads or aliases represent the same real-world business. Always compare the actual bindings, units, cutoffs and windows too.
- Only use reviewed local host files. A live host uses `asOf: "now"` and can trigger billable, read-only requests during execution. The plan command checks structure without provider access. The included examples use simulations.
