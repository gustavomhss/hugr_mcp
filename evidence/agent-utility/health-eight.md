# Eight health and capacity pilots

An operator asks for a comparison or count, providing one or two parameters. The host pins the resource scope and observation limits. Each pilot collects its own observations through a scripted reader. These are isolated experiments for existing offline IDs. No live account, model, new design, public registration or change to the original handlers is involved.

Run the [health scenarios](../../packages/runtime/test/utility/health/targets.ts) and the [previous comparison](operations-eight.md) with workspace dependencies installed.

```sh
pnpm --filter @hugr/mcp-runtime run demo:health
pnpm --filter @hugr/mcp-runtime run demo:operations
```

## Three ways to deliver the same evidence

The [SDK runner](../../packages/runtime/test/utility/operations/runner.ts) exercises six sets of eight independent calls per path. Two in-memory sessions each admit four simultaneous invocations. A yield in each invocation exposes overlap. This does not measure latency. Each path uses one call per scenario, with fresh readers and the same scripted provider reads. The 144 calls matched 48 literal answers per path.

| Path | Who computes the answer | Text fallback | Content bytes | Full result bytes |
| --- | --- | --- | ---: | ---: |
| Batch | Client | Evidence with null answer | 24,081 | 45,384 |
| Composite | Server | Answer and evidence | 26,465 | 50,056 |
| Concise composite | Server | Answer and pointer to structured evidence | 6,800 | 30,391 |

The server computed the same answer in both composite paths. Only the text fallback changed. The client independently checks the exact read sequence, bindings, evidence parity, and expected answers. It shares the evaluator with the server, so interpretation errors can affect both. The [tests](../../packages/runtime/test/utility/health/runner.test.ts) also check that the caller cannot select the text mode, invalid arguments do not reach the reader, and injected answers fail validation.

Bytes are UTF-8 JSON of the SDK content array and the full parsed tool result respectively. Full results include structured content. The totals exclude transport framing, tool descriptions, request inputs, and model tokens. Against the full composite, concise delivery reduced total result size by 39.29%. Against the batch, it saved 33.04% across the suite and was smaller in 47 of 48 cases. The Lambda foreign-function case grew from 368 to 370 bytes. These figures do not measure model costs or the cost of collecting data by hand.

A client that discards structured content would lose access to the underlying evidence in concise mode. Keep the JSON fallback for those clients. The concise experiment is a host-side option in this test harness only. It does not change the public runtime's text modes.

## Per-target limits

Each fixture links to its provider references and includes six scenarios. The reads column counts simulated requests per path. The last three columns count full result bytes across the six cases.

| Fixtures | Reads | Batch | Composite | Concise |
| --- | ---: | ---: | ---: | ---: |
| [CloudWatch](../../packages/runtime/test/utility/health/aws-cloudwatch.ts) | 6 | 4,748 | 5,254 | 3,320 |
| [Lambda](../../packages/runtime/test/utility/health/aws-lambda.ts) | 6 | 3,222 | 3,808 | 2,682 |
| [RDS](../../packages/runtime/test/utility/health/aws-rds.ts) | 11 | 3,960 | 4,520 | 3,021 |
| [PagerDuty](../../packages/runtime/test/utility/health/pagerduty.ts) | 6 | 6,374 | 7,212 | 4,382 |
| [Sentry](../../packages/runtime/test/utility/health/sentry.ts) | 11 | 5,896 | 6,468 | 3,876 |
| [Stripe](../../packages/runtime/test/utility/health/stripe.ts) | 9 | 6,292 | 6,776 | 3,958 |
| [Supabase](../../packages/runtime/test/utility/health/supabase.ts) | 6 | 3,158 | 3,530 | 2,431 |
| [Vercel](../../packages/runtime/test/utility/health/vercel.ts) | 12 | 11,734 | 12,488 | 6,721 |
| Total | 67 | 45,384 | 50,056 | 30,391 |

- CloudWatch aligns Lambda invocation counts over four five-minute slots. Totals cover paired slots only. A partial response or provider warning withholds the comparison.
- Lambda compares requested and allocated provisioned concurrency per qualifier on one page of at most 32. Allocation status remains separate. A surplus on one qualifier cannot offset a deficit on another.
- RDS verifies an instance before reading free storage. The last completed minute's minimum is compared with observed allocation. Missing minutes stay missing. Allocation can change over time.
- PagerDuty covers incidents created during a window of up to 24 hours for one service. The first page includes up to ten incidents. The oldest open age and longest observed resolution do not establish service availability.
- Sentry compares a latency quantile and recorded span counts across two consecutive hours. Separate reads can differ in timing. Low volume and incomplete buckets block the comparison.
- Stripe counts test-mode terminal readers in one location over at most two pages of five. The first page survives a failed continuation. Reported status cannot establish device readiness.
- Supabase projects primary database connections with a host reserve and hypothetical demand. A normalized scrape older than two minutes is rejected. This cannot establish replica readiness.
- Vercel compares host-selected checks on two deployments. Multiple attempts make a check ambiguous. Known failures remain visible and can overlap with gaps. The result establishes neither traffic nor release approval.
