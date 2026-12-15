# From a question to an answer in one conversation

Four new Portuguese questions, four new Muse Ember 1.1 sessions, one attempt each. [The questions, synthetic data, independent expected matches and driver were frozen before model contact](https://github.com/gustavomhss/hugr_mcp/commit/3eb0d7b0a04ebe91fcf07f5582628199cefc00de). Each conversation starts with one user message and the same five MCP tool descriptors. There is no system message in the client request. The bridge never sees an answer key, routes the question, injects a skill, suggests an operation, supplies execution arguments, advances a page or asks for a correction.

| Receipt · model answer and tool calls | Reviewed outcome | Calls | Model turns | Input / output tokens | Saved runs |
| --- | --- | ---: | ---: | ---: | ---: |
| [False recovery](receipts/relapse.json) | Two critical apps, one standard. All 18 event references on three pages. Correctly declined to infer customer identity. | 11 | 9 | 50,890 / 2,266 | 4/4 |
| [Reserve](receipts/reserve.json) | k17 and k93 on app, k12 on kiosk. BRL 127.51 + 18.47 = 145.98. The last-second capture and pending order stay out. | 9 | 7 | 33,792 / 2,406 | 4/4 |
| [Budget headroom](receipts/headroom.json) | Four joined aliases from two providers. Storage rose by 751 and 1,140 cents in junco and marfim. Raising the threshold from 750 to 751 leaves marfim. | 10 | 8 | 44,106 / 3,336 | 7/7 |
| [Reopening services](receipts/escalation.json) | Withheld a count because the incident stream was incomplete. Completing coverage reveals billing and catalog. | 8 | 6 | 24,513 / 1,586 | 3/3 |

The model requested all three guides in every session. It submitted one valid declaration per case. In the billing session it requested both grammars in one turn. The event schema request failed. The table schema request succeeded. That was speculative discovery, with no separate repair turn. The model set the integer range and supplied the value 750 itself. It added the last two storage deltas in prose. The engine executed the joins and filters.

## What this establishes

The live component is model inference through OpenRouter on the free Meta route with a zero price ceiling. The 30 responses reported zero charge and 153,301 input plus 9,594 output tokens, including repeated conversation context. The model made 38 tool calls. This experiment has no paired cost baseline. Each answer was manually reviewed against the stated question, witnesses and observed rows. Verification pins the reviewed text by hash. It does not grade new prose automatically.

The same local host offers six authorized datasets to every conversation. Two are distractors. The public catalog lists 108 diagnostic IDs. Only configured sources are executable. The model must choose a dataset, operation, declaration, parameters, evidence pages and final explanation. The host already owns identity mappings, time windows, permissions and budgets. Histories are synthetic. The billing run uses mocked HTTP and synthetic statements. All discovery and execution calls travel through the MCP SDK in memory. The session pins one plan until close. Receipts retain the declaration for later reuse. No deployed account, open-ended entity matching, production discovery server or comparison with official MCPs was tested here.

The 18 saved runs include the four originals and 14 additional data or parameter conditions. They reuse the model-authored plans offline. They do not represent 18 independent conversations. The checks cover exact identities, gap handling, groups, amounts, trace references, event ordering, strict thresholds, currencies, changed data and genuine empty results. Discovery replies are recorded by digest and reconstructed on replay. Report and cursor identities are rebound to fresh handles. Provider reasoning and authentication details stay outside receipts.

## Reproduce from packages/runtime

With the repository dependencies installed, run the offline verification.

```sh
node --test ../../benchmarks/investigation-pilot/autonomous.test.mjs
```

For a fresh model run, configure OPENROUTER_API_KEY privately and provide a new directory. The optional driver sends only the public questions, tools and synthetic results. It keeps failed calls and stops after 16 turns per question. Results can vary.

```sh
node --import tsx ../../benchmarks/investigation-pilot/autonomous/run.mjs /tmp/hugr-fresh-run
```

See the [questions](questions.mjs), [datasets](world.mjs), [host tools](../../../packages/runtime/providers/pilot/host/discovery.mjs), [driver](run.mjs), [criteria](criteria.mjs) and [verification](verify.mjs).
