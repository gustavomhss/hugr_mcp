# A checkout incident in six questions

A release is rolling out, shoppers report slow checkout and a payment fails. What belongs in the incident update? The [sample case](../packages/runtime/examples/investigation.json) contains ten minutes of synthetic records for `shop` in `prod`. Timestamps are UTC Unix seconds. Neither demo needs provider credentials.

## Replay in a browser

From the **2.0.0-rc.2** source directory, run the following command and open [the interactive replay](http://127.0.0.1:8080/replay.html). The page reads saved MCP responses and historical benchmark scores. It runs no model. Compare the two route scenarios, hold each provider bill flat and inspect the evidence behind each answer.

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory site
```

## Try a single diagnostic

From the same directory, use Node.js 22.12+ and pnpm 10.32.1. Each simulated example uses its own records, independent of the shop case.

```sh
pnpm install --frozen-lockfile
node packages/runtime/test/provider-tasks.mjs stripe_card_decline_mix
```

Substitute any of the [108 diagnostic names](diagnostics.md). Inspect the returned arguments and `findings.answer` before deciding what to do next.

| Diagnostic | What to check in the simulation |
| --- | --- |
| `stripe_card_decline_mix` | Declines rose from 1 in 10 to 4 in 10. At the earlier card mix the later rate would still be 10%. Check the mix before escalating. |
| `sentry_latency_mix` | Sampled p95 fell from 100 to 50 ms but reaches 200 ms at the earlier route mix. Inspect the route that lost traffic. |
| `lambda_reservation_headroom` | Reserving 70 leaves 90 slots against a floor of 100. With peers fixed the limit is 60. |
| `pagerduty_oncall_load` | One member covered 120 minutes alone in a four-hour window. Review the next shift assignment. |
| `supabase_replica_connection_limits` | Two workers fit at 15 connections each. To fit three, check whether ten each is feasible under peak demand. |
| `vercel_canary_stable_references` | The alias points to another deployment of the approved revision. Verify the deployment ID. |
| `cf_queue_balance` | The queue grew by 60 jobs while completions missed the target by 40. Include arrivals in capacity estimates. |

## Run the case

Use a fresh filename in a private directory. Run the launcher from the same prepared checkout.

```sh
mkdir -p -m 700 "$HOME/.hugr-mcp"
node packages/runtime/bin/local-decisions.mjs --init "$HOME/.hugr-mcp/shop.json"
```

Choose `investigate`, then `demo`, then `all`. Copy the printed configuration into a [stdio MCP client](clients.md) and reconnect. Preview the six questions locally.

```sh
node packages/runtime/bin/local-decisions.mjs --investigation-plan "$HOME/.hugr-mcp/shop.json"
```

Expect six entries in `questions` and `providerAccess` set to `not_checked`. The plan lists available questions. Ask your agent for the answers.

> Call `investigate_latency_spike` with `{"detail":"evidence"}`. Compare the two periods using the original mix of routes. Report any overlapping events and explain what we still need to verify.

## Did checkout actually slow down?

In the first two minutes, 98 of 100 requests hit the fast route. In the next two minutes, 90 did. Even on the fast route, 25 of those 90 requests moved into the slower histogram bucket. At the original route mix, p95 moved from **at most 100 ms** to **over 100 ms and at most 900 ms**. The histogram cannot tell a 1 ms increase from a much larger one.

Check the Sentry row in `findings.evidence` for `baselineP95Ms`, `reweightedP95Ms`, `p95Method` and `histogramRanges`. The histogram provides bucket boundaries. Individual request times are unavailable.

| Signal | Overlap with the slower two minutes | Next check |
| --- | ---: | --- |
| Supabase pool pressure with waiting clients | 120 seconds | Look for connection waits in traces for the slower requests. |
| Cloudflare monitor interruption | 35 seconds | Compare the affected endpoints with the monitor target. |

The queue appeared alone for 85 seconds and alongside the interruption for 35 seconds. Compare traces across those intervals. The two signals overlap, so adding their durations would double-count time. In `findings`, `outcome` is `observed`, `coverage` is `partial` and `causality` is `not_established`.

## What else changed?

Call each tool with `{}` for a summary or `{"detail":"evidence"}` for the underlying metrics and queries. The server uses the same snapshot for every call.

| Ask | What the synthetic records show | Decision |
| --- | --- | --- |
| Which release warrants review? `investigate_deployment_regression` | Checkout errors rose from 10 per 1,000 on v1 to 20 per 1,000 on v2. Another 100 requests including 5 errors have no known version. One Vercel production revision recovered and R2 still showed failure. | Modeled excess remains positive across assignments of the unknown requests. Inspect v2 and verify the revision mapping before linking R2 to that release. |
| Which services showed impact? `investigate_incident_blast_radius` | PagerDuty listed `api` and `cart` at 1700000180. | Report both at that instant. Request history to establish duration or recovery. |
| Which payments need review? `investigate_payment_failure` | Order A failed during the monitor interruption and had no recorded recovery by the cutoff. B succeeded. | Check A’s current status before contacting the shopper. Timing alone cannot explain the failure. |
| How large was the decline? `investigate_revenue_drop` | Stripe statement totals fell from USD 300 to USD 180 across adjacent ten-minute windows. | Report a USD 120 drop. Omitting one USD 300 entry in the earlier period flips the change to a USD 180 gain. Verify that entry before attributing anything to A. |
| Which cost increased most? `investigate_cost_anomaly` | AWS rose from USD 5 to USD 11. Supabase rose by USD 0.25 and Vercel was flat. | Start with the AWS breakdown. Holding AWS flat leaves USD 0.25 of the increase. It takes both AWS and Supabase to erase it in the model. |

For your own incident, [configure the case](setup.md) and review the [evidence requirements](investigations.md). Direct billing reads are optional. A missing statement or incomplete period can leave the financial question open.
