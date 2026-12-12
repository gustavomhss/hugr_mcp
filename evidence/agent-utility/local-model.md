# Local model evaluation of read pilots

This opt-in benchmark asks a local model to choose tools, supply arguments and answer from synthetic observations. The production registry stays unchanged. The four PagerDuty and three Vercel cases reuse the operator keys in [the pilot comparison](read-pilots.md). They are known examples for diagnosis, with no holdout or promotion claim.

## Run

Start Ollama on loopback with a locally installed [Qwen3 0.6B](https://ollama.com/library/qwen3:0.6b) or [Qwen3 1.7B](https://ollama.com/library/qwen3:1.7b). The script contacts only the local server and never downloads a model. It uses the [chat API](https://docs.ollama.com/api/chat) with native tool calls and thinking disabled. The model is optional and is never loaded in product or CI. Run from the repository root with frozen development dependencies installed.

```sh
cd packages/runtime
node --import tsx test/utility/local-model.mjs qwen3:0.6b > run.jsonl
node --import tsx test/utility/summarize-model.mjs run.jsonl
```

Use a separate file for each run. Set HUGR_EVAL_PORT to change the loopback port. Verify the recorded digest before comparing results. The summary rejects incomplete runs, missing usage, wrong case order and incorrect token sums. A model request has a 240 s transport limit. A timed out attempt remains unsolved and makes the affected route's token totals unknown. The script preserves the usage of any earlier completed turns in that attempt. Other transport failures interrupt the run. Keep partial transcripts separately. If resuming after a recorded attempt, set HUGR_EVAL_COMPLETED to the number of attempts already recorded. Check the model digest and settings match before concatenating the original header, original rows and remaining rows. The summary requires all 17 attempts in order.

## What the model sees

Each task uses a fresh in-memory MCP server and client. A native function declaration carries each discovered tool's name, description and input schema. A fixed invoice lookup is available as a distractor in every catalog. Tool execution uses the actual local MCP dispatch. Only the synthetic reader can supply observations. The model receives no scenario name, expected answer or hidden routing hint.

- **PagerDuty.** The model starts with the service name Checkout. It can use three separate operations, or the grouping pilot. The single-read path must obtain the service ID before listing settings and obtain a setting ID before reading its detail. The cases cover a configured time window, successful empty list, list timeout and failed detail. The last two require different answers. There is no independent work to batch here.
- **Vercel.** The deployment, project, branch, alias and required check are given. The controls return raw observations individually or in one purpose-built batch. The pilot computes the check verdict and alias relationship. Three cases cover a successful, failed and missing check. The alias points to a different deployment in all three. A broader test needs both routing outcomes.

The [trial matrix](../../packages/runtime/test/utility/model-tasks.ts) rotates which route goes first across scenarios. Each route gets the same operator question within a task. Tool descriptions and argument requirements vary with the route. A repeated tool call counts again. Five executed calls and six model rounds are the maximum per attempt. Individual generations stop at 128 output tokens. The model can answer immediately without a tool. No implicit call or repair fills a missing step.

## Reading the numbers

- **Matches** counts the expected short answer after trimming whitespace, ignoring case and allowing one final period. A format mismatch remains a miss. The exact final text is retained for manual interpretation.
- **Complete** requires all relevant observations, including a known failure when that is the expected observation. Dependent IDs in separate calls must come from earlier turns. An input validation error or unrelated lookup cannot supply a missing observation.
- **Solved** requires both a match and complete evidence. It cannot establish whether the model reasoned from every observation. Count both unsupported answers and attempts without any calls.
- **Total tokens** sums prompt and generated counts on every model request, including repeated history and tool definitions. Cached prompt tokens are a subset of the input. Repeated requests can use the model server cache across otherwise independent conversations. Token totals measure the model interface. MCP wire bytes are a separate metric.
- **Calls** counts executed MCP calls. **Reads** counts synthetic provider lookups, including misses. All provider HTTP counts are zero. The elapsed time includes inference, discovery and execution, with possible model loading. A cheap failure provides no estimate of the cost of a correct result.

The [offline tests](../../packages/runtime/test/utility/model-run.test.ts) supply scripted model responses to check the evaluator, including the negative cases. The actual model results are separate. One sweep has 17 attempts per model. A confirmatory comparison still needs repeated, randomized matched trials, cache controls, held-out cases and the [utility gates](../../docs/agent-utility.md).

## First exploratory sweep

[Qwen3 0.6B, all 17 attempts](qwen3-0.6b.jsonl) used Ollama 0.40.21 on a busy Intel Mac. The runner used the tasks and scoring in [ac3a751](https://github.com/gustavomhss/hugr_mcp/commit/ac3a751b09d967ca276782b427db841b2277fe83). The first entrypoint selected 0.6B directly. The committed entrypoint also accepts a model name. Cached counts were recovered from the isolated server's sequential slot log after matching every prompt length. The capture excludes one neutral preflight. No model server logs, credentials or real provider records are required to inspect the results.

| Task and route | Solved | Complete evidence | No tool call | MCP calls | Reads | Total tokens |
|---|---:|---:|---:|---:|---:|---:|
| PagerDuty single | 0/4 | 0/4 | 4 | 0 | 0 | 1,740 |
| PagerDuty composite | 1/4 | 4/4 | 0 | 4 | 10 | 2,876 |
| Vercel single | 0/3 | 0/3 | 3 | 0 | 0 | 1,284 |
| Vercel batch | 0/3 | 0/3 | 3 | 0 | 0 | 1,038 |
| Vercel composite | 0/3 | 0/3 | 3 | 0 | 0 | 1,236 |

The model spent 8,174 tokens across 21 generations. Only the list timeout yielded the requested answer with supporting observations. The grouping composite supplied the complete evidence in every case. The model returned the correct number of seconds in tags for the configured case, missing the specified answer format. It invented a duration for an empty result and a duration for a failed detail read. It repeated the verdict placeholder in every Vercel case. No pair has two successful answers, so this sweep establishes no cost advantage per correct answer. Repeated prompts and seven synthetic cases do not characterize other models or production workflows.

Run the following command from packages/runtime to check the receipt.

```sh
node --import tsx test/utility/summarize-model.mjs ../../evidence/agent-utility/qwen3-0.6b.jsonl
```

## Second exploratory sweep

[Qwen3 1.7B, all 17 attempts](qwen3-1.7b.jsonl) used the same questions, catalog per route, model parameters and gates. Two requests timed out on the loaded Mac. Both remain in the denominator. The model server received 33 chat requests with 13,499 known tokens on 31 completed generations. The total including the interrupted requests is unknown.

| Task and route | Solved | Complete evidence | No tool call | MCP calls | Reads | Total tokens |
|---|---:|---:|---:|---:|---:|---:|
| PagerDuty single | 0/4 | 0/4 | 1 | 3 | 3 | Unknown |
| PagerDuty composite | 1/4 | 4/4 | 0 | 4 | 10 | 2,861 |
| Vercel single | 0/3 | 0/3 | 1 | 6 | 5 | Unknown |
| Vercel batch | 0/3 | 0/3 | 0 | 3 | 9 | 2,316 |
| Vercel composite | 0/3 | 0/3 | 0 | 3 | 0 | 2,817 |

The first interruption was the initial generation of the eighth attempt, the single-read detail failure. The initial client exited on timeout. That row was reconstructed from the fixed trial order, completed rows and the isolated server's failed request. No tool ran. Duration and usage are unknown. The client resumed at the ninth attempt after adding explicit timeout handling and cache accounting. The first eight attempts were never repeated. The ninth attempt also timed out before any tool call. Neither timeout proves an error in the model's decision. Every completed generation was matched in order against the server's prompt length. The two sweeps account for 54 requests plus one excluded preflight.

### What failed

- On the three completed PagerDuty single-read attempts the model tried to list settings without first resolving the name to an ID. The composite got the necessary evidence in all four cases. The model correctly returned the 300-second window. It invented a duration for the empty case, included the right failure label in a malformed time value for the timeout and reported zero seconds when the detail was unavailable.
- The Vercel composite rejected the arguments before reading anything in all three attempts. The records preserve tool names and error codes only. They cannot establish which field caused the rejection.
- The Vercel batch reached two of three observations each time. The alias lookup was the final failed read. The batch propagated a generic failure, and the model claimed the deployment was missing. With single reads it also chose the invoice distractor once. The deployment and check data alone cannot establish which deployment serves the alias.

### Product decision

Keep both pilots isolated. Do not infer token savings or rank the two model sizes. There are no pairs where both paths solved the same case. The strongest observed benefit is removing ID chaining in PagerDuty. A validated finding can still be lost during answer generation. The next comparison should expose the observed state directly to the operator, preserve the failed stage in a batch and distinguish wrong argument shape from wrong identifier without recording values. Freeze new cases before testing those changes. Include both alias outcomes and a stronger model.

[Direct operator delivery and paired comparison](paired-delivery.md) covers the revised pilots, partial batches and a separate 4B experiment.
