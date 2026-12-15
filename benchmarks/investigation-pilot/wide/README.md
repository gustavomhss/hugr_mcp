# Discovery across a shared catalog and reuse in a fresh conversation

[Questions, data, competing sources, decision thresholds and independent witnesses](https://github.com/gustavomhss/hugr_mcp/commit/2e86cee62b95461d8e9bde477c5467b8ee9e8d55) were frozen before the first model call. All questions are in Portuguese. They identify the decision and the business meaning of a measurement without naming any provider. Each starts as one user message. The client adds no system message, examples, source shortlist, fallback answer or repair prompt.

## Experiment

- One workspace exposes 20 local diagnostics and six portable measurements together. Each has an execution test with external transport disabled. The public catalog also allows inspection of unconfigured IDs. The model can request any of the three guides. No guide loads automatically.
- Each author gets a new MCP client and a new Meta Muse Ember 1.1 session on the free OpenRouter route. The first valid submission pins the plan. Accepted plans enter one library, including plans whose guards later block the result.
- Each reuse starts a fresh model session and fresh MCP servers. The model can list saved queries and open one by full digest. The library exposes source IDs, projected column names and declared inputs, including their descriptions. It supplies no previous messages, collected values or full declarations. The model chooses the digest and submits the inputs. The host revalidates the frozen plan, binds current providers and exposes the execution tools. No host-selected query or pagination.
- The paired run uses the original data. A second run changes the data and two thresholds. A separate tie removes the local preference for terminal payment failures with both candidates complete. Each session stops at an answer or 16 turns. No paid fallback.
- Model calls are live. The provider evidence is synthetic and the MCP SDK uses in-memory transports. The library is local to this driver. No persistence service, production accounts or new stable package are required.

## Results

| Decision | First session | Clean reuse | New batch | Evidence |
| --- | ---: | ---: | ---: | --- |
| Checkout | [58,195](receipts/pulse-author.json) | [33,999](receipts/pulse-clean.json) | [83,804](receipts/pulse-shift.json) | Withheld synthetic evidence |
| Build offsets | [46,540](receipts/offsets-author.json) | [14,540](receipts/offsets-clean.json) | [23,427](receipts/offsets-shift.json) | +60 bytes, then +35 |
| Price migration | [109,398](receipts/migration-author.json) | [65,778](receipts/migration-clean.json) | [24,070](receipts/migration-shift.json) | Currency mismatch, paired reuse hit 16 turns |
| Shift handoffs | [70,272](receipts/shiftlog-author.json) | [10,599](receipts/shiftlog-clean.json) | [10,673](receipts/shiftlog-shift.json) | 453 s, then 581 s |
| **Total tokens** | **284,405** | **124,916** | **141,974** | Two completed decisions out of four in each batch |

The four original declarations selected the right sources. Fresh sessions picked the matching digest first in all eight same-data and changed-data runs. Only the offsets and handoff questions produced the requested grounded answers. For those two, paired usage fell from 116,812 tokens to 25,139 (78.5%). Across the four attempts, including failures, usage fell 56.1%. The migration retry hit the turn cap without a final answer. Counting fewer tokens by itself would obscure the failure.

**Wrong query after a refusal** · In the [blind tie](receipts/pulse-tie.json), the checkout plan could not open. The model then opened the price migration plan and executed it twice. The final answer correctly requested a suspension, omitting those unrelated calls. This is an execution failure. No production account was contacted. Binding one selected plan per invocation and making the reason for a terminal stop explicit should be tested before any rollout.

Of 284,405 tokens in the first four conversations, 80,829 were spent through the successful save call and 203,576 afterwards. The latter still includes authoring context. Clean reuse is the independent measurement. Model request times summed to 135.9 s initially, 91.4 s on clean reuse and 98.9 s on changed data. These sums exclude pacing and local execution. Reported charges were zero.

Tokens include repeated input context, generated tokens and failed calls. The first column includes discovery, authoring, execution and the final answer. Reuse includes finding the plan, opening it, execution and the response. A turn limit counts as failure. Only the original and same-data reuse are paired for savings. The changed batch, ties and known-case diagnostics are separate.

## What broke

**Checkout** · The model joined posted BRL sales, deployment success, sampled p95 and terminal failure share on scope, environment, route and all three time boundaries. It correctly rejected nominal order value. The request mentioned production. The model added a real-data guard to every source and the synthetic snapshots failed it. That is a reasonable precaution for a real rollout. It left the requested comparison unanswered. In clean reuse it could see the result and provenance but lacked the actual predicates. It speculated about route and window mismatches. An inconclusive result cannot justify continuing a rollout.

**Price migration** · The plan joined the correct three sources and used the right item identity. The diagnostic exposes lowercase currency. The model required uppercase USD and discovery did not explain the casing. An offline control changes only that literal to usd. It produces Aster and Ember for 49 cents, then Aster, Beryl, Ember and Hazel for 100 cents. Partial manifests still block the result. The control never replaces the frozen plan.

**Recovery** · The first valid plan was immutable even when the model tried to correct it after inspecting the result. Page calls after a failed prerequisite returned generic errors. The most important fixes are to describe currency formats and provenance before authoring, expose the exact failed predicate and whether a page exists, and support validating a proposed revision before saving a new version. Keep production checks explicit.

## Interpreting the provider switch

A portable measurement fixes semantics. The host resolves it among authorized, complete candidates. The model chooses the measurement. For posted sales the alternatives are Stripe and AbacatePay, for deployments Vercel and GitHub, for latency Sentry and CloudWatch, and for payment failures Mercado Pago and Stripe. In the initial batch both candidates cover each measurement and a preference resolves each pair. In the next batch the first source of each pair is partial. Only its competitor qualifies. In the tie, both payment sources are complete with no preference. Opening must fail before data collection.

The [separate simulation control](simulation.mjs) reopens the model's exact rejected second proposal in a new session, explicitly labelling the data synthetic. It retains the other three plans. Both [initial](receipts/simulation-clean.json) and [changed](receipts/simulation-shift.json) runs produced one matching row but the model invented cursors, exhausting 16 turns each. In the [separate tie](receipts/simulation-tie.json) it correctly suspended and ran no substitute.

Changing only the page tool description for those two simulations produced two correct decisions. The [first run](receipts/pagination-clean.json) used 13,723 tokens and attempted one premature page before fetching the summary. The [next batch](receipts/pagination-shift.json) used 11,320 tokens. Both used the same digest. The ledger changed independently of provider selection. Sales fell from 128,400 to 89,750 BRL cents in the first batch and to 96,500 in the second. The first answer rounded the decline incorrectly to 30.11% instead of 30.10%. The second decline was 24.84%. Each batch had one successful deployment in the second window, p95 up 540 ms and failure share up 15 percentage points. Only the first batch crossed every threshold. Neither establishes causation.

This diagnostic uses known questions and a single trial per condition. It does not replace the original score. The percentage error also shows why the arithmetic behind a decision should be independently checked.

## Verification

The [criteria](criteria.mjs) are absent from the driver import path. [Verification](../wide.test.mjs) replays calls through the SDK, compares tool and result hashes, rebinds only previously issued volatile handles and checks evidence against the frozen witnesses. Reviewed response hashes preserve the original text. They do not grade future prose. The deterministic checks and human review are separate. Four tasks and one model do not establish a population success rate or superiority over scripts or other MCPs.

Run from packages/runtime with repository dependencies installed.

```sh
node --test ../../benchmarks/investigation-pilot/wide.test.mjs
node ../../benchmarks/investigation-pilot/wide/metrics.mjs
```

For new live calls, set OPENROUTER_API_KEY privately. Choose new output directories. The second command is a historical diagnostic requiring the same rejected second proposal pattern.

```sh
node --import tsx ../../benchmarks/investigation-pilot/wide/run.mjs /tmp/wide-new
node --import tsx ../../benchmarks/investigation-pilot/wide/simulation.mjs /tmp/wide-new /tmp/wide-diagnostic
```

The [pagination wording comparison](pagination.mjs) uses the same simulation prompt, plan library, data and tools. It appends general first-page, next-cursor and terminal-status guidance to the description. One [invalid apparatus attempt](excluded/stale-tools.json) was stopped and excluded. The first wrapper copied the initial two descriptors before the execution tools were registered. The paired test now checks that all four tools remain available after opening and that only one public description differs. To run that control after creating the original receipts, use the following command.

```sh
node --import tsx ../../benchmarks/investigation-pilot/wide/pagination.mjs /tmp/wide-new /tmp/wide-pages
```
