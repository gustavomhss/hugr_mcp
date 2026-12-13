# Eight multi-read pilots with Muse Ember

This exploratory follow-up uses the eight pilots that eliminated client calls in the [single-copy SDK experiment](split-delivery.md). It extends the [Sentry model comparison](sentry-model.md) to five providers. It measures how the model uses observations that the host has already selected. It does not measure live collection, building the source list or general performance across the catalog.

## Frozen comparison

[Revision 6ea2155](https://github.com/gustavomhss/hugr_mcp/commit/6ea21554bddf5d2696df730c09b14b8bb39753be) fixes two new scripts per pilot before inference. The same English question, selection and literal answer key apply to all three paths in each case. Authors of the scenarios also supplied the keys. Each path gets one attempt per case, in rotating order. No pass threshold or claim of statistical significance follows from this small selected sample.

| Fixture | First case | Second case |
| --- | --- | --- |
| [Stripe postings](../../packages/runtime/test/utility/eight/balance.ts) | Signed movement by settlement status | Second page still has more rows |
| [Stripe refunds](../../packages/runtime/test/utility/eight/refunds.ts) | Multiple credits on the same charge | Partial coverage and inconsistent amounts |
| [Sentry events](../../packages/runtime/test/utility/eight/events.ts) | Exception coverage at the day boundary | Out-of-window and incomplete events |
| [Sentry references](../../packages/runtime/test/utility/eight/replay.ts) | Multiple errors sharing an issue | Partial associations and unknown links |
| [PagerDuty fields](../../packages/runtime/test/utility/eight/fields.ts) | Ordered handoff gaps | Omitted and explicitly unknown pairs |
| [Supabase migrations](../../packages/runtime/test/utility/eight/migrations.ts) | Applied prefix and gaps | Incomplete application evidence |
| [Vercel flags](../../packages/runtime/test/utility/eight/flags.ts) | Reversed UI settings | Confirmed absence and missing flags |
| [Vercel subscriptions](../../packages/runtime/test/utility/eight/webhooks.ts) | Missing and unexpected events | Incomparable subscriptions |

The [client](../../packages/runtime/test/utility/eight/tasks.ts) exposes one relevant function and an unrelated invoice function. Direct calls read individual raw observations by position. The model can request every position in the same turn, even for preselected pages. This gives the direct arm the benefit of already resolved IDs and cursors. Batch and composite share the same function name and input schema. Both use the same adapter. The batch sends normalized evidence to the model. The composite sends the calculated answer as text and retains the same evidence in the local client. A client sending both fields to the model can have a different cost.

A correct answer requires every observation and the frozen answer, ignoring case, surrounding whitespace and a final period. Repeated invocations count again. The SDK runs in memory and performs no provider requests. Tests verify exact logical read scripts for both grouped paths, evidence parity, repeated and missing reads, and rejected inputs. Nothing enters the public registry.

## Measuring and reproducing

From an installed checkout in `packages/runtime`, the first command runs offline tests. The second replays a complete receipt from the run directory. The verifier checks model, provider, price, task order, calls, source coverage, answer grading and usage arithmetic. It cannot attest the upstream token counts.

```sh
pnpm exec vitest run test/utility/eight/ test/utility/compare-sentry.test.ts
node --import tsx test/utility/eight/check.mjs /path/to/eight.jsonl
```

Only for new inference, set `OPENROUTER_API_KEY` in the environment and provide a new directory. The runner sends synthetic questions, schemas and conversation history to the free Muse Ember 1.1 route, pinned to Meta with zero price caps. The eight lanes share a paced request queue. The runner records HTTP 429 events separately and limits retries to two per throttled request. Partial progress stays separate from the complete receipt.

```sh
node --import tsx test/utility/eight/run.mjs /tmp/new-eight-run
```

Use total reported prompt plus completion tokens across all model turns, including unsuccessful attempts. Cached tokens are already in input and reasoning is already in output. Report shared successes separately. The proposed 20% token saving should be checked against the stronger alternative as well as direct calls. A failed answer that stops early can look cheap. Timings include waiting for other lanes and are unsuitable for latency comparisons.
