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

## Retained receipt and provenance

The [versioned receipt](models/eight.jsonl) is the complete JSONL block retained in [PR #60](https://github.com/gustavomhss/hugr_mcp/pull/60). It was extracted byte for byte, preserving record order and the final newline: **45,829 bytes, 49 lines** (one header and 48 trials), SHA-256 **`cee17e91b575c3d1f697cc102fd60a4626ffaa35a49affa081672f9c6df62d65`**. No answer, call, usage record or failure was regenerated or edited to close out the receipt.

An independent audit parsed the retained JSONL with Python, without importing the TypeScript receipt comparator. It recomputed usage sums, calls, model turns, coverage, exact-answer outcomes and shared-success pairs. It also matched the 16 case IDs and literal answer keys to the frozen scripts and reconstructed the rotating 48-trial order from `tasks.ts`. The eight fixture files and task constructor are byte-identical to revision `6ea21554bddf5d2696df730c09b14b8bb39753be`:

| File under `packages/runtime/test/utility/eight/` | Frozen Git blob |
| --- | --- |
| `balance.ts` | `e4be5ececc709962de010f01be72888354bf05a4` |
| `events.ts` | `6e73c0b23d609c7bad39c1fc00637134ea3b36f9` |
| `fields.ts` | `716ba8bbb2df9d3f6314caf55916351980334a82` |
| `flags.ts` | `3bb138b8b73fbd554cd1e97706d760ddc62ad494` |
| `migrations.ts` | `2f9b00fd80ebb242a8ecbc1ba7c407ea310174d2` |
| `refunds.ts` | `a2324aeecb3bc0e3eddcc36b740f9e91801e4b32` |
| `replay.ts` | `a559fe1c12fde0c0a9b00483a89addc1196d48d9` |
| `webhooks.ts` | `5e741fc80ba3c0b3b249f8f3555588b490e7f037` |
| `tasks.ts` | `457aeb6dad27cefb7b5ac2c6fb58c390babae603` |

These checks bind the retained fixture scripts and task construction to the named revision. They do not independently attest the upstream model execution or usage. The earlier [Sentry receipt](models/sentry.jsonl), with 18 attempts across six cases, remains a separate [comparison](sentry-model.md); its trials are not pooled with these 48 attempts or rerun for this closeout.

## Recorded results

Each arm has 16 attempts and 13 exact successes. All 48 attempts covered every required selected observation. The totals include all attempts, including the nine failures and unrelated MCP calls.

| Model input from tools | Solved | MCP calls | Model turns | Selected logical reads | Input tokens | Output tokens | Total tokens |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Individual observations (`single`) | 13/16 | 36 | 32 | 36 | 34,136 | 12,377 | 46,513 |
| Normalized batch (`batch`) | 13/16 | 22 | 34 | 36 | 35,392 | 12,040 | 47,432 |
| Calculated text, evidence retained locally (`composite`) | 13/16 | 17 | 33 | 36 | 30,848 | 10,641 | 41,489 |

The calculated path used **10.80% fewer reported tokens than individual observations** and **12.53% fewer than the normalized batch**. Both fall short of the proposed **20%** saving. Each percentage is `(reference total - calculated total) / reference total`; the comparison includes failures rather than treating an unsuccessful short answer as a successful saving. MCP calls fell from 36 to 17, a **52.78%** reduction, while selected logical reads remained 36 per arm. This is a reduction in client calls, not in the selected source work.

Across all arms, the receipt retains **75 MCP calls, 99 model responses and 135,434 reported tokens**: 100,376 input plus 35,058 output. All 99 route records identify `meta/muse-ember-1.1:free` through Meta and report zero cost. Cached input is already included in input, and reasoning tokens are already included in output; neither is added again. These are retained upstream reports, not independently authenticated token or billing measurements.

Shared successes use only case pairs solved by both compared arms. They supplement the all-attempt totals and do not replace or discard the failed trials:

| Compared with calculated path | Shared successful pairs | Reference tokens | Calculated tokens | Saving |
| --- | ---: | ---: | ---: | ---: |
| Individual observations | 12 | 34,714 | 31,260 | 9.95% |
| Normalized batch | 13 | 39,016 | 33,589 | 13.91% |

### Failures and unfavorable outcomes

All nine failed answers contain the expected text followed by an extra `Selection` field. Complete source coverage does not make them exact-answer successes. The original grading and answer text remain unchanged.

| Case | Arms that failed the frozen answer format | Failures |
| --- | --- | ---: |
| Stripe refunds — `split_returns` | Batch, calculated | 2 |
| Stripe refunds — `subscription_credits` | Individual, batch, calculated | 3 |
| Sentry references — `checkout_retries` | Individual | 1 |
| Sentry references — `booking_followup` | Individual, batch, calculated | 3 |

The batch made six unrelated `lookup_invoice` calls, three in each Sentry-events case. The calculated arm made one in Vercel's `release_notifications` case. These seven calls return a local fixture `unavailable` response without calling a source reader. They remain included in MCP-call and token totals; they do not increase the 36 selected logical reads per arm.

| Pilot, two cases each | Individual tokens | Batch tokens | Calculated tokens |
| --- | ---: | ---: | ---: |
| Stripe postings | 6,143 | 5,435 | 4,760 |
| Stripe refunds | 6,043 | 5,553 | 5,421 |
| Sentry events | 6,909 | 10,460 | 4,951 |
| Sentry references | 5,756 | 5,503 | 4,808 |
| PagerDuty fields | 5,320 | 5,107 | 4,300 |
| Supabase migrations | 5,282 | 5,009 | 4,385 |
| Vercel flags | 4,924 | 4,528 | 4,562 |
| Vercel subscriptions | 6,136 | 5,837 | 8,302 |

For Vercel subscriptions, the calculated arm used **35.30% more tokens than individual observations** and **42.23% more than the batch**. For Vercel flags, it used **0.75% more than the batch**. These outcomes, the distractor calls and the exact-answer failures remain part of the comparison; the aggregate saving is not a benefit for every pilot or evidence of general superiority.

## Offline reproduction and CI boundary

From an installed checkout in `packages/runtime`, verify the committed receipt without running a model:

```sh
node --import tsx test/utility/eight/check.mjs ../../evidence/agent-utility/models/eight.jsonl
corepack pnpm exec vitest run test/utility/eight/ test/utility/compare-sentry.test.ts
```

The verifier replays recorded tool inputs through the in-memory MCP client and checks model/provider metadata, zero reported price, task order, calls, selected-source coverage, answer grading and usage arithmetic. The receipt regression checks its exact bytes and replays all 48 retained trials. Neither command contacts OpenRouter or a live provider, requires credentials, or generates another answer.

[Foundation 49052946801](https://github.com/gustavomhss/hugr_mcp/actions/runs/49052946801) passed 20 Linux jobs on the tree associated with PR #60 head `abec82c0b6e76b8a155cff60310ba20d598a20a2`. The original PR report states that it ran while the eight-pilot inference was proceeding. **That head did not contain `models/eight.jsonl`**: the completed eight-pilot receipt was retained in the PR body. Its 923 runtime tests and 13 receipt checks therefore do not establish CI verification of this subsequently committed eight-pilot artifact. The earlier Sentry receipt and its acceptance remain separate.

This closeout versions the exact recovered receipt and adds its offline regression. The final integration receipt in [PR #60](https://github.com/gustavomhss/hugr_mcp/pull/60) records the Linux outcome for that versioned artifact separately from its earlier CI. No new inference, task, answer key, grading rule, provider request, runtime registration or model campaign is introduced by closing the evidence gap.

## Interpretation limits and historical runner

The eight pilots were selected for prior call savings, with one attempt per arm on each of 16 synthetic cases. Scenario authors also wrote the literal keys. The host had already selected observations, IDs, pages and cursors; their acquisition and preparation costs are outside the measurement. Calculation and presentation are measured together: the calculated answer is shown to the model while complete evidence stays local. A client forwarding that evidence too may have different token costs. Hosted weights and caching can change. Timings include waiting for other lanes and are unsuitable for latency comparisons. This sample establishes neither live-provider behavior nor utility for the 108 production tools or the later PagerDuty grouping observation contract.

Replay acceptance is limited to the retained receipts: all 48 eight-pilot and 18 Sentry trials end with `stop: answer`. It does not cover `call_limit`. A separate offline probe requested six tool calls in one turn; the recorder executed and retained five, then stopped at the limit without retaining the sixth request that triggered it. The current format therefore omits that limit event, and replay rejects when it attempts an unrecorded next turn. This limitation does not change the retained results; no missing call is invented and no broader replay guarantee is claimed.

The historical runner is retained for separately selected inference work, not required to verify this receipt. It uses `OPENROUTER_API_KEY` and a new output directory, sends synthetic questions, schemas and conversation history to the free Muse Ember 1.1 route, and pins Meta with zero price caps. The eight lanes share a paced request queue. It records HTTP 429 events separately and limits retries to two per throttled request. Partial progress stays separate from a complete receipt.

```sh
node --import tsx test/utility/eight/run.mjs /tmp/new-eight-run
```

Any later comparison must retain its own complete attempts and applicable source/selection costs. It must not relabel this already known sample as a fresh holdout or convert the unmet 20% saving into a pass by excluding failures.
