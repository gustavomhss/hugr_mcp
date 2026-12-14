# Collect checkout evidence from Stripe and Sentry

Use the [same deployment query](../../packages/runtime/providers/pilot/planner/examples/linked.yaml) with a private checkout binding. This source-only pilot reads three sets of records directly and joins them locally. No transaction list, precomputed total or prejoined file is required. The integration tests use simulated provider responses.

## What needs to exist

Choose one checkout with a dedicated Stripe account or connected account. Every PaymentIntent for this checkout must carry the immutable `metadata.order_id` from creation. Use distinct, opaque, non-personal order IDs across the entire observation window. Multiple attempts and retries may belong to one order. A PaymentIntent must never move between orders.

The Sentry project must receive two structured [log](https://docs.sentry.io/api/explore/query-explore-events-in-table-format/) records with string attributes. Emit one order record per commercial order and a served record for each relevant request. Use the log timestamp for the actual observation in UTC.

| checkout_event | Shared attributes | Additional attributes |
| --- | --- | --- |
| order | checkout_service, order_id | amount_minor (positive integer string), currency (uppercase) |
| served | checkout_service, order_id | request_id, revision, route |

For example, an order log with `order_id=ord_41`, `amount_minor=10000` and `currency=BRL` might have a served log on route `card` with revision `green`. Only Stripe events with exactly the same order key can supply that order's payment outcome. Keep routes and revisions as safe labels. No matching by timestamp, amount or customer.

## Try planning without credentials

From `packages/runtime` after the [source install](yaml.md), create a temporary example selection. The window covers ten minutes of orders with ten additional minutes for recovery. The example explicitly leaves all coverage claims unverified.

```sh
host="$(mktemp)"
query="$PWD/providers/pilot/planner/examples/linked.yaml"
node --input-type=module > "$host" <<'JS'
const cutoff = Math.floor(Date.now()/1000)-600
console.log(JSON.stringify({checkout:{
  stripe:{live:false,dedicatedCheckout:true},
  sentry:{organization:"store",projectId:"42",projectSlug:"shop",region:"global"},
  scope:{service:"checkout",environment:"test",currency:"BRL",
    baseline:"blue",candidate:"green",start:cutoff-1200,end:cutoff-600,cutoff,
    complete:{orders:false,attempts:false,requests:false}}
}}))
JS
node bin/local-pilot.mjs plan "$host" "$query" 8
```

Review the returned scope, sources and read ceiling. Readiness checks the binding, time window and allowance. It does not verify credentials, data availability or log coverage. The host owns these claims. Keep each flag false unless the relevant population, retention, ingestion and sampling are independently verified. A successful page fetch alone cannot establish completeness.

## Execute an authorized selection

Replace the example with the authorized scope and project. Set optional `stripe.connectedAccount` for a connected account. Use the applicable Sentry region (`global`, `us` or `de`). Supply read-only access through `STRIPE_SECRET_KEY` and `SENTRY_AUTH_TOKEN` in the host environment. Keep credentials out of both files. Restrict access to the host configuration.

Use `run` or `serve` in place of `plan` with the same arguments. Reads may be billable. In stdio mode the first `smart_query_saved({})` starts collection. Calling the page tool first cannot trigger a read. After success, summaries and pages reuse the immutable five-minute snapshot. Start a fresh session to change scope, refresh or retry a failed collection. Save and revalidate the query as described in the [launcher guide](yaml.md).

- Stripe [lists events](https://docs.stripe.com/api/events/list) from start through cutoff inclusive. [PaymentIntent transitions](https://docs.stripe.com/api/events/types) record failures and successful amounts received. A later unresolved transition prevents a failed-only classification. Issuer data is unavailable. A balance at risk does not establish loss or net revenue.
- Sentry reads orders in the half-open interval from start to end and requests through cutoff inclusive, scoped by project, environment, service and marker. Missing or mixed served links prevent complete revision attribution. Unmatched attempts or unverified financial coverage suppress totals.
- Use UTC integer seconds. Start must be within 30 days, cutoff must be in the past and the full interval through cutoff may span up to 14 days. For best results choose a closed cohort. Activity for other cohorts can produce unmatched records.
- The default read budget is zero. Allow at least three reads. The shared ceiling is 32, with up to 800 events, 800 order logs and 800 request logs. Pagination exhaustion, inconsistent scope, absent identity fields and provider errors fail the collection. No partial report is fabricated.
- The summary includes per-provider reads, normalized counts and a SHA-256 digest of the normalized evidence. Order references use the prefix `o` plus the first 32 hex characters of SHA-256 of the JSON-encoded order ID. The operator can recompute them locally. Treat stable pseudonyms as sensitive.
