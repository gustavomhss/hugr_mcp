# Opposite directions in the same workspace

Two questions ask for the same sources, filters and output columns. Only the direction of the opening change differs. The raw diagnostic uses the opposite sign. Both batches contain simultaneous increases and decreases, strict boundaries, invalid balances, an unacknowledged transfer, an incomplete window and a gap. The model must name unresolved queues and avoid counting both sides of a join.

On 2026-12-15 we used Meta Muse Ember 1.1 free via OpenRouter with 26 local synthetic sources. No provider accounts were accessed. Each of eight sessions received one Portuguese message, no provider names, no preselected source, no injected output or comparison requirements and at most 16 turns. The model could request the three public guides. Reuse started with the library of accepted declarations, including any flawed or unfinished work. No prior conversation or answers were passed to a new session.

## First trial

[Commit bd9ec81](https://github.com/gustavomhss/hugr_mcp/commit/bd9ec81d31b432d1c5936594e09f36a7d443a4a7) froze the cases and witnesses before inference. The first protocol previewed comparisons on save. Opening an existing plan required only its digest.

| Request | Author, save and answer | Reuse with changed data |
| --- | --- | --- |
| Increase | Correct, 26 over three queues | Correct, 10 on one queue |
| Decrease | Saved a different population, reached the turn limit, expected 17 | Opened the increase plan and returned 10, expected 28 |

The decrease session saved an exploratory completed-work query. It could not change the source population via revision. The resulting library lacked a valid decrease plan. Reporting a number from the opposite plan is a substantive failure. The historical replay preserves the original catalog projection, including an unsupported nested cache field later removed from the public notes.

## Mirrored follow-up

[Commit 9a90f46](https://github.com/gustavomhss/hugr_mcp/commit/9a90f46e84128991cb88d817fef553ce797ba4bc) froze a separate follow-up. The host listed covered measurement paths by source and required explicit comparison expectations on open. We inverted the queue changes, changed the delay thresholds from 98 and 120 to 101 and 125 seconds and placed a delay exactly on the threshold in each batch.

| Request | Author, save and answer | Reuse with changed data |
| --- | --- | --- |
| Increase | Correct, 17 over two queues | Correct, 28 over three queues |
| Decrease | Correct three rows with magnitude 26, no answer after 16 turns | Correct, 10 on one queue |

Both saved plans had the right sign. Only one author finished. The other read 12 of 24 audit records. Both fresh sessions chose the right plan first, named ash and mist as indeterminate, counted distinct exclusions and withheld the global total and causal claims. The two trials changed both protocol and data. The sample does not isolate a causal effect.

Both authors supplied an extra expectation for elapsed time. The protocol at that commit invalidated their previews. A subsequent change allows correcting missing or extra metric names against the same preview. The [tests](../direction.test.mjs) replay the exact attempts offline and check that the next corrected confirmation succeeds. Direction conflicts still require a new preview. The final retry behavior has no new model score.

| Total tokens including repeated context and rejected calls | Author sessions | Reuse sessions |
| --- | ---: | ---: |
| First | 323,717 | 56,928 |
| Mirrored | 332,477 | 80,372 |

These are model tokens for end-to-end activity. Use [metrics](metrics.mjs) for tokens through the first save, calls, errors and timing. No comparison with direct MCP or scripts was run here.

## Reproduce

From `packages/runtime` with workspace dependencies installed, run these commands.

```sh
node --test ../../benchmarks/investigation-pilot/direction.test.mjs
node --import tsx --test providers/pilot/host/review.test.mjs
node ../../benchmarks/investigation-pilot/direction/metrics.mjs
```

The receipts retain tool arguments and outputs or their hashes, usage, stop conditions and final text. Prose was reviewed manually and pinned by hash. Replaying a recorded failure successfully does not award model credit. For an independent live run of the current protocol with the mirrored cases, set OPENROUTER_API_KEY locally and run `node --import tsx ../../benchmarks/investigation-pilot/direction/run.mjs /tmp/hugr-new-directions` with a fresh directory. This sends synthetic records, prompts and requested guide text to the model service.
