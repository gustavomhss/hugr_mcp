# Run checkout Smart Queries against provider APIs

Use this source preview on a private host with Node 22.12+ and the repository dependencies installed. Share only the [v2 question](../../packages/runtime/examples/recipes/checkout-overlap.json). Keep the host JSON private and credentials in the process environment. Studio stays offline.

## Try one public read

From `packages/runtime`, fetch the [deployment](https://api.github.com/repos/gustavomhss/hugr_mcp/deployments/8522475263) and its [success reports](https://api.github.com/repos/gustavomhss/hugr_mcp/deployments/8522475263/statuses) without credentials.

```sh
node --import tsx bin/smart-queries.mjs probe-live examples/recipes/github-probe.host.json
```

This single-source probe returned zero reports in the earlier interval and one in the later interval, seven seconds after the split at 2026-12-14 00:56 UTC. It makes no checkout claim. The [example](../../packages/runtime/examples/recipes/github-probe.host.json) uses fixed dates. After 31 days choose a recent deployment you are permitted to read and adjust both intervals.

## Compare latency and failed attempts automatically

Copy [checkout-health.host.json](../../packages/runtime/examples/recipes/checkout-health.host.json) to a private location. Set the Sentry region, organization, project, transaction and environment. Use authorized read-only credentials for Sentry and a Stripe account dedicated to that checkout. Verify both attestations before running. A shared merchant account would mix unrelated charges into the comparison. Set `live` to match the provider's production or test data.

```sh
cd packages/runtime
recipe=examples/recipes/checkout-health.json
host="$HOME/checkout-health.host.json"
node --import tsx bin/smart-queries.mjs check "$recipe" "$host"
node --import tsx bin/smart-queries.mjs run-live "$recipe" "$host"
# Alternatively, expose the same question over MCP stdio.
node --import tsx bin/smart-queries.mjs serve-live "$recipe" "$host"
```

`check` validates the plan offline. The example compares two five-minute windows, ending two minutes before the last full UTC minute. Both windows freeze at startup. For an incident use explicit `before` and `after` pairs of Unix seconds instead of `windowMinutes` and `lagMinutes`. Ranges are adjacent, equal-length and end-exclusive. `asOf: "now"` records the collection start. Provider reads are sequential and can reflect later status changes. They do not reconstruct historical payment state.

`run-live` prints the bounded report. `serve-live` collects once before exposing only `sq_checkout_health` with empty arguments. Restart to refresh. The ordinary `run` and `serve` commands reject API hosts. A single-source `probe-live` takes a host with exactly one selected source. Multi-source questions require two to four roles.

## Swap providers in the host

Use one entry per question input in `sources`, each of the form `{"provider":"stripe","coverage":"complete","api":{"dedicatedCheckoutAttested":true}}`. Keep `synthetic: false` and `asOf: "now"`. Select only accounts you control and verify that the same checkout, route and environment apply. Coverage is an operator assertion over the selected population. Mark uncertain coverage `partial`. The launcher cannot establish business equivalence or detect omitted orders or deployments.

| Role and read | Host `api` example | Credential |
| --- | --- | --- |
| Latency via [Sentry spans](https://docs.sentry.io/api/explore/query-explore-events-in-table-format/) | `{"region":"us","organization":"shop","projectId":"123","transaction":"POST /checkout"}` | `SENTRY_AUTH_TOKEN` |
| Latency via [CloudWatch](https://docs.aws.amazon.com/AmazonCloudWatch/latest/APIReference/API_GetMetricStatistics.html) | `{"region":"sa-east-1","accountId":"123456789012","namespace":"Service","metric":"Latency"}` | AWS CLI, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, optional `AWS_SESSION_TOKEN` |
| Failures via [Stripe charges](https://docs.stripe.com/api/charges/list) | `{"dedicatedCheckoutAttested":true}` | `STRIPE_SECRET_KEY` |
| Failures via [Mercado Pago](https://www.mercadopago.com.br/developers/en/docs/subscriptions/additional-content/payment-management) | `{"collectorId":"123","dedicatedCheckoutAttested":true}` | `MERCADOPAGO_ACCESS_TOKEN` |
| Deploy via [GitHub statuses](https://docs.github.com/en/rest/deployments/statuses) | `{"repository":"owner/repo","public":false,"deploymentIds":["99"]}` | `GITHUB_TOKEN` for private reads. Public mode sends no token. |
| Deploy via [Vercel](https://vercel.com/docs/rest-api/reference/endpoints/deployments/get-a-deployment-by-id-or-url) | `{"teamId":"team_example","projectId":"prj_example","deploymentIds":["dpl_example"]}` | `VERCEL_TOKEN` |
| Revenue verification via [Stripe](https://docs.stripe.com/api/charges/retrieve) or [AbacatePay](https://docs.abacatepay.com/pages/payment/list) | `{}` | `STRIPE_SECRET_KEY` or `ABACATEPAY_API_KEY` |

For the full [checkout overlap question](../../packages/runtime/examples/recipes/checkout-overlap.json), add deploy and revenue bindings to the health host. Use your own [ledger structure and fixed windows](../../packages/runtime/examples/recipes/checkout.host.json). Provide one posting per paid order, up to 32 orders. Use the selected provider's charge or checkout ID and the matching order alias in Stripe metadata (`order_alias`) or AbacatePay `externalId`. The API verifies full payment. Posted BRL revenue still comes from the operator's ledger. Omit both the revenue input and ledger for operational queries.

- Latency requires at least 20 individual millisecond samples per interval. Sentry selects HTTP server transactions, up to 800 sampled spans over 14 days. CloudWatch requires a high-resolution custom metric with exactly `Route` and `Environment` dimensions matching the host, one sample per populated second, a minute-aligned start, at most 1,440 seconds total and a start within three hours. STS checks the account first.
- Failures use creation time and current terminal outcomes. Up to eight pages are read, with at most 800 Stripe charges or 400 Mercado Pago payments. Retries count as attempts. Pending outcomes block the decision.
- Select up to six GitHub deployments with four status pages each, or eight Vercel READY deployments within the windows. A reported deployment cannot establish traffic or causation.
- The session has a 60-second deadline. The check reports conservative request and byte ceilings. Provider charges are unknown. Reads fail on invalid scope, unsupported responses or exceeded page limits. Partial coverage, unverified orders and insufficient samples give an inconclusive result. Raw bodies, account identifiers and credentials stay out of the MCP report. Use a non-sensitive scope alias.

The test suite exercises all 16 provider combinations using simulated responses. The public GitHub probe is the only live acceptance recorded here.
