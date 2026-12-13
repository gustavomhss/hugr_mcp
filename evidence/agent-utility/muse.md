# Muse Ember 1.1 through OpenRouter

See the [multi-step benchmark](workflows.md) for separate calls, raw batches and composite tools.

The model answered the same seven of eight synthetic operator questions correctly in both conditions with a 2,048-token response limit. The verified MCP client displayed all 16 correct results. The [local model comparison](operator-models.md) is a separate experiment.

| Tool text | Answer and evidence | MCP calls | Fixture reads | Input | Output | Of which reasoning | Total |
|---|---:|---:|---:|---:|---:|---:|---:|
| [Raw observations](models/muse-raw.jsonl) | 7/8 | 8 | 24 | 15,411 | 3,346 | 2,445 | 18,757 |
| [Verified summary](models/muse-summary.jsonl) | 7/8 | 8 | 24 | 14,980 | 4,137 | 3,236 | 19,117 |

**One error reversed the token result.** Across seven shared successes the summary saved 612 tokens (16,335 to 15,723, down 3.7%). Including the miss it used 360 more (up 1.9%). All 48 inference responses across both budgets reported zero cost.

In `ready_elsewhere`, the checks on d1 passed and the verified alias pointed to d7. The frozen policy treats the checks and the destination separately. `PASS/other` means the checks passed and a different deployment owns the alias. It does not confirm that d1 serves traffic. The prompt leaves room to interpret “verified routing” as requiring d1 itself. Muse answered `UNKNOWN/other` twice, even when the verified summary explicitly contained `PASS/other`. The miss cost 2,422 tokens with raw data and 3,394 with the summary.

Display both verified fields directly. Keep the model's explanation separate. Future prompt experiments should explicitly distinguish routing identity from routing to the selected deployment, retaining this original case and score.

## Method and limits

The [free Muse Ember 1.1 route](https://openrouter.ai/meta/muse-ember-1.1:free) was called from macOS through OpenRouter. Only the frozen synthetic [deployment questions](../../packages/runtime/test/utility/operator-cases.ts), instructions, function schemas and session messages went to the model. The official MCP SDK used local in-memory fixtures throughout. There were no Vercel requests. An operator still has to supply the project, branch, identifiers and check policy.

The endpoint rejected disabled reasoning with HTTP 400 before inference on two startup attempts. Both measured runs requested low reasoning effort, temperature 0 and seed 42. The [128-token raw](models/muse-128-raw.jsonl) and [128-token summary](models/muse-128-summary.jsonl) runs each stopped eight times with `length`. Every response reported 126 reasoning tokens. No call reached MCP, so the presentations never differed. The 2,048-token follow-up changed only the per-response cap. Each condition ran once, raw first. No failed answer was replaced.

The [adapter](../../packages/runtime/test/utility/muse.ts) passes only native calls into the same bounded evaluator, preserves tool call IDs and tracks the reported provider, cost and reasoning token count. The [runner](../../packages/runtime/test/utility/muse-model.mjs) requests a single free model with zero prompt and completion price caps. The client computes the summary locally using the existing [projection](../../packages/runtime/test/utility/operator.ts). The original observations remain available. Logs omit credentials and reasoning content.

The hosted model has no pinned weight digest. OpenRouter routed requests to Meta and Google. Caching, backend differences, run order and the small sample limit inference. Total tokens already include reasoning. Elapsed times include request pacing. Do not pool token counts or directly rank latency against the local Ollama runs.

## Reproduction

With the frozen development dependencies installed, set `OPENROUTER_API_KEY` in the environment for the optional remote test only. Each command requires a new output directory. A quota or transport error leaves partial files which the comparator rejects. No network access or key is needed to verify saved receipts.

```sh
cd packages/runtime
node --import tsx --test test/utility/compare-operator.test.mjs
node --import tsx test/utility/muse-model.mjs /tmp/muse-small 128
node --import tsx test/utility/muse-model.mjs /tmp/muse-wide 2048
for dir in /tmp/muse-small /tmp/muse-wide; do
  node --import tsx test/utility/compare-operator.mjs "$dir/muse-raw.jsonl" "$dir/muse-summary.jsonl"
done
```
