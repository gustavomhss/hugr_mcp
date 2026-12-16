# When do investigation results help an agent?

On the 15 initial cases, Muse Ember answered 13 correctly through each path. HuGR used 18% more tokens. In five larger follow-ups HuGR used 35% fewer tokens and the model finished two decisions it could not complete from the raw records within the response budget.

| Synthetic cases | MCP path | Correct | Total input + output tokens | Median elapsed |
| --- | --- | ---: | ---: | ---: |
| Initial | Raw | 13/15 | 38,547 | 7.207 s |
| Initial | HuGR | 13/15 | 45,658 | 6.427 s |
| Larger, exploratory | Raw | 3/5 | 25,768 | 10.306 s |
| Larger, exploratory | HuGR | 5/5 | 16,829 | 9.043 s |

On the two additional successes, the raw sessions hit the output limit while working through 120 signed entries and 32 overlapping impact intervals. Both paths succeeded on the other three larger cases. The 12-route comparison still cost more tokens through HuGR. Each session made one tool call. The strongest reason to try HuGR here is the work it does across many records within a bounded response budget. For small selections the extra explanation can be expensive.

## Method

These historical measurements predate the 2.0 executive summary. The current replay explicitly requests `{"detail":"evidence"}` for HuGR because the scoring key uses the detailed review. The raw source still takes `{}`. Use the original tag to reproduce the historical prompts.

The [cases and literal keys](cases.mjs) test signed revenue changes, traffic-adjusted release error exposure, confirmed impact durations, cost scenarios and payment retries. Both paths start the official MCP SDK client in a fresh directory. Each gets the same authorized synthetic case, the same question and the same permission to read it. [Raw MCP](raw.mjs) returns the full case in one call. HuGR exposes one investigation from the candidate archive. The raw server incurs no pagination penalty. Neither path fetches a live provider. The paired calls measure work from a prepared selection through the submitted answer. They exclude acquisition, permission setup and investigation selection.

Each model session receives one input schema and description. It calls the tool with `{}` and receives one structured result per valid invocation. The client does not send duplicate text or output schemas. The raw and HuGR arms alternate order by case. The model never receives the key. A submission must call the authorized tool and produce the exact requested JSON decision, including all units, ties or a required abstention. A length stop counts as a miss. There is no post hoc credit for partial work. See the [driver](compare.mjs), [shared model transport](../latency/model.mjs) and [receipt checker](score.mjs).

The 15 initial pairs include two numerical tasks and one abstention per investigation. The five follow-up pairs were designed after observing the early small-case results. They test 120 signed revenue lines, 12 paired routes, 32 impact intervals, 150 bill lines and 24 orders with 56 payment events. Those five cases are exploratory. They are reported separately from the initial set. All cases are synthetic. No customer credentials, deployments or statements were used.

The model was Meta Muse Ember 1.1 on OpenRouter's free route. Both arms used temperature zero, seed 42, low reasoning effort and up to 2,048 output tokens per generation, three turns and two tool calls. The [initial](model.jsonl) and [follow-up](scale.jsonl) records include input hashes, provider token counts, tool attempts, elapsed time, answers and stop reasons. Time includes process startup, discovery, inference and pacing between requests. Pacing is recorded separately. No user intervened during any task. Reported model charges were zero. A single pass with one model, these cases and this response budget cannot establish a general speed, cost or reliability advantage.

## Failure analysis

The raw session ran out of space on the point-only incident and returned counts despite an incomplete payment history. HuGR's session invented 180 seconds of impact from a point reading and abstained despite two comparable selected bills. The underlying HuGR result lacked a duration in the first case and contained the correct net and provider deltas in the second.

We retained all results from [the original candidate](https://github.com/gustavomhss/hugr_mcp/commit/8f4699b69dbe34be3e22ea82126708a23b839cfc), archive SHA-256 `e89e3b436edb916e139a98c31c6e445f42b404b320caca96a27a66dc918f433c`. The later wording change explicitly rules out inferring duration from a timeline marker or error window and states the net change for comparable selected bills. Automated regression tests check both messages. The historical model scores give no credit for that change. See the [review semantics](../../docs/investigations.md#reading-the-optional-review).

## Did the clarifications help?

Eight new synthetic cases targeted the two mistakes above. Each ran once through both HuGR archives. We alternated order and reused the original prompts and scoring. The earlier candidate scored **3/8** (27,817 tokens) and [the wording revision](https://github.com/gustavomhss/hugr_mcp/commit/a691b6db185077991705ffcca626956f214a45ab) scored **7/8** (22,987). This is a small targeted regression study with a single model. It does not estimate overall accuracy. See [inputs](wording.mjs) and [paired answers](wording.jsonl).

| Decision | Before | After |
| --- | ---: | ---: |
| Abstain on snapshots without history | 0/3 | 2/3 |
| Compute changes across comparable bills | 1/3 | 3/3 |
| Calculate from confirmed intervals and abstain on incomplete bills | 2/2 | 2/2 |

The earlier model sessions inferred 180 seconds twice, hit the output limit once and declined two valid bill comparisons. Both versions produced a false 180-second estimate in the single-service case. The CloudWatch window measured log errors. PagerDuty only supplied an observation at one instant. The package returned no duration review in either version.

We then added the observation time and explicit null historical metrics to snapshot evidence, clarified the tool description and distinguished a snapshot inside a window from two measured intervals. A [separate diagnostic](structured.jsonl) on this build scored **4/4**. The model withheld estimates for one service with 120, 150 and 210 second log windows and computed the correct duration from two services with confirmed history. These were fresh inputs on the revised package only. There was no paired baseline for this last check. It cannot establish which change mattered or guarantee that an agent will respect missing evidence.

## Reproduce from the checkout

Install frozen dependencies and build in a fresh output directory. The public 1.0.1 package does not contain the candidate reviews.

```sh
pnpm build:experimental
node benchmarks/decisions/score.mjs
node benchmarks/decisions/compare.mjs "$PWD/dist/experimental/package/bin/hugr-mcp.mjs"
```

The offline checks regrade all 60 final submissions and stops, check every input hash and exercise both packaged investigations and raw reads. They verify 32 numerical decisions or required absences from HuGR and exact input parity for the raw server. They make no model or live provider calls.

For an independent model run set `OPENROUTER_API_KEY` in the local environment only. Run from the repository root and save stdout to fresh private files. Each command uses the fixed cases only. The first selects the 15 original pairs, the second the five follow-ups.

```sh
cd packages/runtime
launcher="$PWD/../../dist/experimental/package/bin/hugr-mcp.mjs"
node --import tsx ../../benchmarks/decisions/compare.mjs "$launcher" --model
node --import tsx ../../benchmarks/decisions/compare.mjs "$launcher" --scale
```

To replay the wording comparison, use the current driver from the same directory. Build the archives separately at the commits linked above and supply the absolute launcher paths for the two builds. Verify SHA-256 before running. The last diagnostic uses the current launcher.

| Variable | Revision | Archive SHA-256 |
| --- | --- | --- |
| `before` | `8f4699b` | `e89e3b436edb916e139a98c31c6e445f42b404b320caca96a27a66dc918f433c` |
| `after` | `a691b6d` | `fb04c3c6cda2dd65d3dd28d6c61f388bceb8c500fb32d887a1b2c181368c129b` |
| `launcher` | Snapshot metrics | `04e2ea1ef0f6182ed8227241be1dae846ed3475fc386e7dd14738ec0681b4bdc` |

```sh
node --import tsx ../../benchmarks/decisions/compare.mjs "$after" --wording "$before"
node --import tsx ../../benchmarks/decisions/compare.mjs "$launcher" --structured
```
