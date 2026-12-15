# Fresh blind trials after four discovery fixes

[Questions](questions.mjs), [data](pool.mjs), [independent expected results](criteria.mjs) and the [driver](run.mjs) were frozen in [9b6b540](https://github.com/gustavomhss/hugr_mcp/commit/9b6b540a7001fdc76f57de16476d0edd392e2d00) before inference. All [receipts](receipts) are first attempts. The previous [wide evaluation](../wide) replays against the historical discovery surface.

Muse Ember 1.1 free ran via OpenRouter on 2026-12-15. Each session started with one Portuguese user message naming no provider. All authors saw the same MCP tools and a single workspace with 20 diagnostic and six portable sources. Guides were available by request. The driver forwarded SDK calls and pagination metadata and enforced a 16-turn ceiling. Provider data and provider competition were simulated locally. No real provider accounts were queried.

Fresh sessions could list and open any of the four final plans, including plans left by unfinished sessions. They received no prior messages, recommendations, expected results or selected digest. The new batch changed records, thresholds or eligible adapters. Each main result below is one observation per question, without a paired baseline on these cases.

| Task | First session | Fresh session | New data in a fresh session |
|---|---|---|---|
| Card disputes after a price change | Turn limit, extra live filter | Inconclusive, missed 100 cents | Inconclusive, missed 157 cents |
| Conflicting reviews and rule mismatches | Turn limit after correct first report | Three pairs, two distinct rules | Three pairs, three rules, naming caveat below |
| Checkout escalation | Escalate at R$ 47.99 | Escalate at R$ 47.99 | Hold at R$ 48.01 |
| Recovery, build and edge drift | Four stages above 10 seconds, revised to two above 25 | pack and send | pack and certify |

Two authors finished correctly. Three saved plans supplied exact requested evidence on both batches. All eight fresh sessions chose the intended digest on the first open. The new incident answer got the count and every requested and returned ID right in the table, then named the **returned** IDs in the closing line. Use the requested IDs for rechecking. Score 6/8 for evidence and requested decisions, 5/8 if the closing list must also be unambiguous.

- **Card disputes.** The model invented a production-only condition. Its first execution returned zero rows. Revisions could not drop that condition. The last plan also required it for the ledger. The two fresh sessions appropriately withheld a total given that plan, yet the available data sufficed. Count both as missed answers.
- **Incident reviews.** The first plan produced all three pairs across two pages. The model kept editing it and restored the original digest on its last turn without answering. A separate incomplete-history session withheld the decision and read no pages.
- **Checkout.** All four effective providers changed. At exactly 15 percentage points of additional failures and four times the p95, two cents per terminal attempt separated opposite decisions. No causal claim was justified. With the latency preference removed, opening the plan stopped at an ambiguous provider. No alternative ran.
- **Recovery.** The model saved and executed the exploratory version, revised its literal threshold and ran the new version. It removed both the 11-second stage and the 25-second boundary stage. Both later sessions selected the final version.

## Work measured

| Four sessions each | Turns | MCP calls | Rejected calls | Input tokens | Output tokens | Total |
|---|---:|---:|---:|---:|---:|---:|
| Author, run and answer | 50 | 64 | 9 | 503,821 | 27,840 | 531,661 |
| Reuse on original data | 20 | 16 | 0 | 39,571 | 6,192 | 45,763 |
| Reuse on changed data | 20 | 16 | 0 | 39,864 | 6,425 | 46,289 |

Through the first successful save the four authors used 86,417 tokens. Later turns include repeated context, revisions and both timeouts. For the two tasks that finished correctly in all three batches, totals were 157,468, 22,719 and 22,586 tokens respectively. The recovery task explicitly requested two runs on creation. The two withholding controls and the additional diagnostic below are separate. Model usage reported zero charges. These figures do not measure savings against official MCPs or scripts.

## Follow-up on the known card dispute question

One [separate session](receipts/claims-modes.json) repeated the exact question with opt-in data mode disclosure. It avoided the live filter but required an optional invoice scan flag absent on the local input. Guard removal was rejected and the model withheld the answer. This diagnostic used 75,643 tokens and remains a failure.

For diagnosis only, an offline test opened the model's rejected second save unchanged in a new session per batch. This plan produced five dispute rows across three pages for two items worth 100 cents in excess and four rows across two pages for three items worth 157 cents. It also located the first balance divergence. The model never ran that plan. This suggests checking optional field availability before committing prerequisites.

## Reproduce

With dependencies installed, run from packages/runtime. The tests replay real calls over local MCP transports, compare results and schema hashes, rebind volatile report handles, and verify evidence against fixed witnesses. Reviewed prose is pinned by hash. Passing the tests includes reproducing recorded failures.

```sh
node --test ../../benchmarks/investigation-pilot/retest.test.mjs
node ../../benchmarks/investigation-pilot/retest/metrics.mjs
```

For fresh inference configure OPENROUTER_API_KEY privately and use two new output directories. The second command runs the separate known-case diagnostic. Model outputs can vary.

```sh
node --import tsx ../../benchmarks/investigation-pilot/retest/run.mjs /tmp/hugr-retest
node --import tsx ../../benchmarks/investigation-pilot/retest/modes.mjs /tmp/hugr-modes
```
