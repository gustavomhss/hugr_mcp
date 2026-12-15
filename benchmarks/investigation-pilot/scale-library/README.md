# Can an agent reuse one query among 192?

A dedicated JavaScript program gave the least expensive exact answers. The saved library found every requested sequence, declined the missing one and returned original evidence traces. Direct reasoning over the official MCP results was exact on the smaller inputs. Both larger answers contained incorrect IDs and one led to the wrong decision.

[Initial freeze](https://github.com/gustavomhss/hugr_mcp/commit/4ed5cb5219a18e44ec2a7e4792db9e33305cf19c) · [Larger follow-up freeze](https://github.com/gustavomhss/hugr_mcp/commit/50413e067cdeaf776f519fa0b28ab3e86772e46a) · [Protocol](PROTOCOL.md) · [Scores](results.json) · [All 21 sessions](sessions)

## Initial comparison

Each question used 18 orders, 68 payment observations and 19 or 20 served requests. The library contains 192 variations of one family of checkout decisions, including alternate revisions, intermediate states and ordered time windows. It is a test of exact sequence selection among near matches. It does not measure search across 192 unrelated business problems.

| Method | Exact | Right decision | Model tool calls | Tokens | Model request time |
| --- | ---: | ---: | ---: | ---: | ---: |
| Saved workspace, one-row pages | 4/4 | 4/4 | 10 | 46,276 | 43.8 s |
| Direct reading of official responses | 4/4 | 4/4 | 0 | 32,168 | 28.1 s |
| Reusable JS | 4/4 | 4/4 | 4 | 13,818 | 18.1 s |

The two populated results contained six orders worth 94,662 centavos and five worth 66,401. The other two required a known zero and withholding on conflicting attribution. In a separate negative control, no saved plan matched the 13, 29 and 60 second gaps. The model stopped after a single search, using 5,705 tokens. Authoring that missing rule would have returned three orders.

## Four disjoint exports

Both larger questions covered a single checkout with 72 orders, 76 served requests and 272 payment observations. Only the page size changed between saved libraries. The client received up to four original pages per tool call, subject to the existing block budget. All trace references remain available.

| Method | Exact | Right decision | Model tool calls | Tokens | Model request time |
| --- | ---: | ---: | ---: | ---: | ---: |
| Saved workspace, one-row pages | 2/2 | 2/2 | 16 | 86,556 | 35.7 s |
| Saved workspace, 25-row pages | 2/2 | 2/2 | 4 | 22,428 | 21.1 s |
| Direct reading of official responses | 0/2 | 1/2 | 0 | 62,860 | 43.6 s |
| Reusable JS | 2/2 | 2/2 | 2 | 9,174 | 12.7 s |

- Two failures followed by capture. Direct reading missed X3566, worth 7,662 centavos. The request, two failures and capture had gaps of 3, 28 and 61 seconds. A pending attempt between the second failure and capture did not invalidate the path. Both 517,673 and the correct 525,335 were below the 525,336 review threshold.
- Failure followed by pending and capture. Direct reading reported 16 orders worth 305,823 centavos. The exhaustive oracle, script and saved plans returned 24 worth 452,752, exactly the threshold for review. This changes the decision.

The reusable script has a simpler interface and emits a smaller result without per-event traces. The model supplies three gaps, a revision and a middle state directly. HuGR gains explicit saved contracts and traceability. This comparison measures no cost of implementing or maintaining those alternatives.

## Scope and replay

Meta Muse Ember 1.1 free via OpenRouter ran once per condition. Tokens include repeated context and all output. Time sums model requests including network, excluding pacing and acquisition. Host load varied. These observations are insufficient to estimate general accuracy, latency or a break-even volume.

The six synthetic exports came from 18 actual stdio tool calls to the vendor packages @sentry/mcp-server 4.8.0 and @stripe/mcp 0.2.4. The latter is a historical local release. The existing [interceptor](../checkout/intercept.mjs) replaced vendor HTTP with synthetic data. The model received the complete official responses in one prompt, with acquisition already done. Saved plans and scripts used the same observations normalized locally. The direct arm measures interpretation only. No live account, hosted Stripe MCP or autonomous official connector setup was tested. Payment observations have explicit event times and immutable state by construction.

From `packages/runtime`, with workspace dependencies installed, verify offline with no network or model.

```sh
b=../../benchmarks/investigation-pilot/scale-library
node --test "$b/../scale-library.test.mjs"
node "$b/score.mjs"
```

To repeat optional acquisition, use the [checkout vendor installation](../checkout/README.md#replay) in a disposable directory and pass that directory as the first argument to `checkout/capture.mjs`, with `library` or `dense` as the second argument. The checked-in [initial](captures.jsonl) and [larger](dense.jsonl) captures are the frozen model inputs.

For new model sessions, configure OPENROUTER_API_KEY locally. The following commands transmit the synthetic inputs and requests to the model service. Choose new directories.

```sh
node --import tsx "$b/run.mjs" /tmp/hugr-library-initial
node --import tsx "$b/run.mjs" /tmp/hugr-library-dense --dense
```
