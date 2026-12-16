# When does a cancellation spike survive a change in membership?

A deterministic comparison of two stdio workflows on the same synthetic Stripe account. One uses the [official Stripe npm server, version 0.2.5](https://www.npmjs.com/package/@stripe/mcp/v/0.2.5) with its local toolkit 0.7.12 and a purpose-built JavaScript analyst. The other uses the checkout's provider launcher and reads the decision from `stripe_cancellation_cohorts`. Both use the same MCP client and a fresh process per case. Stripe has deprecated this local package. The [current hosted service](https://docs.stripe.com/mcp) was **not tested**.

## Local results

| Workflow | Valid answers | Unanswered valid cases | Correct refusals | Tool calls | HTTP reads | Text bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Stripe MCP + scripted analyst | 5/8 | 3 | 2/2 | 19 | 19 | 436,560 |
| HuGR | 7/8 | 1 | 2/2 | 7 | 19 | 25,067 |

Neither workflow gave an incorrect substantive answer. Both solved all four valid cases through 100 rows, including a 523.81 basis point increase that falls short of 524. Across just those four, Stripe used seven tool calls and seven reads for 96,975 text bytes. HuGR used four calls and five reads for 8,422 bytes.

- In the two hidden-tail cases, all replies seen by the Stripe consumer have identical digests. Six cancellations meet the threshold among 106 members and miss it among 128. HuGR follows the cursor in each. A separate 128-row case also fills the active partition.
- At 129 rows, Stripe status partitions recover all rows. HuGR rejects the observation before accepting any tool calls. That is a missed answer. At 100 rows, even an exactly full response requires a completeness check in this Stripe workflow.
- A contradictory duplicate and a 403 each prevent a decision. HuGR reports invalid observation and access denied, respectively. Stripe's tool emits a generic failure string for the denied request. The scripted analyst detects the duplicate.

Work totals include the two controls. Three HuGR startup refusals contribute five reads but zero tool calls or tool-result bytes. Bytes count UTF-8 MCP text content once, excluding duplicated structured output, discovery, setup, errors on stderr and transport framing. Digests hash JSON serialization of each fixture object or reply text string. These hand-selected cases emphasize page limits. They measure one scripted task, with no inference, live account, latency, token, cost or general superiority claims.

## Reproduce

Use Node 22.12+ and the repository's pinned pnpm. From the repository root run

```sh
pnpm install --frozen-lockfile
npm ci --prefix benchmarks/rc2 --ignore-scripts --no-audit --no-fund
node benchmarks/rc2/run.mjs
```

The default command compares the entire run against [the receipt](receipt.json). Only use `--record` for an intentional new measurement and review the diff. Installation requires registry access. Keep the legacy comparator in this isolated test directory and use synthetic inputs only. No Stripe account or real key is needed. The child processes receive a dummy value. [The preload](api.mjs) serves the same [list endpoint](https://docs.stripe.com/api/subscriptions/list) fixture via intercepted Node HTTPS and fetch, disables outbound HTTP through Nock, and records reads including collection before MCP startup. Both servers are unmodified. An initial Nock 14 integration attempt timed out before source reads. Only complete runs using the locked Nock 13 and fetch setup count.

## How the comparison works

[The cases](cases.mjs) specify literal answers separately from [the consumers](consumers.mjs). Each account contains one fixed lifetime price, one item per subscription, no test clocks, and only active, canceled or incomplete-expired statuses. The snapshot is stable, pages are full when further records exist, and both consumers know these constraints. The two adjacent days end just before Unix second 1700000000. Each opening includes simultaneous starts and excludes earlier terminations. Count effective cancellations among opening members, including events at opening, excluding events at closing, scheduled requests and expirations. Require five members at each opening. The increase must reach 500 basis points, except for the 524-point rounding case.

Each substantive answer must match **all** fields. Pairs are [opening count, cancellation count]. `needed` is the minimum recent cancellations to reach the threshold. `robust` asks whether the threshold still holds when recent-only members contribute zero cancellations, keeping denominators fixed. Both fields are null below the sample floor. Rejection is correct only for contradictory duplicate IDs or denied reads. The harness treats withholding on valid cases as unanswered, even when the available evidence justifies caution. An unrelated crash fails the run.

The Stripe consumer asks `list_subscriptions` for 100 rows with status all. This pinned tool returns the array without a cursor or `has_more`. A full page triggers a fallback to separate status lists. A full partition leaves completeness unknown without an independent customer roster. The consumer computes the cohorts and exhaustively tries cancellation counts itself. HuGR follows 50-row pages at startup and rejects more than 128 subscriptions. It supplies the counts and sensitivity directly.
