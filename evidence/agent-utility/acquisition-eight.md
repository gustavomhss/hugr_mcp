# When does one MCP request save work?

In this synthetic sample, moving collection to the server removed 14 client calls, all in Stripe and Sentry. It **increased** total logical SDK traffic by **2.80%** against a client fetching individual observations. The shorter server answer helped mainly when it replaced several requests.

Run from an installed workspace.

```sh
pnpm --filter @hugr/mcp-runtime run demo:acquisition
pnpm --filter @hugr/mcp-runtime exec vitest run --maxWorkers=2 test/utility/acquisition/
```

## What the client actually does

Each of the [eight targets](../../packages/runtime/test/utility/acquisition/targets.ts) has six scripts. The [direct client](../../packages/runtime/test/utility/acquisition/comparison.ts) constructs each path and query from the supplied input, host scope and observations already received. It calls an in-memory source tool once per read, parses a single text copy of the fixture JSON, normalizes the result and computes the answer locally. The fixture tool only accepts the scripted sequence. Its JSON omits the synthetic test marker. Source failures count as calls.

In the other three paths, a single request sends the same task arguments to the server. The server runs the same reader, including any conditional reads, pagination and normalization. The batch returns evidence for client computation. The full composite adds a server answer and repeats the structured result in text. The concise composite retains the structured result and sends the answer with an evidence pointer in text.

All four paths matched the 48 literal expectations, with identical normalized evidence and 62 simulated source reads per path. The [tests](../../packages/runtime/test/utility/acquisition/runner.test.ts) check call accounting and uncertainty in the concise text. The common evaluator can share mistakes across paths. This is a deterministic transport and preparation comparison. It does not measure independent reasoning, provider latency or model tokens.

## Logical SDK bytes

The [session driver](../../packages/runtime/test/utility/operations/session.ts) dispatches eight cases per round in two sessions capped at four. Each session discovers its four tools once, for 12 listings over six rounds. The table counts UTF-8 JSON of logical `{ method, params }` requests and parsed SDK results, excluding initialization and transport framing. Arguments are a subset of the call request bytes. Their size measures what the client assembled for the call. Both sides already have a host policy and task input. Creating that policy, obtaining the original data and selecting IDs such as Sentry event IDs are outside this test.

| Path | Calls | Arguments | Call requests | Call results | List requests | List results | Total bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Individual reads | 62 | 9,303 | 15,365 | 22,402 | 420 | 21,378 | 59,565 |
| One batch | 48 | 1,440 | 6,030 | 45,344 | 420 | 20,982 | 72,776 |
| Full composite | 48 | 1,440 | 6,174 | 53,074 | 420 | 21,126 | 80,794 |
| Concise composite | 48 | 1,440 | 6,174 | 33,511 | 420 | 21,126 | 61,231 |

The initial direct descriptor alone included a redundant JSON Schema dialect field. That increased its six-round listing cost by 2,736 bytes and produced a misleading 1.72% advantage for concise delivery. Both catalogs now project the same input schema keys. The 48 cases and call sizes stayed identical. The direct result still carries one text copy while the concise answer carries structured evidence as well. A client discarding that evidence needs the full fallback.

## Separate one-read and multi-read cases

Excluding shared listings, the eight multi-read cases dropped from 22 to 8 calls and from 11,418 to 9,289 bytes (18.65% less). Seven shrank. One end-of-window Sentry case grew by 107 bytes. In the 40 one-read cases, calls stayed at 40 and bytes increased from 26,349 to 30,396 (15.36% more). These groups describe the observations after execution. A client cannot always predict a second page or a failed parent lookup.

| Fixtures | Direct calls | Concise calls | Direct bytes | Concise bytes | Difference | Smaller cases |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Stripe](../../packages/runtime/test/utility/acquisition/stripe.ts) | 9 | 6 | 5,988 | 5,568 | -420 | 4 |
| [Vercel](../../packages/runtime/test/utility/acquisition/vercel.ts) | 6 | 6 | 7,591 | 6,585 | -1,006 | 4 |
| [PagerDuty](../../packages/runtime/test/utility/acquisition/pagerduty.ts) | 6 | 6 | 5,538 | 5,105 | -433 | 4 |
| [Sentry](../../packages/runtime/test/utility/acquisition/sentry.ts) | 17 | 6 | 7,251 | 6,248 | -1,003 | 4 |
| [Supabase](../../packages/runtime/test/utility/acquisition/supabase.ts) | 6 | 6 | 3,743 | 5,059 | +1,316 | 1 |
| [CloudWatch](../../packages/runtime/test/utility/acquisition/aws-cloudwatch.ts) | 6 | 6 | 3,238 | 3,536 | +298 | 2 |
| [Cloudflare](../../packages/runtime/test/utility/acquisition/cloudflare.ts) | 6 | 6 | 2,646 | 4,158 | +1,512 | 0 |
| [Lambda](../../packages/runtime/test/utility/acquisition/aws-lambda.ts) | 6 | 6 | 1,772 | 3,426 | +1,654 | 0 |

## Limits and decisions

- Prioritize Stripe pagination and Sentry conditional lookups for independent task comparisons. Stripe checks up to two pages of three test postings in one currency. It cannot reconcile opening and closing balances. Sentry reads an issue and at most four selected events. Exception entries describe that sample alone.
- Vercel compares build-to-ready intervals within one page. Cache use remains unknown. PagerDuty counts assignments on one page of up to five incidents. It cannot establish time on call or workload. Both reduced bytes here without removing client calls.
- CloudWatch counts a fixed application error across adjacent windows on one page. Pagination blocks the delta. Lambda compares one reservation with supplied demand and retains omitted values as unknown. Test calculation accuracy before claiming an advantage for these one-read tasks.
- Supabase and Cloudflare use local synthetic inputs only. The first compares paired invocation and error counts in two windows. The second associates maintenance notices with a selected policy. Obtaining these inputs and confirming notification delivery remain open.

All pilots stay outside the public registry and offline archive. The [historical Utility48 study](../../benchmarks/utility48/RESULTS.md) covers different tasks with independent consumers. Its higher recorded HuGR cost in all seven pairs still stands.
