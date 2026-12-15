# Limits, missing evidence and when to answer

First-attempt evaluation of the source pilot with Meta Muse Ember 1.1 free via OpenRouter, 2026-12-15. The [four questions and four stop conditions](questions.mjs), [fixtures](pool.mjs), [expected evidence](criteria.mjs) and [driver](run.mjs) were [frozen before inference](https://github.com/gustavomhss/hugr_mcp/commit/7f5c76483ddca50546728026aa2cd1c27874feaf). Each session received one natural-language request in Portuguese with no provider names. The real model used native tool calls through a local MCP SDK session. All provider inputs were synthetic. No production data was accessed.

## Protocol

- All authors could inspect the same 26 sources, optional guides and schemas. The operator enabled scope mode disclosure and currency checks for every session. No task-specific host instructions, selected providers, example queries or grading data entered the conversation. The model had 16 turns per session.
- Fresh sessions saw a library of four final digests, including the one left at timeout. The model chose a query and supplied its inputs. The second reuse batch changed records, thresholds and provider eligibility. The two execution controls use the same prompts as ordinary reuse. The other two test mandatory restrictions at authoring time.
- Score the requested rows, aggregates and decision separately from the full contract. A wrong page size fails the full contract. An unanswered task or a withheld requested total misses the positive target. A correct abstention under incomplete evidence remains visible. No replacement runs.

## Main score

| Four sessions per batch | Correct numerical outcomes | Full task including page size | MCP calls | Model turns | Tokens |
|---|---:|---:|---:|---:|---:|
| Author, save, execute, answer | 3/4 | 2/4 | 52 | 42 | 366,108 |
| Fresh session, same records | 3/4 | 2/4 | 19 | 23 | 66,254 |
| Fresh session, changed records | 3/4 | 2/4 | 18 | 22 | 59,931 |

Each of eight fresh sessions chose the right digest on the first open. On changed records the net overcharge rose to 49 cents. Replay returned six combinations covering four errors, three pairs and two issues. All four effective checkout providers changed. A drop of 28,002 cents over three additional failures crossed the threshold by one cent and reversed the decision. In both reuse sessions the model initially passed 1 to a strict greater-than deployment threshold described as a minimum. It corrected the value to 0 after seeing no matches. That extra work is included. Both handoff reuses correctly withheld an unsupported total.

The four authors spent 90,022 tokens through the first successful save. The table includes all later attempts, repeated context and the timeout. On the two fully successful tasks alone the totals were 148,880 for creation and execution, 46,307 for same-data reuse and 38,903 on changed data. Model charges were reported as zero. No comparison against scripts or official MCPs was run here.

### Four separate stop conditions

All four stopped with a reason. The ambiguous sales provider prevented opening the checkout query. An incomplete decision history blocked the replay count. For mandatory resumable invoice evidence the model saw the missing field in the scoped catalog and never attempted a save. In the last case the model submitted both mandatory bounds on the same field, above three and below two. The registry rejected the contradiction before committing the plan. The model explained it and stopped. The four controls used 64,632 tokens in total and are excluded from the table.

## What happened

1. **Pricing offsets.** Two aliases of the same invoice diagnostic paired every overcharge with every eligible shortfall at the same expected subtotal. Equal-time first lines, old prices, adjustments, later corrections and boundary amounts were distractions. A reconciled ledger still had an intermediate divergence. The author found all five pairs and net +20 cents counting each item once. It set both the expansion cap and page size to 32 despite a requested page size of two. The same mistake persisted on reuse.
2. **Replay evidence.** The query joined confirmed errors to pending conflicting reviews. Mirrored nominations, reused issues, missing links and unindexed issues challenged the count. Four pages contained seven combinations, five errors, four pairs and three issues. The author correctly stopped at the final page.
3. **Shift handoff.** The author produced both requested thresholds. A noncontiguous interval and an incomplete ledger made two boundary differences unknown. The engine withheld the whole report with an unknown filter. The model tried several revisions despite abstention guidance and hit the turn limit. Its last saved plan added an unrequested restriction to totals-only checks.
4. **Checkout reserve.** The first attempt projected too many columns. The author repaired it, joined four measurements on six keys and returned the right decision. Failures rose from one to four. A drop of 27,999 cents divided by three landed exactly at 9,333 cents per additional failure. The strict trigger did not fire. The data do not identify a cause.

### Limit of the handoff fixture

The precommitted numerical targets describe the subset with comparable rows. The actual query semantics withhold the result when any potentially qualifying predicate is unknown. This is a mismatch between the positive test target and the evidence available for an exhaustive answer. Reporting the target as an observed total would be unjustified. The scoring retains the miss.

A separate deterministic control supplied adjacent complete ledgers with zero boundary difference on the two problematic queues. The model's original and requested revised declarations then gave 35 and 22 jobs on the base data, and the revised declaration gave 21 on the new batch. These values do not count as model answers.

## Reproduction

Run from packages/runtime with dependencies installed. Offline replay uses the [transcripts](receipts), result hashes, [reviewed text hashes](reviewed.json) and [row checks](check.mjs). The tests rebind report IDs and page cursors to fresh SDK sessions. Tests passing includes reproducing the recorded failures. A single sample per case and different questions across rounds do not establish a model success rate or a causal improvement.

```sh
node --test ../../benchmarks/investigation-pilot/boundary.test.mjs
node ../../benchmarks/investigation-pilot/boundary/metrics.mjs
```

For fresh inference configure OPENROUTER_API_KEY privately and select a new directory. The model may respond differently.

```sh
node --import tsx ../../benchmarks/investigation-pilot/boundary/run.mjs /tmp/hugr-boundary-new
```
