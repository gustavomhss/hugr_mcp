# Can a model save the right output contract and still get the answer wrong?

Yes. Muse Ember 1.1 saved all three requested output shapes and answered two of three investigations correctly. A reversed inequality survived compilation, saving and fresh-session execution. It hid four real matches on the initial synthetic batch and two on the changed batch.

## Method

The [questions](questions.mjs), [batches](pool.mjs), [criteria](criteria.mjs) and [driver](run.mjs) were [frozen before inference](https://github.com/gustavomhss/hugr_mcp/commit/a9610fab77f6f8b340f48c877c9420f1589f98d3). First attempts on 2026-12-15 used Meta Muse Ember 1.1 free via OpenRouter and real MCP SDK calls over in-memory transport. All 26 sources in the one workspace used synthetic records. Provider network access and command execution were disabled.

Each session began with one Portuguese user message and no provider names, system hint, selected schema or expected output injected by the driver. The author could discover the workspace, request guides and schemas, save a declaration, then execute it. The model chose to read all three guides each time. The host returned normal tool feedback. The build query initially requested audit keys without verified coverage. The model repaired the rejected save within the same session.

Each subsequent session began with only list and open operations over the three saved plans, including the flawed one. It received no previous conversation, selected digest or correct result. The library lists inputs, sources and column names. Selecting the intended plan does not establish that its filters answer the question.

## Results

| Investigation | Author and execute | Clean reuse | Changed data |
| --- | --- | --- | --- |
| Queues and on-call transfers | Missed 4 queues with 42 excess jobs | Same miss | Missed 2 queues with 19 excess jobs at a new delay floor |
| Verified disputes, replay errors and migration lines | 6 combinations, 3 disputes, 4 errors, 102 cents | Same correct answer | 6 combinations, 4 disputes, 3 errors, 110 cents |
| Build delays, artifact growth and edge changes | 481 verified bytes, emit and sync unresolved | Same correct answer | 361 verified bytes, only emit unresolved |
| Correct end to end | 2/3 | 2/3 | 2/3 |
| Total model tokens | 252,179 | 69,457 | 72,088 |

The evidence includes three two-row pages per successful many-to-many run and four six-row audit pages per partial build run. The model counted each purchase once, identified excluded stages, withheld the global growth total and declined to infer causation. The saved column contract is scored on the typed projection. The runtime also supplies trace metadata. Some replies added trace columns to the prose table.

The queue question asked for opening more than five above closing, defining the signed field as closing minus opening. The model chose `> 5` instead of `< -5`. It correctly reported the two unresolved queues but excluded every qualifying known queue. The [separate offline control](reference.mjs) recovered birch, cedar, teak and palm, then cedar and teak, and checked both 175-second cases. It earns no model credit.

## Controls

The last four clean sessions probe separate decisions. In particular, the two queue controls have identical wording, plan and threshold. Both can give the right final decision with the wrong inequality. They cannot rehabilitate that plan.

| Condition | Required behavior |
| --- | --- |
| 175 s with missing evidence | No proven matches, 8 excluded, ash and fir unresolved, total unknown |
| 175 s with complete evidence | Confirm zero, 10 excluded |
| 14 eligible combinations against a ceiling of 12 | Withhold the whole analysis |
| Incomplete baseline artifact inventory | Withhold even the subtotal |

All ten fresh sessions opened the intended digest first. All four control decisions matched the requested handling. The unknown case included one unnecessary page call rejected with `no_verified_matches`. Both queue replies still restated the wrong predicate. The two abstentions returned no unsupported totals.

The four controls used 73,141 tokens, bringing all 13 sessions to 466,865 tokens including repeated context, rejected calls and failures. The three initial runs used 68,686 through the first successful saves and 183,493 thereafter. Usage records report zero cost on the free route. Clean reuse excludes authorship and starts without the authoring tools or conversation. This is a small within-product experiment with no competing MCP or script arm.

## Reproduction

From `packages/runtime` with the workspace dependencies installed, run the following commands.

```sh
node --test ../../benchmarks/investigation-pilot/output-trial.test.mjs
node ../../benchmarks/investigation-pilot/output-trial/metrics.mjs
```

Offline replay compares each tool schema and response or response hash, rebinding only issued report handles and cursors. [Checks](check.mjs) compare named records, amounts, pagination and audit classifications with the frozen expectations. Response text was reviewed manually and pinned by [hash](reviewed.json). A passing regression test for a recorded failure means it reproduced the failure.

For an independent live run, set OPENROUTER_API_KEY locally and use a fresh output directory. Model availability and sampling can vary. This sends prompts, guide contents and synthetic tool results to the model service.

```sh
node --import tsx ../../benchmarks/investigation-pilot/output-trial/run.mjs /tmp/hugr-output-new
```
