# Scope and uncertainty in eight operational summaries

The [test registry](../../packages/runtime/test/utility/review/targets.ts) links eight more qualified offline IDs to synthetic read pilots. These pilots are isolated from the public catalog, launchers and archive. With workspace dependencies installed, run the following command.

```sh
pnpm --filter @hugr/mcp-runtime run demo:review
```

## Can the short answer stand on its own?

The [shared comparison](../../packages/runtime/test/utility/operations/check-comparison.ts) checks six scripts per ID through the official SDK. The [additional tests](../../packages/runtime/test/utility/review/runner.test.ts) inspect the short text alone for scope qualifications and require explicit timeouts. A reader seeing only the answer can distinguish missing observations from confirmed zeroes. Full details still require access to structured content. Use the full JSON fallback on clients that discard that field.

For example, a simulated log query finds one matching event before its second page times out. The concise answer preserves the observation and the missing total.

> BatchCompleted matches 1, span 0 ms, partial (timeout), total unknown

## Results

Each path matched 48 literal expectations in 48 calls with the same 62 scripted reads. The runner dispatched eight calls per set across two in-memory sessions capped at four each. A deliberate event-loop yield demonstrates overlap. The [method](health-eight.md) verifies evidence parity and read sequences with a shared client/server evaluator. It cannot rule out shared interpretation errors.

| Delivery | Content bytes | Full result bytes |
| --- | ---: | ---: |
| Client computes from the batch | 18,462 | 34,972 |
| Server answer and evidence as JSON | 21,934 | 41,820 |
| Server answer with evidence pointer in text | 7,888 | 27,774 |

Full result size includes structured content and the text fallback in UTF-8 JSON. The short format saved 33.59% against the full composite and 20.58% against the batch. It was smaller than the batch in 46 cases. Sentry's organization mismatch added 9 bytes and EC2's empty response added 26. Totals exclude tool definitions, inputs and transport framing. There was no live data, model, token or latency measurement.

| Synthetic fixtures and provider references | Reads per path | Batch bytes | Composite bytes | Concise bytes |
| --- | ---: | ---: | ---: | ---: |
| [Stripe](../../packages/runtime/test/utility/review/stripe.ts) | 6 | 4,394 | 5,522 | 3,757 |
| [Vercel](../../packages/runtime/test/utility/review/vercel.ts) | 6 | 4,802 | 5,428 | 3,439 |
| [PagerDuty](../../packages/runtime/test/utility/review/pagerduty.ts) | 6 | 5,768 | 6,486 | 3,976 |
| [Sentry](../../packages/runtime/test/utility/review/sentry.ts) | 16 | 4,878 | 5,814 | 3,745 |
| [Supabase](../../packages/runtime/test/utility/review/supabase.ts) | 6 | 3,178 | 4,086 | 2,980 |
| [CloudWatch Logs](../../packages/runtime/test/utility/review/aws-cloudwatch.ts) | 10 | 3,194 | 3,910 | 2,816 |
| [Cloudflare](../../packages/runtime/test/utility/review/cloudflare.ts) | 6 | 4,918 | 5,778 | 3,730 |
| [EC2](../../packages/runtime/test/utility/review/aws-ec2.ts) | 6 | 3,840 | 4,796 | 3,331 |

## Interpretation limits

- Stripe compares four pairs of requirement lists on a single test capability. Within each category, anonymous aliases identify shared entries. Absent lists remain unknown. A point lookup cannot establish how the lists changed over time.
- Vercel models a read-only artifact metadata query over up to 50 host-selected hashes. Reported sizes cover measured entries only. Omitted keys, null entries and per-item errors stay distinct. Physical storage and billing are outside scope.
- PagerDuty merges overlapping primary shifts for one schedule and policy. In the first case 6,300 of 7,200 seconds are covered. The 900-second gap is measurable. An adjacent shift boundary cannot confirm an actual handoff. Additional pages block a complete calculation.
- Sentry compares known frequency settings on enabled alerts. Disabled, missing and skipped observations stay separate. A setting cannot establish how many alerts fired.
- Supabase estimates unavailable PostgREST slots from one recent scrape. Waiting requests and client counts are distinct. A single scrape cannot establish sustained utilization.
- CloudWatch Logs counts matches of one fixed application event across up to two pages of twelve. The report preserves gaps, excludes message text and cannot establish activity outside the returned events.
- Cloudflare merges overlapping closed report intervals in a bounded recent feed. Unknown ends stay separate. A reported interval is insufficient evidence of customer downtime.
- EC2 counts binding observations for three fixed synthetic aliases. Missing and ambiguous rows are separate. An absent identifier cannot establish spare capacity. This fixture does not support arbitrary selections.
