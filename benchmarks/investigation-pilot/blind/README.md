# Can a model write the query and verify its own result?

From an operator question and a scoped schema, Muse Ember 1.1 authored, saved and executed **two of three** new tasks correctly in each arm. All six submissions compiled on the first attempt. The two failures were valid declarations that withheld a known result. The guides added tokens and showed no accuracy advantage in this sample.

[Protocol](protocol.md) · [Frozen cases and scoring](cases.mjs) · [MCP client](session.mjs) · [Recorded model calls](receipts/) · [Offline checks](../blind.test.mjs)

## Blind results

The [freeze](https://github.com/gustavomhss/hugr_mcp/commit/adadcddb85d4fadd4ad292a516459a5b4230dfe4) preceded inference. A separate case author wrote the fixtures, literal keys and controls. The model received neither examples nor answer keys. The host determined the operation family and supplied a public schema. Guided calls also received the corresponding authoring skill and, in a fresh execution session, the run skill. Each execution required model-chosen MCP calls with correct arguments. The evaluator then replayed the frozen declaration on the base plus hidden variants, without model intervention.

| Task | Arm | Preparation tokens | Execution tokens | Exact base answer and witnesses | Replays including base |
| --- | --- | ---: | ---: | --- | ---: |
| Handover | Plain | 2,109 | 4,715 | Yes | 4/4 |
| Handover | Guided | 2,339 | 5,751 | Yes | 4/4 |
| Settlement | Plain | 1,549 | 4,561 | Yes | 4/4 |
| Settlement | Guided | 1,979 | 6,287 | Yes | 4/4 |
| Capacity | Plain | 4,866 | 3,118 | No | 3/7 |
| Capacity | Guided | 4,479 | 4,039 | No | 3/7 |

**Handover.** Follow an incident opening, deployment, failed request, failed payment, capture and successful request across PagerDuty, Vercel, Sentry and Stripe. The two requests must match the deployed revision. Both plans found birch, cedar and opal across two teams. The checks include all six trace events. Payments establish timing within one application only.

**Settlement.** Follow a baseline request, failure, pending attempt and capture. Account for the entire order at cutoff. Both plans found t05, t18 and t41 with BRL 47.00 in original order value. This value does not quantify loss. Hidden cases change the qualifying orders, remove matches and remove required evidence.

**Capacity.** Join Supabase project costs, compute categories and Sentry unresolved counts. Both authors required a release exclusion count of zero even though this host used a supplied manifest. That field is null. The guided declaration also required real cost deltas to be zero. The guided answer withheld the result. The plain execution attempted to page a withheld result and stopped at a protocol error. Both missed the two qualifying projects and failed three more replays. Neither failure received a manual correction.

## Known-case diagnostic

After preserving the [original misses](https://github.com/gustavomhss/hugr_mcp/commit/5cd0c35), we added nullable paths derived from the published schemas and field meanings for these two providers. We supplied those public catalog properties to the same relational question once more. No answer, declaration or repair hint was included. Both newly authored plans returned copper and indigo, with USD 5.76 in combined budget overage. Both passed **7/7** checks covering changed populations, a changed input, zero, incomplete issues, partial budget coverage and a currency mismatch. [Plain](receipts/diagnostic/capacity-plain.json) used 4,301 preparation and 5,282 execution tokens. [Guided](receipts/diagnostic/capacity-guided.json) used 4,688 and 6,678. These results concern a known failure and leave the blind scores unchanged.

All sessions used the free Meta route on OpenRouter. Token counts include input, response history and all reported output. The two sequence tasks used synthetic linked histories. Capacity used simulated API responses, including 14 reads on the base. This measures execution under a configured host. Automatic skill selection, live accounts and transfer of the new field notes to unrelated cases remain untested.

## Reproduce

From `packages/runtime` in a source install, replay recorded actions with fresh MCP report IDs and compare answers, plans and evidence. This requires no keys.

```sh
node --test ../../benchmarks/investigation-pilot/blind*.test.mjs
```

For optional fresh inference, set OPENROUTER_API_KEY locally. Use a new output directory per run. The default preserves the original field list. The diagnostic option includes the new metadata on the relational task only.

```sh
driver=../../benchmarks/investigation-pilot/blind/run.mjs
node --import tsx "$driver" "$(mktemp -d)"
node --import tsx "$driver" "$(mktemp -d)" --field-context
```
