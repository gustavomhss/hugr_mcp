# What survives a short answer across eight scoped pilots?

The [test registry](../../packages/runtime/test/utility/scope/targets.ts) maps eight existing offline IDs to synthetic tasks. Three simulate provider operations, one mixes a local incident with a simulated lookup and four use local fixtures only. The public tool registry and standalone server exclude these pilots.

```sh
pnpm --filter @hugr/mcp-runtime run demo:scope
pnpm --filter @hugr/mcp-runtime exec vitest run --maxWorkers=2 test/utility/scope/
```

## Scope and cancellation

The [comparison](../../packages/runtime/test/utility/operations/check-comparison.ts) checks answer text, structured evidence and scripted reads through the official MCP SDK. The [scope checks](../../packages/runtime/test/utility/scope/runner.test.ts) also require caveats in the answer alone. For example, a mean based on two buckets remains useful if the reader can see the missing third bucket.

> latency 2/3 buckets, 3 samples, mean 76.67 ms, min 10 ms, max 120 ms, observed samples only

Eight separate [cancellation tests](../../packages/runtime/test/utility/scope/cancellation.test.ts) each fill one four-request session and cancel a different target. While its reader is still pending, another request must receive `busy`. After that reader returns, a fresh attempt must finish while the other three readers remain blocked. All three must then deliver their expected answers. These tests exercise local admission and signal propagation. They cannot establish when a remote provider would stop processing.

## Results

Each delivery matched 48 literal expectations in 48 calls with 63 scripted reads. Six sets reached eight overlapping requests on two in-memory sessions capped at four each. The [method](health-eight.md) uses a common evaluator on the client and server, so both can share an interpretation error. Use the full fallback for clients that discard structured evidence.

| Delivery | Content bytes | Full result bytes |
| --- | ---: | ---: |
| Client computes from the batch | 18,912 | 35,862 |
| Server answer and evidence as JSON | 22,709 | 43,360 |
| Server answer with evidence pointer in text | 8,213 | 28,864 |

The concise path reduced total full result size by 33.43% against the full composite and 19.51% against the batch. It beat the batch in 39 of 48 cases. All six tiny EC2 fixtures grew by 28 to 78 bytes. Cloudflare grew by 36 bytes with a missing window, 14 with a mismatched window and 6 on timeout. Full result bytes measure the parsed SDK result serialized as UTF-8 JSON, including structured content and text. They exclude definitions, inputs and transport framing. This experiment measures neither model tokens nor latency.

| Test fixtures | Reads per path | Batch bytes | Composite bytes | Concise bytes |
| --- | ---: | ---: | ---: | ---: |
| [Stripe](../../packages/runtime/test/utility/scope/stripe.ts) | 12 | 5,626 | 6,740 | 4,329 |
| [Vercel](../../packages/runtime/test/utility/scope/vercel.ts) | 12 | 5,958 | 6,822 | 4,185 |
| [PagerDuty](../../packages/runtime/test/utility/scope/pagerduty.ts) | 6 | 3,608 | 4,534 | 3,192 |
| [Sentry](../../packages/runtime/test/utility/scope/sentry.ts) | 9 | 5,306 | 6,364 | 4,102 |
| [Supabase](../../packages/runtime/test/utility/scope/supabase.ts) | 6 | 6,844 | 7,888 | 4,822 |
| [CloudWatch](../../packages/runtime/test/utility/scope/aws-cloudwatch.ts) | 6 | 3,156 | 3,758 | 2,680 |
| [Cloudflare](../../packages/runtime/test/utility/scope/cloudflare.ts) | 6 | 3,092 | 4,080 | 3,020 |
| [EC2](../../packages/runtime/test/utility/scope/aws-ec2.ts) | 6 | 2,272 | 3,174 | 2,534 |

## Does this reduce work across a whole task?

The [separate Utility48 study](../../benchmarks/utility48/RESULTS.md) included discovery and input preparation. Both arms answered all seven tasks correctly. The arm with HuGR available recorded more bytes in every pair and used 23 operations versus 20, with 12 source-page calls in each arm. Four consumers invoked a snapshot. Three stayed with raw observations.

The present experiment compares delivery formats on the same scripted reads. Its result-size reduction cannot establish lower end-to-end cost. A useful follow-up should check whether the server actually removes client reads and preparation, then count discovery, requests, results and follow-up calls for the entire task.

## What the fixtures cover

- Stripe simulates one page per creation window, up to five newest test authorizations each. Their status at observation time cannot establish an approval rate. Partial pages leave the total unknown.
- PagerDuty simulates one workflow trigger lookup and checks up to eight expected services against up to 32 references. An explicit subscription to all services differs from omitted references. Actual workflow execution remains unverified.
- CloudWatch simulates a single metric in up to twelve five-minute buckets. The mean weights each observed bucket by sample count. Empty slots contribute no samples.
- Sentry starts with a local incident and optionally simulates one scoped alert lookup. It preserves signed offsets and flags a start after capture or detection. A matching rule cannot establish that it fired or caused the incident.
- Vercel compares two local presence manifests for four fixed UI preferences. A missing observation differs from confirmed absence. Values and recovery actions are outside scope.
- Supabase uses a local synthetic project ledger in XTS minor units. Separate gross, add-on and budget fields preserve the distinction between observed and complete totals. No actual provider prices or invoices enter the calculation.
- Cloudflare uses local counts of distinct completions in two adjacent windows of up to 24 hours each. Incomplete coverage blocks the delta. A change cannot establish downtime.
- The EC2 slot exercises membership counts on two toy ledgers at one revision, with three fixed aliases. It provides no evidence of EC2 integration or real interface state.
