# Operator view for scoped read pilots

An operator should never have to infer routing from an alias failure. The [experimental client](../../packages/runtime/test/utility/operator-view.ts) derives the displayed result from a trusted in-memory MCP call. The model can choose a tool and propose arguments. Its final prose cannot supply an observation or overwrite the display. Ordinary third-party clients that show model text alone remain outside this protection. The production registry and provider credentials are untouched.

## Run without inference

From a source checkout with frozen development dependencies installed, run the following commands.

```sh
cd packages/runtime
node --import tsx test/utility/operator.mjs --verified
node --import tsx test/utility/operator.mjs > original.jsonl
cmp original.jsonl ../../evidence/agent-utility/operator.jsonl
```

The first command displays the eight [earlier examples](paired-delivery.md) and eight [additional synthetic batches](../../packages/runtime/test/utility/operator-cases.ts) with known arguments. The default command preserves the earlier raw reports, including the null batch answer.

When tests fail and the alias lookup times out, the view shows `BLOCK/unavailable`. A successful lint check alone cannot establish the required tests passed. With that missing check and the same timeout, the view shows `UNKNOWN/unavailable`. Neither case identifies a serving deployment. The stage state retains the cause of the missing route.

## Evidence boundary

- Bind one view to one expected tool, host policy and request. Ignore unrelated calls. Never combine evidence from separate invocations. A wrong target, conflicting reports, a failed refresh, an error without a later successful call or missing structured data withhold the display. A withheld view has no answer.
- For a raw deployment batch, [validate the observations again](../../packages/vercel/src/tools/tl_check_gated_promotion/collect.ts), including production deployment, project, branch and observed hostname. Reuse the collector's required-check and verdict rules. An absent check, duplicate identifier or incomplete list cannot grant a pass. A verified blocker remains a blocker during an alias outage. Only a matching alias observation can establish selected or other.
- For composite results, require the scoped local collector, check consistency with its structured evidence and suppress unsupported states. The composite supplies a derived route rather than the underlying alias record. The client therefore trusts that collector's identity checks. This is not a verifier for arbitrary MCP servers.
- Raw model answers and individual tool reports remain separate. No extra lookup or model request repairs a missing tool call. [Regression tests](../../packages/runtime/test/utility/operator-view.test.ts) replay the two original batch errors through scripted responses, including the claim that another deployment was serving during a timeout.

## Optional model run

Use the same loopback Ollama setup as the [paired trial](paired-delivery.md). The eight new batch tasks vary check completeness, availability, check outcome, routing identity and alias failure, with four questions in Portuguese and four in English. Each language uses one repeated template. This experiment measures display correctness alongside the original exact model score on the same calls. It cannot establish a language effect, live provider reliability or token savings.

```sh
cd packages/runtime
node --import tsx test/utility/local-model.mjs qwen3:4b-instruct --operator > operator-run.jsonl
node --import tsx test/utility/summarize-model.mjs operator-run.jsonl
```

The tool receives no scenario key. The view receives only the expected request, actual tool name, actual arguments and MCP result. The answer key is used for grading after projection. A displayed answer requires complete reader coverage to score. Count withheld views and wrong displays separately. Keep attempts with errors, no calls, truncation or timeout. One wrong approval or unsupported serving relationship blocks promotion.

[Three-model comparison](operator-models.md) includes both tool result presentations, frozen per-attempt receipts and a separate protocol diagnostic.
