# Which checkout orders really recovered?

**A saved query and a hand-written script both reconciled the checkout correctly. Muse failed to author a valid HuGR declaration with either prompt.** The usage guide did not improve accuracy on a working plan. The direct reader chose the correct action every time, even when its numbers were wrong.

[Protocol and deviations](PROTOCOL.md) · [Business rule and prompts](model.mjs) · [Cases](cases.mjs) · [Independent exhaustive key](oracle.mjs) · [Offline verification](../checkout.test.mjs)

## The decision

Would a release warrant review under a threshold of BRL 1,100 in original order value? Match a request on the candidate revision, a failure within 23 seconds, a second failure within 41 more seconds and a capture within 67 more. Require strictly increasing times. The first failure must precede full recovery at cutoff. A partial capture can witness the sequence. An order contributes once even if several paths match. Report every order ID, face value per route, count, total and action. Conflicting attribution or incomplete source coverage must withhold the entire answer.

The synthetic inputs contain dead ends, same-second transitions, partial and late payments, repeated paths, overcapture, baseline traffic and an order exactly at the excluded window end. The known-empty case keeps plausible near misses. A match establishes no loss or cause.

## Preparation failed

At [575146e](https://github.com/gustavomhss/hugr_mcp/commit/575146e) the first search found only the payment capability. The harness supplied an undefined contract to both HuGR arms. All three preparations failed at a requested 2,048 completion tokens. See [the original submissions](initial.jsonl). The [extended profile](https://github.com/gustavomhss/hugr_mcp/commit/c339be8) requires a discovered order contract and requests 8,192 completion tokens for every arm. Both changes matter. Neither comparison isolates the budget effect.

| Extended preparation | Attempts | Total tokens | Result |
| --- | ---: | ---: | --- |
| HuGR without skill | 2 | 5,949 | Invalid twice |
| HuGR with authoring skill | 2 | 8,289 | Invalid twice |
| Model-written SQLite | 1 | 4,443 | Executable, wrong join semantics |
| Operator-written JS and HuGR plan | Manual | Unmeasured | Both verified with fixtures |

The [extended submissions](receipts/setup.jsonl) all used the same business rule. Both HuGR authors supplied an array for `groupBy` on both attempts. The contract lists alternatives as an array and the compiler returned only `invalid_correlation`. The skill devotes most of its space to `compose`. A typed single-choice field, a precise diagnostic and an example of ordered histories would address this failure. The [SQL](receipts/sql.jsonl) compared the route to the candidate revision and returned zero on both nonempty cases. It missed the review in cobalt. Its other three answers were correct. Its fixed reducer handled aggregation and reporting without further inference.

## Reuse with a working plan

The [operator plan](saved.json) was fixed before execution inference. Each question ran in a fresh context. Both HuGR arms used the same summary and all requested trace pages. The guided arm adds only the execution skill. The direct reader receives all three official responses together in one inference call. The host performs acquisition and pagination for every arm. There is no tool discovery or selection cost in these reuse measurements.

| Five separate cases | Exact answers | Correct actions | Input tokens | Output tokens | Total tokens | Sum of request times |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Direct official results | 4/5 | 5/5 | 39,794 | 9,513 | 49,307 | 67.0 s |
| Saved HuGR | 5/5 | 5/5 | 5,038 | 3,560 | 8,598 | 23.1 s |
| Saved HuGR with execution skill | 5/5 | 5/5 | 7,798 | 3,342 | 11,140 | 21.8 s |
| Generated SQLite plus reducer | 3/5 | 4/5 | 0 | 0 | 0 | No inference |
| [Hand-written JS](reference.mjs) | 5/5 | 5/5 | 0 | 0 | 0 | No inference |

[Recorded results](receipts/reuse.jsonl) show that amber had eight orders worth BRL 997.12 and cobalt had nine worth BRL 1,159.67. The direct reader found all nine cobalt IDs and every route total, then overstated the overall sum by BRL 10. All inference arms handled zero, conflicting revisions and incomplete history correctly. Each HuGR arm used seven additional local MCP calls across the five cases. Vendor acquisition took 12.829 seconds in total, shared by all arms.

## Four stores with overlapping identifiers

This [additional stress case](stores.mjs) was specified after seeing partial results from the first five. Each arm received one request covering 96 orders, 100 served requests and 312 payment intents. All four stores were below threshold, so a correct action alone is weak evidence here.

| One combined request | Exact stores | Correct actions | Total tokens | Request time |
| --- | ---: | ---: | ---: | ---: |
| Direct official results | 2/4 | 4/4 | 37,998 | 45.5 s |
| Saved HuGR | 4/4 | 4/4 | 6,128 | 9.1 s |
| Saved HuGR with execution skill | 4/4 | 4/4 | 5,876 | 5.9 s |
| Generated SQLite plus reducer | 0/4 | 4/4 | 0 | No inference |
| Hand-written JS | 4/4 | 4/4 | 0 | No inference |

The [direct reader](receipts/multi.jsonl) dropped two orders in the south and two in the east, understating combined face value by BRL 455.64. Both saved paths and JS found all 33. Vendor acquisition took another 12.339 seconds. Each HuGR arm used eight local MCP calls. Token totals include all provider-reported output. Overlapping requests include queue time. All completions used Meta Muse Ember 1.1 free through OpenRouter at reported cost zero. This is a single development run on synthetic data.

## Deterministic scale

With [79,375 in-memory records](receipts/scale.json), JS and the saved plan agreed on 5,262 orders worth BRL 713,265.75. All 5,262 traces passed the identity and time checks. JS computed the answer in 104 ms. The pilot took 1,578 ms through MCP including 76 pages with 1,053,515 bytes of trace evidence. The scripts return fewer details. These are single local timings for different output contracts. No LLM or vendor calls ran at this scale.

## Acquisition and limits

The [capture client](capture.mjs) ran the vendor-published stdio servers `@sentry/mcp-server@4.8.0` and `@stripe/mcp@0.2.4`. Stripe's local version is deprecated. Its historical tool implementation ran here. The hosted Stripe service and live Sentry were never exercised. The [interceptor](intercept.mjs) supplied synthetic HTTP data and blocked external connections. Each snapshot used two Sentry `search_logs` calls and one Stripe `list_payment_intents` call. We checked every returned value against the generator. All batches fit the servers' limits. [Five snapshots](receipts/data.jsonl) and [four tenant snapshots](receipts/stores.jsonl) preserve the returned structured data, using parsed text for Stripe.

This fixture uses a dedicated checkout with one immutable observation per intent, explicit event timestamps and a stipulated failure status. Real payment status snapshots alone cannot reconstruct transition histories. The same normalized evidence fed both scripts and the pilot. This evaluates reasoning over collected data. It does not compare live connectors, setup effort, autonomous tool use, general model quality or production latency.

## Replay

This historical trial uses the [original authoring instructions](receipts/compose-guide.md) from `d1a6273` to reproduce its recorded prompt digests. The [end-to-end benchmark](../blind/README.md) exercises the split authoring skills.

Run from `packages/runtime` with the workspace dependencies and Python 3.11+ with SQLite. The following use no model, vendor install or network.

```sh
b=../../benchmarks/investigation-pilot/checkout
node --test "$b/../checkout.test.mjs"
node --import tsx "$b/scripts.mjs"
node --import tsx "$b/scale.mjs"
```

For optional fresh acquisition, install the historical vendor packages in a disposable directory. Keep these dependencies outside the runtime.

```sh
d="$(mktemp -d)"
npm install --prefix "$d" --ignore-scripts --no-audit --no-fund @sentry/mcp-server@4.8.0 @stripe/mcp@0.2.4 @stripe/agent-toolkit@0.7.12 nock@14.0.11 nock13@npm:nock@13.5.6
node "$b/capture.mjs" "$d" > "$d/data.jsonl"
node "$b/capture.mjs" "$d" stores > "$d/stores.jsonl"
```

For optional fresh inference, configure OPENROUTER_API_KEY in the local environment. Only synthetic data goes to the free-only model endpoint. The following commands print fresh results separately from the committed receipts.

```sh
export CHECKOUT_LIMIT=8192
node --import tsx "$b/author.mjs"
node --import tsx "$b/reuse.mjs" "$b/receipts/data.jsonl"
node --import tsx "$b/stores.mjs" "$b/receipts/stores.jsonl"
```
