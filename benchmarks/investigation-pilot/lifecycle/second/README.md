# Model-authored JavaScript and Smart Queries on two new lifecycles

**Both completed settlement. Both missed the pipeline review.** Each model path returned a syntactically valid artifact for every stage. Only half of the reports were correct. Checking the action alone would have given both paths 90%.

[Frozen study](https://github.com/gustavomhss/hugr_mcp/commit/9e9dc08a670e53edab74fa6afae6f7962b38873c) · [Protocol](PROTOCOL.md) · [Raw-data oracle](oracle.mjs) · [Independent controls](controls.mjs) · [Calls and artifacts](sessions/) · [Scores](scores.json)

| Meta Muse Ember 1.1 free | Exact stages | Action alone | Hidden inputs | Verified swaps | Complete cycles |
| --- | ---: | ---: | ---: | ---: | ---: |
| HuGR | 5/10 | 9/10 | 40/50 | 1/2 | 1/2 |
| JavaScript | 5/10 | 9/10 | 40/50 | 1/2 | 1/2 |

## Where the answers diverged from the evidence

**Pipeline.** Both [the query](sessions/hugr-pipeline-create.json) and [the script](sessions/js-pipeline-create.json) required per-job identity verification. The question asked for comparable aggregate ledgers. A ledger can balance at the aggregate level while individual jobs remain unverified. The model introduced an extra filter, `identityCheck == "checked"`, which excluded every worker. The first HuGR declaration also joined global metadata such as scope and project in place of row identifiers. These were explicit keys. They passed type checks and stayed unchanged by inference.

The false zero survived all five stages. On [reuse](sessions/hugr-pipeline-reuse.json) the right answer was **six rows, four workers and 211 seconds**, exactly the review threshold. Both paths answered monitor. The hidden boundary and expansion cases failed on every stage. The other 15 pipeline checks expected empty or withheld reports. Swapping GitHub for Vercel preserved both artifacts, but empty results could not verify row attribution. Neither path earned swap credit here.

**Settlement.** Each path returned ten rows across four exact-second batches on every stage. Counting a balance gap once per batch gave 151, 188, 176, 176 and 188 centavos. Both correctly switched the terminal failure measurement from Mercado Pago to Stripe with the same saved artifacts. Both passed all 25 hidden checks including withholding above twelve combinations.

## Token use

| Path | Creation | Rule and output edits | Answers | Total | Summed request seconds |
| --- | ---: | ---: | ---: | ---: | ---: |
| HuGR | 12,491 | 16,713 | 7,276 | 36,480 | 114.6 |
| JavaScript | 8,235 | 16,169 | 7,278 | 31,682 | 75.2 |

| Settlement only | Create | Refresh | Change rule | Switch provider | Change output | Total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| HuGR | 8,364 | 1,090 | 4,722 | 956 | 5,196 | 20,328 |
| JavaScript | 4,621 | 1,060 | 4,788 | 956 | 4,978 | 16,403 |

HuGR used 23.9% more tokens on the fully matched lifecycle. The first [settlement attempt](sessions/hugr-settlement-create.json) put `join` inside `output` and required a repair. Creation accounts for 3,743 of the 3,925 extra tokens. The two locked runs used only the final-answer request.

The study used fresh contexts, synthetic adapters and known saved artifacts. The public starter was available to the query author. No cross-domain relationships were configured in the trial. A separate offline test checks that supplying an explicit operator relationship makes omitted keys inferable and produces the same pin. Grouped diagnostics and inference also have focused tests. The observed correction involved only a single structural error. This sample cannot tell how often either feature helps. The [earlier problems](../README.md) differ from these two, so their scores cannot measure the effect of the patch.

## Reproduce

With a development install from the lockfile, run the offline checks from the repository root.

```sh
cd packages/runtime
base=../../benchmarks/investigation-pilot/lifecycle
node --import tsx --test "$base/second/replay.test.mjs"
node "$base/metrics.mjs" --second
```

For a new model sample, configure OPENROUTER_API_KEY outside the checkout. Use a unique directory. Each invocation below uses the same frozen contracts. Append `--resume` to the first Node command only to continue an interrupted sample.

```sh
out=$(mktemp -d)
node --import tsx "$base/run.mjs" "$out/sessions" --second
node --import tsx "$base/evaluate.mjs" "$out/sessions" --second > "$out/scores.json"
```
