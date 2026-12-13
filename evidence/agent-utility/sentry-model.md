# Muse Ember on a selected Sentry event sample

Across six synthetic cases, the calculated answer used fewer total tokens than either alternative in every case. It saved **39.95% against individual detail calls** and **12.65% against a single batch of normalized observations**. The batch already eliminated most of the extra calls. The advantage over the batch fell short of the proposed 20% token target. There is no general claim for the other pilots.

| Model input from tools | Solved | MCP calls | Model turns | Scripted reads | Input | Output | Total | Cached input | Reasoning within output |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Issue and sample, then individual events | 6/6 | 18 | 17 | 23 | 21,820 | 4,496 | 26,316 | 14,912 | 3,029 |
| Normalized evidence in one batch | 5/6 | 6 | 12 | 23 | 13,400 | 4,692 | 18,092 | 9,456 | 3,774 |
| Calculated answer with evidence retained by host | 6/6 | 6 | 12 | 23 | 12,556 | 3,247 | 15,803 | 10,224 | 2,463 |

All paths reached the required observations in all cases. The totals include the full prompt, function schemas, repeated history, tool replies and every completion, including reasoning. Cached tokens are included once in the input. The 41 model replies reported zero cost. Timing includes pacing. No latency or price advantage is inferred.

| Case | Individual tokens | Batch tokens | Calculated tokens |
| --- | ---: | ---: | ---: |
| Two exception entries among three events | 4,736 | 2,945 | 2,578 |
| One missing entries array | 4,592 | 2,952 | 2,614 |
| Wrong project | 2,846 | 3,311 | 2,596 |
| Wrong issue on second event | 4,935 | 3,017 | 2,699 |
| Event exactly at excluded end | 4,448 | 2,870 | 2,717 |
| Timeout on first detail | 4,759 | 2,997 | 2,599 |

## What failed

On the wrong project the batch response recognized the scope mismatch but put `details:unknown` into all three count and gap fields. The exact format failed. This is a formatting miss under the frozen rubric. In the five pairs solved by both grouped paths the composite used 13,207 tokens versus 14,781 for the batch, a 10.65% reduction.

On the wrong issue the model requested three event positions together. The fixture stopped after the mismatched second event and rejected the last call before any further source read. That extra call is included. In the timeout case the other positions were still read. None of these answers were replaced.

## Boundaries

[Commit b799842](https://github.com/gustavomhss/hugr_mcp/commit/b799842a39273612fa727c28df684b6da1ff6001) fixed the [tasks](../../packages/runtime/test/utility/sentry-tasks.ts) and [runner](../../packages/runtime/test/utility/sentry-model.mjs) before inference. The model received one English question per case, one unrelated tool, and the available functions. All six permutations of path order were used once. The same six [fixtures](../../packages/runtime/test/utility/acquisition/sentry.ts) were already known from the [SDK comparison](split-delivery.md). This pilot was chosen because of its strong observed call savings. One pass on a selected sample is exploratory.

Each path fetches a synthetic ordered list for the requested prefix and the parent issue. Creating the list and selecting the policy are outside the measurement. Individual calls can request positions together after the issue lookup. Both grouped paths have identical function names and schemas. They use the same existing adapter. The batch passes its normalized evidence to the model. The composite passes the calculated text alone, retaining the complete structured evidence locally. The experiment measures calculation and this presentation together. A client forwarding both fields could see different token costs.

The [saved attempts](models/sentry.jsonl) contain arguments, answer text, usage and route metadata. No credentials or reasoning text are recorded. The [offline verifier](../../packages/runtime/test/utility/compare-sentry.ts) replays the recorded calls through the SDK, checks coverage and grading, and sums reported counts. It cannot independently authenticate provider usage. The free Muse Ember 1.1 route was pinned to Meta through OpenRouter with zero prompt and completion price caps, temperature zero, seed 42, low reasoning effort and 2,048 output tokens per turn. Hosted weights and caching can change. The Sentry data were simulated. This work does not enable live collection or change any shipped tool.

## Reproduce

From `packages/runtime` in an installed checkout, verify the archived data without network access.

```sh
pnpm exec vitest run test/utility/{sentry-tasks,compare-sentry,muse}.test.ts
```

For optional new inference, set `OPENROUTER_API_KEY` in the environment and choose a fresh output directory. The runner sends the synthetic questions, function schemas and tool conversation to OpenRouter. Keep any partial run separate.

```sh
node --import tsx test/utility/sentry-model.mjs /tmp/new-sentry-run
```
