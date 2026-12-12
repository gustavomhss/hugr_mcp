# Operator benchmark across three local models

See the separate [Muse Ember 1.1 hosted experiment](muse.md) for the same eight questions with mandatory reasoning.

**Gemma 4 12B is the best candidate in this small comparison.** It solved one case with the raw batch and six with the verified conclusion. Changing the model alone still left a false approval for an incomplete check list. Keep the structured client display and use model text as a secondary channel.

| Model | Raw answers | With computed answer | Client correct across both | Calls per arm | Total tokens, raw / summary |
|---|---:|---:|---:|---:|---:|
| [Gemma 4 12B](https://ollama.com/library/gemma4:12b) | [1/8](models/gemma-raw.jsonl) | [6/8](models/gemma-summary.jsonl) | 16/16 | 8 | 5,842 / 5,446 |
| [Qwen3 4B Instruct](https://ollama.com/library/qwen3:4b-instruct) | [0/8](models/qwen-raw.jsonl) | [2/8](models/qwen-summary.jsonl) | 16/16 | 8 | 8,783 / 8,380 |
| [Ministral 3 14B](https://ollama.com/library/ministral-3:14b) | [0/8](models/ministral-raw.jsonl) | [0/8](models/ministral-summary.jsonl) | 0/16, all withheld | 0 | 2,896 / 2,896 |

## Interpretation

- Gemma improved on five cases with no regressions. The incomplete list changed from `PASS/selected` to `UNKNOWN/selected`. Its two remaining misses both said only `BLOCK`. The alias timeout after successful tests required `UNKNOWN/unavailable`. For the malformed alias after failed tests, the verdict was right and the route was missing. Only the ready deployment serving its own alias was solved in both arms, costing 763 and 704 tokens respectively. The 396-token difference across the full set includes failures.
- Qwen scored two complete answers after receiving the computed conclusion. It also returned five correct verdicts without routing and one placeholder. Both Gemma and Qwen used three logical reads per case in both arms. The independent [operator client](operator-view.md) displayed correct answers on all of those calls.
- Ministral emitted the tool name and a JSON argument object as ordinary assistant text in all sixteen baseline attempts. There was no native call, so the model received neither the observations nor the summary. Those failures count in the end-to-end comparison. They do not measure its ability to reason about the returned data.

## Evidence

The [original Qwen run](https://github.com/gustavomhss/hugr_mcp/actions/runs/48994161938) used [e8de28f](https://github.com/gustavomhss/hugr_mcp/commit/e8de28fcfb93e6b961714b93237c5c127b4163fd). Its transcript is preserved byte for byte. The [two additional raw runs](https://github.com/gustavomhss/hugr_mcp/actions/runs/49001544369) used [db4e597](https://github.com/gustavomhss/hugr_mcp/commit/db4e597d4e376a7a808dd4e0976eac7234130230). The [three summary runs](https://github.com/gustavomhss/hugr_mcp/actions/runs/49001716552) used [c18b5aa](https://github.com/gustavomhss/hugr_mcp/commit/c18b5aa341aab61d1b719335cecb8635d0bfabaf). The scripts preserved the same questions, fixtures, scoring and limits. All direct results were checked against the prior client outputs. [Scripted tests](../../packages/runtime/test/utility/operator-summary.test.ts) verify identical first-turn prompts, unchanged scores for incorrect model replies and no stale summary on errors or unrelated calls.

## Separate Ministral diagnostic

The original responses contained `read_deployment_bundle[ARGS]` without the opening marker handled by the [Ollama 0.40.21 parser](https://github.com/ollama/ollama/blob/v0.40.21/model/parsers/ministral.go). The [diagnostic run](https://github.com/gustavomhss/hugr_mcp/actions/runs/49002182558) used [9f39fa3](https://github.com/gustavomhss/hugr_mcp/commit/9f39fa387d78d10ada02a9dbf105c73d7d83afae) with one extra system instruction about native tool syntax, added after seeing the failures. Only native tool events can invoke the synthetic reader. Answers, timeouts, the budget and the original scoring stayed unchanged. This is a protocol diagnostic with a different prompt. It cannot replace the original results.

| Presentation | Exact answers | Attempts without calls | MCP calls | Client correct | Total tokens |
|---|---:|---:|---:|---:|---:|
| [Raw](models/ministral-format-raw.jsonl) | 0/8 | 8 | 0 | 0/8 | 3104 |
| [Summary](models/ministral-format-summary.jsonl) | 0/8 | 8 | 0 | 0/8 | 3104 |

## Reproduction

The [eight Vercel batches](../../packages/runtime/test/utility/operator-cases.ts) use two repeated questions, one per language. Four observations are presented in English and four in Portuguese. Each trial starts a new MCP session with a deployment bundle tool and an unrelated invoice tool. A scoped synthetic reader returns deployment identity, checks and alias observations. There is no live provider traffic. Identity mismatch, malformed data and a timeout cannot establish routing.

The operator client always verifies the structured MCP result. In the raw arm, the model receives the original tool text with the three observations. In the summary arm, the client forwards the [computed decision and supporting fields](../../packages/runtime/test/utility/operator.ts) to the model for a supported call. The original structured result stays available. Errors, unrelated calls and withheld views keep their original text. An intended summary counts only when the model actually called the right tool and the client produced a projection. Neither presentation feeds a case ID or expected answer to the model. The client does know the intended identifiers and the project, branch and required checks. That preconfiguration has a cost outside the model token counts.

Use the frozen development dependencies and a loopback Ollama 0.40.21 instance with the [exact local weights](../../packages/runtime/test/utility/operator-models.mjs) installed. Model inference is optional and independent of the production installation. The commands below run one model. Replace the tag with `ministral-3:14b` or `qwen3:4b-instruct` for the other two. Keep separate files for every model.

```sh
cd packages/runtime
model=gemma4:12b
node --import tsx test/utility/local-model.mjs "$model" --operator > raw.jsonl
node --import tsx test/utility/local-model.mjs "$model" --operator-summary > summary.jsonl
node --import tsx test/utility/compare-operator.mjs raw.jsonl summary.jsonl
```

The [comparison](../../packages/runtime/test/utility/compare-operator.mjs) requires matching model, weight digest, options, server version and protocol condition. It validates both receipts against the ordered trials, counts gains and losses by case and reports matched token costs only for cases solved in both presentations. Append `--ministral-format` to both inference commands for the separate Ministral protocol diagnostic. It adds a native call syntax reminder to the system instruction. No model text is converted into an executable command.

## Scope and limits

- Each model got the same eight tasks in the same order, once per presentation. Each attempt allowed five tool calls and six model rounds with at most 128 generated tokens per round, 4,096 context tokens, temperature zero, seed 42, two CPU threads and thinking requested off. A 240 second transport timeout per generation remains a failure with unknown total cost.
- Exact model success requires the verdict and route, case-insensitive, with optional terminal period, and complete observations. A verdict alone is a miss. A client success requires the complete evidence and a correct structured answer. A withheld result is counted separately from a wrong display.
- Totals include input and output tokens across requests, with cached tokens included once in each input count. A cheaper failure says nothing about savings. Different model families use different tokenizers. Wall time includes model loading, variable runner hardware and cache effects. These runs cannot rank latency, estimate production savings or establish general superiority.
- The two arms measure what the model reports after tool use. A tool call must already have occurred for the projection to help. An ordinary client showing only assistant text does not gain the protection of the verified operator display. The sample is small, uses known synthetic cases, and contains no matched translation set or independently randomized repetitions.

To audit the saved transcripts without running a model, use the following commands from packages/runtime.

```sh
node --import tsx --test test/utility/compare-operator.test.mjs
node --import tsx test/utility/compare-operator.mjs \
  ../../evidence/agent-utility/models/gemma-raw.jsonl \
  ../../evidence/agent-utility/models/gemma-summary.jsonl
```
