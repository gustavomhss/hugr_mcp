# A checkout incident in six questions

These client examples use the published 1.4.0 package. For the development version, use the [checkout launcher](../README.md#try-the-development-build) with the same diagnostic commands.

A release is rolling out, shoppers report slow checkout and a payment fails. What belongs in the incident update? The [sample case](../packages/runtime/examples/investigation.json) contains synthetic records for ten minutes of `shop` in `prod`. All timestamps are UTC Unix seconds. You can run the whole case without an account or provider credentials.

## Run the case

Use Node.js 22.12+ and `npx`. Choose a new filename in a private directory.

```sh
mkdir -p -m 700 "$HOME/.hugr-mcp"
npx --yes --ignore-scripts --package=https://github.com/gustavomhss/hugr_mcp/releases/download/v1.4.0/hugr-mcp-1.4.0.tgz hugr-mcp --init "$HOME/.hugr-mcp/shop.json"
```

Choose `investigate`, then `demo`, then `all`. Copy the printed configuration into a stdio MCP client and reconnect. For a terminal check before connecting, preview the six questions locally.

```sh
npx --yes --ignore-scripts --package=https://github.com/gustavomhss/hugr_mcp/releases/download/v1.4.0/hugr-mcp-1.4.0.tgz hugr-mcp --investigation-plan "$HOME/.hugr-mcp/shop.json"
```

Expect six entries in `questions` and `providerAccess` set to `not_checked`. The plan lists available questions. Ask your agent for the answers.

> Call `investigate_latency_spike` with `{"detail":"evidence"}`. Compare the two periods using the original mix of routes. Report any overlapping events and explain what we still need to verify.

## Did checkout actually slow down?

In the first two minutes, 98 of 100 requests hit the fast route. In the next two minutes, 90 did. Even on the fast route, 25 of those 90 requests moved into the slower histogram bucket. At the original route mix, p95 moved from **at most 100 ms** to **over 100 ms and at most 900 ms**. The histogram cannot tell a 1 ms increase from a much larger one.

Check the Sentry row in `findings.evidence` for `baselineP95Ms`, `reweightedP95Ms` `p95Method` and `histogramRanges`. The histogram provides bucket boundaries. Individual request times are unavailable.

| Signal | Overlap with the slower two minutes | Next check |
| --- | ---: | --- |
| Supabase pool pressure with waiting clients | 120 seconds | Look for connection waits in traces for the slower requests. |
| Cloudflare monitor interruption | 35 seconds | Compare the affected endpoints with the monitor target. |

The two intervals overlap each other. Adding them would double-count time. In `findings`, `outcome` is `observed`, `coverage` is `partial` and `causality` is `not_established`.

## What else changed?

Call each tool with `{}` for a summary or `{"detail":"evidence"}` for the underlying metrics and queries. The server uses the same snapshot for every call.

| Ask | What the synthetic records show | Decision |
| --- | --- | --- |
| Which release warrants review? `investigate_deployment_regression` | Checkout errors rose from 10 per 1,000 on v1 to 20 per 1,000 on v2. Another 100 requests including 5 errors have no known version. One Vercel production revision recovered and R2 still showed failure. | Inspect v2. Verify the revision mapping before linking R2 to that release. |
| Which services showed impact? `investigate_incident_blast_radius` | PagerDuty listed `api` and `cart` at 1700000180. | Report both at that instant. Request history to establish duration or recovery. |
| Which payments need review? `investigate_payment_failure` | Order A failed during the monitor interruption and had no recorded recovery by the cutoff. B succeeded. | Check A’s current status before contacting the shopper. Timing alone cannot explain the failure. |
| How large was the decline? `investigate_revenue_drop` | Stripe statement totals fell from USD 300 to USD 180 across adjacent ten-minute windows. | Report a USD 120 drop. The statement does not attribute that amount to order A. |
| Which cost increased most? `investigate_cost_anomaly` | AWS rose from USD 5 to USD 11. Supabase rose by USD 0.25 and Vercel was flat. | Start with the AWS breakdown. These totals cannot identify an individual resource. |

For your own incident, [configure the case](setup.md) and review the [evidence requirements](investigations.md). Direct billing reads are optional. A missing statement or incomplete period can leave the financial question open.
