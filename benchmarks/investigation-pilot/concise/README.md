# Authoring two four-source investigations

Can an agent go from a question in Portuguese to a reusable report in fewer calls without losing evidence? The [protocol](protocol.md) separates writing, answering and clean reuse. The [first two interfaces](https://github.com/gustavomhss/hugr_mcp/commit/410e0f253d913e4047595b7c3a045304e9035049) and [single-workspace follow-up](https://github.com/gustavomhss/hugr_mcp/commit/54dc0fd717199eb6cd1caf01b40427dacd7579aa) were frozen before their respective calls.

The experiment uses Meta Muse Ember 1.1 free via OpenRouter, native calls, an in-memory MCP SDK client and synthetic inputs. Each session starts from a single user message. All interfaces expose the same 26 sources and optional guides. Each model independently chose sources, wrote the declaration, reviewed comparisons, saved a plan and executed it. In reuse sessions, each interface had its own two saved plans and the same library interface. No test answer or required output was passed to the host.

## Through the first confirmed save

Totals across two author sessions, including retries and repeated context.

| Interface | Calls | Turns | Handover tokens | Billing tokens | Total tokens |
| --- | ---: | ---: | ---: | ---: | ---: |
| Standard reviewed discovery | 18 | 10 | 35,857 | 33,986 | 69,843 |
| Compact, explicit scope | 14 | 14 | 28,753 | 47,550 | 76,303 |
| Bound workspace | 11 | 9 | 20,021 | 27,311 | 47,332 |

The initial compact interface cost more to author. Both sessions still requested the full grammar. The follow-up bound a single preselected workspace and listed source IDs in the catalog input schema. Both sessions requested the four sources together and wrote predicates in named units. The compiler derived types and retained the expansion ceiling. The billing author tried an unavailable data mode and recovered. Standard discovery also needed one correction, for missing metric prefixes in the handover case.

## End to end

| Interface | First two answers including authorship | Two fresh reuses | First run model time | Reuse model time |
| --- | ---: | ---: | ---: | ---: |
| Standard | 219,080 tokens | 53,252 tokens | 65.7 s | 45.9 s |
| Compact | 217,012 tokens | 53,056 tokens | 71.7 s | 36.0 s |
| Bound workspace | 169,672 tokens | 65,007 tokens | 73.9 s | 45.4 s |

The bound workspace used 32.2% fewer tokens through save and 22.6% fewer through the initial answers. First-run model time increased. Reuse used 22.1% more tokens. The same two library tools were exposed initially. Most of the extra reuse cost was in the handover case. The model produced 2,832 output tokens during selection versus 1,107 in the standard arm, and subsequent turns had more context. This small sample does not establish a stable cost difference. Elapsed times sum the provider requests and exclude imposed pacing.

### Evidence

- Handover joined event-source balances, comparable builds, artifact inventories and on-call transfers. The initial answer identified nord and zen with 16 fewer jobs and 395 fewer bytes. Haze and reed were indeterminate. Reuse changed the floor to 150 seconds and the underlying data. Tide and zen qualified, with 14 fewer jobs and 410 fewer bytes. Only reed remained unresolved. All authors withheld global totals and causal claims.
- Billing linked subscription lines, disputes, indexed replay evidence and changed edge configuration. The six rows were the full cross product of eligible disputes and errors per purchase. The shortfall was 102 cents counting each purchase once. With changed inputs, eight combinations exceeded the cap of seven and every reuse withheld the analysis. Only the independent fixture control used the higher ceiling.
- The saved declarations differed. For example, standard billing used a currency row filter, while the single-workspace plan used a currency prerequisite and requested verified coverage. No currency change or missing billing data was tested. Matching the scored cases does not prove universal equivalence.

The [first paired comparison](protocol.md) and the additional workspace trial retained every attempt. Twelve sessions covered two tasks repeated across three interfaces and two batches. Only one sample was taken per condition. Workspace results are a follow-up on known cases. No live provider, official MCP or script comparison was run here.

## Replay and inspect

From `packages/runtime` with workspace dependencies installed, run these commands.

```sh
node --test ../../benchmarks/investigation-pilot/concise.test.mjs
node --import tsx --test providers/pilot/host/compact.test.mjs
node ../../benchmarks/investigation-pilot/concise/metrics.mjs
```

Replay verifies all tool schemas and calls or response hashes against the runtime, handles, contracts, pagination, evidence and answer hashes. Prose was checked manually. The [receipts](receipts) include usage, calls and final responses. For a fresh model sample, set OPENROUTER_API_KEY locally and use new output directories. These optional commands transmit the questions, synthetic evidence and requested guide text to the model service.

```sh
node --import tsx ../../benchmarks/investigation-pilot/concise/run.mjs /tmp/hugr-paired-new
node --import tsx ../../benchmarks/investigation-pilot/concise/run.mjs /tmp/hugr-bound-new --workspace
```
