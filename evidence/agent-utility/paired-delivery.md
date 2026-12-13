# Does the finding reach the operator?

These are isolated read pilots. The in-memory MCP client uses synthetic provider observations. The published registry, imported handlers and offline contracts remain unchanged.

## Direct use

With development dependencies installed, run the following from the repository root. The operator demo supplies the service name or deployment and hostname without a model. No network or provider accounts are involved.

```sh
cd packages/runtime
node --import tsx test/utility/operator.mjs
```

[All eight MCP results](operator.jsonl) include the observations that support each conclusion. The [delivery adapter](../../packages/runtime/test/utility/delivery.ts) receives an injected reader and a validated policy. It has no access to a trial ID, prompt or answer key. The MCP text and structured result carry the same finding. A client can render the structured result directly, even if a model later contradicts it.

| Observation | Direct answer | Decisive evidence |
|---|---|---|
| Long grouping window | `time:720` | Matched service and setting, time strategy, 720 seconds |
| Successful required check | `PASS/selected` | Ready production deployment, tests passed, alias matches |
| Failed required check | `BLOCK/selected` | Tests failed even though the alias matches |
| Setting detail timed out | `detail_unavailable` | Setting reference present, detail timed out |
| Short grouping window | `time:90` | Matched service and setting, time strategy, 90 seconds |
| Only an unrelated check passed | `UNKNOWN/other` | Required tests missing, alias serves another deployment |
| Alias timed out after failed tests | No batch verdict | Deployment and failed check retained |
| Alias timed out with only lint present | No batch verdict | Deployment and check list retained |

Each case needed one MCP call and three logical reads. All six composite results matched the operator key with the correct arguments. Both raw batches returned useful partial evidence. A batch leaves interpretation to its consumer. These numbers describe deterministic execution only.

## What changed

- PagerDuty exposes the matched time window and distinguishes absence from an unavailable list or detail. A missing time value, non-time strategy, ambiguous service or incomplete list cannot produce a time answer.
- Vercel requires the host to supply the project, branch and required check names up front. The deployment ID and alias remain per-call inputs. The fixture policy is p1, main and tests. Its setup cost belongs in any deployment comparison. Policy changes require a new pilot. Invalid arguments report only declared fields and fixed error categories. Unknown keys and supplied values stay out of validation errors.
- A batch validates production deployment identity before requesting checks or alias. Mismatches stop the batch. Once the identity is known, either remaining read can fail without discarding the other. Only validated fields survive. The composite can withhold an answer while retaining individual check outcomes and routing failure. An alias error alone never proves another deployment is serving.
- [Tests](../../packages/runtime/test/utility/delivery.test.ts) include the seven original composite examples, six additional examples, wrong identity, policy overrides, malformed observations, withheld answers and cancellation. The [evaluator tests](../../packages/runtime/test/utility/model-run.test.ts) keep a wrong final answer wrong even after a correct tool report.

## Matched local model experiment

The [matrix](../../packages/runtime/test/utility/paired.ts) fixes eight pairs, alternating which version runs first. It varies window lengths, detail failure, alias targets, check contents and batch failure. Questions reuse the previous templates. Batch questions also allow an unavailable route. Each pair uses identical observations, user prompt, system instruction, invoice distractor, budgets and scoring. There is one attempt per arm. The original arm uses the earlier descriptors, validation and batch exception behavior. The revised arm combines several changes, so this comparison cannot isolate the effect of any one change.

Run on loopback with [Qwen3 4B Instruct](https://ollama.com/library/qwen3:4b-instruct) already installed. See [local setup](local-model.md) for limits and port configuration. The CLI checks model metadata before running and records the digest. No model is installed by the script or required in CI.

```sh
cd packages/runtime
node --import tsx test/utility/local-model.mjs qwen3:4b-instruct --paired > paired.jsonl
node --import tsx test/utility/summarize-model.mjs paired.jsonl
```

The earlier scoring rule still counts exact responses plus all required reader observations as solved. A throwing batch can reach all three reads and return only an error. The extra supported count also requires a successful relevant tool result. The direct count records a correct structured composite answer during model-selected calls, with complete reads and no conflicting answers. A no-call attempt gets no direct credit. These are separate from the operator demo with known arguments. A receipt includes the final model text, counts, error categories and returned answer or stage states. It omits raw arguments and intermediate reasoning.

A single sweep with repeated questions and a shared inference cache cannot support promotion, latency claims or general token savings. The [utility criteria](../../docs/agent-utility.md) remain open.

## Model selection and the incomplete first run

The local [generic 4B tag](https://ollama.com/library/qwen3:4b) resolved to digest `359d7dd4bcda` with `general.finetune=Thinking`, version 2507. The request specified `think: false`. That flag alone cannot establish which weights ran. [The partial transcript](qwen3-4b-thinking.partial.jsonl) preserves the four recorded attempts before stopping for the variant mismatch. Three reached 128 generated tokens and the fourth timed out after 240 seconds under heavy host load. None called a tool. The process was stopped at the pair boundary and the next HTTP request was cancelled during setup. There is no complete sweep for this tag. The summarizer rejects the partial file. No row from it belongs in the Instruct comparison.

Use the explicit Instruct tag for the complete comparison. The matrix, policy, descriptions, scoring, limits and order were frozen before inference. Only the model selection and metadata check in the inference entrypoint changed between runs. The first two pairs were already exercised during model selection. The remaining six pairs had no earlier completed inference. The questions reuse templates and are unsuitable as an independent generalization test.

The [operator view experiment](operator-view.md) checks what a client can display from the structured result independently of model prose.
