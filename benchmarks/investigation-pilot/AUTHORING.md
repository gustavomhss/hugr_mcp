# Can a model compose a new rollout review?

An operator wants to review routes before expanding a rollout. They need evidence from release traffic, latency samples, a routing manifest and an independent monitor. The operator may change the sample floor without changing the query. A complete monitor reporting zero minutes must still allow eligible routes through. Missing coverage must withhold the decision.

## Participant view

Start a fresh conversation. Give it only the text emitted by `prompt`. This includes a question, the grammar, a required parameter contract and 46 diagnostic IDs across the three relevant provider families. It omits the query, field paths, private selection, examples and expected outcomes. The model selects up to six IDs per inspection and gets their public field maps. The model submits one JSON declaration and may repair a rejected submission once. The first executable submission is frozen.

From `packages/runtime` after a frozen install, use the optional command below to run the exchange through the existing free-only Muse transport with `OPENROUTER_API_KEY` set locally. Only synthetic data is used. The provider receives the prompt, model messages and requested public field maps or synthetic results. The trial issues at most six inference requests. The JSON result contains submitted actions, model usage and the local score. A network error is an incomplete trial.

```sh
node --import tsx ../../benchmarks/investigation-pilot/authoring-trial.mjs
```

For a manual text relay, run these commands instead. Supply the requested IDs after `inspect` and the unmodified JSON action on standard input for `run`. Relay only the resulting JSON. Keep the participant away from the repository and scoring material.

```sh
bench=../../benchmarks/investigation-pilot/authoring.mjs
node --import tsx "$bench" prompt
node --import tsx "$bench" inspect "$id1" "$id2"
node --import tsx "$bench" run < submission.json
```

The benchmark adapter handles discovery, plan validation, saving, reopening and paging. It runs the pilot's actual `smart_query_saved` and `smart_query_page` through the SDK's in-memory transport. Sentry has three simulated reads per scenario. Vercel and Cloudflare use synthetic local observations. The two thresholds reuse the collection. The client cannot supply accounts, transports, filenames or credentials.

## Evaluator view

Run `node --test ../../benchmarks/investigation-pilot/authoring.test.mjs` from `packages/runtime`. CI uses a hand-authored [positive control](authoring-control.json) with one row per page, a deliberately misleading query and invalid actions. These checks require no inference and grant no evidence of independent model success.

The [scorer](authoring-score.mjs) checks exact evidence values, route sets, withheld results, an unchanged declaration digest and one collection per scenario. The final answer must also identify both sets of routes, report the monitor duration and avoid causal attribution. Each complete scenario includes decoys at the threshold, with insufficient release traffic or with a new destination change. The monitor is independent of each route.

| Scenario | More than 3 samples | More than 6 samples |
| --- | --- | --- |
| Initial evidence, two minutes interrupted | basket, offers | offers |
| Changed traffic and configuration | gift, login | gift, login |
| Complete monitor, zero minutes | basket, offers | offers |
| Incomplete monitor | Inconclusive | Inconclusive |
| Incomplete baseline manifest | Inconclusive | Inconclusive |
| Incomplete revised manifest | Inconclusive | Inconclusive |

Repeatability on unseen evidence is distinct from interpreting a new question. Only the first two reports go to the model. The remaining ten exercise the saved declaration. The trials use a related family of diagnostics to the existing route example with different rules, thresholds and records. The model gets a grammar and a provider shortlist. This experiment does not test unaided MCP discovery, compare competing scripts, measure live provider compatibility or establish overall product superiority.

## Muse Ember trial on 2026-12-14

Muse Ember 1.1 selected four diagnostics after one inspection and produced a working declaration on its second attempt with compiler feedback. It returned `basket` and `offers` above three samples, only `offers` above six, and two interrupted minutes without attributing the problem to the monitor. The first two decisions and the ten withheld replays passed with a single query digest. [Recorded actions and provider usage](authoring-receipts.json) include the earlier failures. The synthetic observations and scorer are unchanged from `d81f97b`.

The initial text trial stopped before submission. We changed the interface in response to failures on this question. Each row below is a separate development run with fresh model history. No run received a solution or any withheld rows. These runs cannot estimate a success rate on new questions.

| Interface | Outcome | Input tokens | Output tokens |
| --- | --- | ---: | ---: |
| Text | Strict parsing failed on the third response | 4,297 | 1,451 |
| Native calls | Tried a fourth inspection after exhausting the three allowed | 11,713 | 1,217 |
| Add ranked matches | Selected the correct sources but joined routes outside the manifest. Returned zero matches and attempted to replace a frozen query | 8,351 | 3,207 |
| Add allowed values | Used the correct destination status but mixed paths from different sources in each join key. Both attempts rejected | 9,164 | 4,178 |
| Add compiler feedback | Corrected the same initial join error on the one allowed repair. Passed all checks | 14,690 | 3,037 |

The initial parser discarded the invalid response. A diagnostic reproduction captured the prose prefix. A separate request for JSON object mode reproduced it. The receipts include both as `diagnostic` and `jsonObject`. An initial native transport configuration with required tool choice and parallel calls disabled received HTTP 400 and produced no completion receipt. The native runs above use ordinary tool definitions. All recorded completions reported zero cost. The successful trial took four inference requests totaling 17.491 seconds of model request time. Usage includes repeated input history. The saved declaration replay uses no inference.

Run one mode at a time with the same optional command, appending `--text` (default), `--native`, `--ranked`, `--contracts` or `--feedback`. Native mode exposes the three benchmark actions as model functions. Ranked mode adds the five matches from the pilot search over all 46 IDs. Contracts mode includes published string choices during field inspection. Feedback mode returns a static compiler hint for known declaration errors. All modes retain the same maximum of three inspections, two submissions, six inference requests and zero edits after execution. Tests replay the recorded actions locally. They cannot reproduce external inference.

The model had a grammar, two preset thresholds and a three-provider scope. The adapter handled MCP invocation and pagination. A future comparison should freeze the interface before choosing new questions and include a reusable script baseline.

## Skill trials

On 2026-12-14 we supplied each relevant `SKILL.md` directly to Muse Ember 1.1. No example declaration or reference file was sent. The optional trials use the same free-only transport as above. Read the [recorded calls, answers, skill digests and usage](skill-receipts.json). Run from `packages/runtime` with local OpenRouter authentication.

```sh
node --import tsx ../../benchmarks/investigation-pilot/authoring-trial.mjs --skill
node --import tsx ../../benchmarks/investigation-pilot/saved-trial.mjs
```

**Compose.** The first command adds the [authoring skill](../../skills/hugr-compose-query/SKILL.md) to the feedback trial. The same question, grammar, ranking, allowed values, budgets and compiler feedback remain available. Muse inspected four sources together, submitted once and answered correctly. Its digest matches the earlier repaired query. All 12 checks passed, including ten hidden replays. The model used three requests and 9,758 input plus 1,487 output tokens. The earlier feedback trial needed four requests and one repair. This is one development question reused across trials.

**Run.** The second command gives the [execution skill](../../skills/hugr-run-query/SKILL.md) and the two real MCP tool descriptors to the model. The SDK client relays arguments and results. The server uses the documented synthetic build example with a page size of one and an install duration of 35 seconds. The two qualifying stages slowed by 50 and 15 seconds. The project growth of 30 bytes appears twice. No stage exceeded 50 seconds. The first trial returned the right answer but fetched an extra empty page, failing the four-call check. After clarifying when the summary suffices, the next trial used two summaries and two pages, returning the same correct answer. The score and call budget stayed fixed.

CI replays the recorded actions without model access, using fresh report IDs and cursors. It also runs the guide's YAML on the unchanged build host. These trials do not measure automatic skill selection, live provider compatibility or success on unrelated questions.

## Selection and saved-plan transfer

**Which skill fits?** Muse Ember 1.1 chose among the two real frontmatter descriptions, a single diagnostic and no HuGR action. Each synthetic English or Portuguese prompt started a fresh session. The model saw four named functions and had to choose exactly one without arguments. The first run scored 11/12. We clarified that execution requires a saved plan. The repeat scored 11/12 on the same questions and 4/4 on additional questions. In both runs the model chose the execution guide for a direct English Stripe refund request. It chose the direct diagnostic for a similar Portuguese request. This measures a constrained choice with Muse. Native Codex discovery and downstream execution after selection remain untested.

**Does the guide change the answer?** A separate paired test supplied the same MCP descriptors with and without the execution guide. We reused the earlier saved rollout composition with a one-row page size and changed the synthetic inputs. Each session made three simulated Sentry reads. Vercel and Cloudflare used local records. The model had to report two routes and one monitor duration, distinguish an incomplete manifest from a known empty result, and avoid unnecessary pages.

| Three requests | Correct answers | Exact call sequences | MCP calls | Total inference tokens |
| --- | ---: | ---: | ---: | ---: |
| Without guide | 2/3 | 1/3 | 7 | 17,371 |
| Original guide | 3/3 | 2/3 | 6 | 19,360 |
| Revised guide | 3/3 | 3/3 | 5 | 16,593 |

Without guidance, the model counted the same two-minute monitor interruption on each route and reported four minutes. Both guided runs reported two minutes. The first guide still led to a page request after a withheld count. We clarified when to stop. On the same cases the revised guide stopped at the summary for both zero and null and preserved the gap code for the latter. All arms used the same answer and call criteria. The repeat is a development result on known examples. The small sample cannot establish general savings.

[Recorded choices, calls, skill hashes and usage](routing-receipts.json) include the failures. Run from `packages/runtime` using the optional free-only OpenRouter setup above. The commands below use the current guides. The transfer command runs both arms. Selection costs are separate from execution. CI checks the packaging and replays the evidence offline with new server-issued IDs.

```sh
node --import tsx ../../benchmarks/investigation-pilot/routing-trial.mjs
node --import tsx ../../benchmarks/investigation-pilot/transfer-trial.mjs
```

## Checkout retry comparison

[Compare direct vendor MCP results, saved plans with and without guidance, SQLite and a hand-written script](checkout/README.md). The study separates authoring failures, execution accuracy, multi-store isolation and local scale.

## End-to-end authoring

[Three unseen questions and fifteen replay conditions](blind/README.md) require the model to write the declaration, invoke the saved MCP tools and answer from the evidence. The report separates the first results from a later diagnostic on a known catalog failure.
