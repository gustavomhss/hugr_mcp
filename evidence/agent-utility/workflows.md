# Muse Ember on multi-step MCP work

See the [held-out comparison](holdout.md) for twelve additional questions and the two observed model errors.

The clearest benefit came from resolving dependent IDs inside one PagerDuty tool. On the Vercel tasks, a single batch already captured most of the gain. All 100 attempts returned the expected answer with the required observations. These are five repetitions of eight questions across the available paths, using simulated provider reads.

| Domain | Path | Solved | MCP calls | Model turns | Logical reads | Input | Output | Total tokens |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| PagerDuty | Separate | 20/20 | 50 | 70 | 50 | 69,765 | 5,645 | 75,410 |
| PagerDuty | Composite | 20/20 | 20 | 40 | 50 | 32,095 | 6,785 | 38,880 |
| Vercel | Separate | 20/20 | 65 | 45 | 65 | 51,855 | 12,076 | 63,931 |
| Vercel | Batch | 20/20 | 20 | 40 | 60 | 38,415 | 7,845 | 46,260 |
| Vercel | Composite | 20/20 | 20 | 40 | 60 | 36,890 | 6,140 | 43,030 |

- **PagerDuty.** The composite saved 48.4% of task tokens. It took 40 model turns instead of 70 for the same 50 logical reads. Finding an empty list, a failed list and a missing detail produced three distinct answers.
- **Vercel.** The composite saved 32.7% versus separate calls. On d83, the separate alias request returned `not_found` before the model corrected it. All retries are included. Across the 15 pairs without extra calls, the saving was 24.0% (42,606 to 32,375 tokens). This subset is a sensitivity check.
- **Batch control.** The Vercel composite saved 7.0% versus the batch with the same number of turns and reads. The data support bundling. They do not show a large extra token benefit from computing the verdict once data are bundled.

Keep testing the PagerDuty composite and use the Vercel batch as the minimum comparison for further work. The provisional 20% token target was met against separate calls only. The product registry and provider permissions remain unchanged.

The 235 successful model responses reported zero cost. Inspect the individual runs at [pass 1](models/workflows-1.jsonl) · [pass 2](models/workflows-2.jsonl) · [pass 3](models/workflows-3.jsonl) · [pass 4](models/workflows-4.jsonl) · [pass 5](models/workflows-5.jsonl).

## What the comparison measures

The [frozen scenarios](../../packages/runtime/test/utility/workflows.ts) introduce four services and four production deployments. Each question has the same prompt and observations on every path. Only the available tools change. Two questions per domain are in Portuguese and two in English. The distractor invoice tool is present throughout.

| Domain | Question | Required result |
|---|---|---|
| PagerDuty | Payments, time grouping | `time:420` |
| PagerDuty | Shipping, list times out | `list_unavailable` |
| PagerDuty | Catalog, complete empty list | `absent` |
| PagerDuty | Billing, detail fails | `detail_unavailable` |
| Vercel | d83, successful checks and alias pointing elsewhere | `PASS/other` |
| Vercel | d21, incomplete checks and selected alias | `UNKNOWN/selected` |
| Vercel | d12, failed check and alias pointing elsewhere | `BLOCK/other` |
| Vercel | d70, successful checks and selected alias | `PASS/selected` |

- **Separate calls.** PagerDuty needs the service ID before listing settings, then the setting ID to fetch a detail if one exists. Vercel can request deployment, checks and alias together in a single model turn. The in-memory client executes those tool requests sequentially.
- **Batch.** Vercel returns scoped observations together. The model must still interpret them. The PagerDuty fixture has dependent reads and no equivalent batch control.
- **Composite.** The existing pilots resolve the same data and compute the answer. The agent still chooses the tool and returns the final text. For Vercel both grouped paths have a preconfigured project, branch and check policy. The question gives the same information to the individual tools' caller. Configuration and maintenance costs are outside these measurements.

The Vercel prompt explicitly separates confirming the destination from confirming that the selected deployment is live. This addresses ambiguity in the [prior prompt](muse.md). The old miss stays recorded. This run changes both the tasks and the provider selection, so a difference from the earlier score cannot be attributed solely to wording.

## Measurement boundaries

Real [Muse Ember 1.1](https://openrouter.ai/meta/muse-ember-1.1:free) inference used OpenRouter with Meta as the sole provider, free model and zero price caps, low reasoning effort, seed 42, temperature zero and 2,048 output tokens per response. Two automatic-routing starts returned HTTP 429 before the first scored task. The second reported temporary upstream throttling at Google. Neither yielded a scored row. No model answer was replaced. The runner records and bounds retries for explicit upstream HTTP 429 responses.

The case list and answers were frozen in [6427a75](https://github.com/gustavomhss/hugr_mcp/commit/6427a750c4b774424528b291665c68c964ab612f) before inference. The first pass interleaved domains. Subsequent passes shuffled question groups and rotated catalog order. All five use identical task definitions. This is eight distinct questions repeated five times with new MCP sessions. Repetitions with the same seed and cache reuse do not provide 100 independent examples. Hosted weights are unpinned.

Each answer must match the frozen key and reach all required observations. PagerDuty IDs must be acquired in separate turns. Token counts sum every model response and its full input, including cached tokens. Output already includes reasoning. Each model turn includes the available tool schemas. Elapsed time includes request pacing and local load. No claim about production latency or upstream savings follows. The fixtures make logical reads against synthetic data. They do not connect to PagerDuty or Vercel. No pending design or live handler enters the runtime.

## Verify locally

With frozen dependencies installed, the receipt checks run without a model or any API credentials. The standard runtime test command includes them.

```sh
cd packages/runtime
pnpm run test:receipts
node --import tsx test/utility/compare-workflows.mjs ../../evidence/agent-utility/models/workflows-*.jsonl
```

To perform new inference, explicitly set `OPENROUTER_API_KEY` for the optional test process and choose a new output directory for each pass. The comparator requires exactly five complete passes in order. Retain partial results and transport errors separately.

```sh
out=$(mktemp -d)
for pass in 1 2 3 4 5; do
  node --import tsx test/utility/muse-model.mjs "$out/$pass" workflows "$pass" || exit 1
  sleep 4
done
node --import tsx test/utility/compare-workflows.mjs "$out"/*/workflows.jsonl
```
