# Four isolated read pilots

The [frozen baseline](baseline.md) records nine discrepancies in seventeen intentionally selected situations. The four separate collectors reproduce the required answer fields in all seventeen synthetic cases. This is regression evidence for those specific distinctions. No legacy body, public runtime entry or qualification has changed.

The [reader](../../packages/kernel/src/ports/observations.ts) accepts only an injected GET operation. It checks cancellation before and after each read, validates observations, and passes through a closed set of source failure reasons. Unknown exceptions yield unavailable. Live provider binding, authorization, real pagination semantics and timeout enforcement remain pending. The tests use no accounts or network.

| Collector | Scope under test | Limitations before qualification |
| --- | --- | --- |
| [PagerDuty](../../packages/pagerduty/src/tools/tl_alert_grouping_diagnosis/collect.ts) | One exact service and setting. Unknown completeness, multiple settings, mismatched IDs and failed reads stay distinct. | Up to four contiguous pages per list. The reader must report coverage. A confirmed empty selection says nothing about account defaults. |
| [Vercel](../../packages/vercel/src/tools/tl_check_gated_promotion/collect.ts) | Explicit project, deployment, branch and required check names. A ready production target needs positive evidence for each mandatory check. | Optional latest unambiguous branch match, routing context and three bounded blocker details. Routing is reported independently of check success. Reader must supply a complete flag for the list. PASS is scoped to these checks and never authorizes a deployment. |
| [Sentry](../../packages/sentry/src/tools/tl_release_regression_analysis/collect.ts) | Distinguish release lookup failures, retain magnitude, refuse a delta on incomplete or inconsistent project scopes. | Can deduplicate normalized issue IDs across four pages per source or accept a scoped aggregate. The reader must attest comparable populations and terminal coverage. No causal attribution. |
| [Stripe](../../packages/stripe/src/tools/tl_transaction_dispute_evidence_chain/collect.ts) | Verify typed references in both directions. Preserve matched authorization when the dispute list fails. Accept multiple matches and mark incomplete pages. | Default one page of ten, host budget up to four. Missing timestamps leave chronology unknown. Contradictory times prevent a linked verdict. No settlement, amounts or financial judgment. |

## Paired SDK experiment

The [paired test](../../packages/runtime/test/utility/grouping-pilot.test.ts) makes separate fresh calls through the official client and in-memory transport. Both sides start with the same name and receive the same scoped synthetic observations. The control issues one MCP call for each operation. The candidate carries the intermediate keys inside one invocation. Both test tools have text-only responses.

| Scenario | MCP calls, control → composite | Logical reads on each side | Result bytes, control → composite |
| --- | ---: | ---: | ---: |
| Configured time window | 3 → 1 | 3 | 774 → 151 |
| Complete empty list | 2 → 1 | 2 | 457 → 82 |
| List timeout | 2 → 1 | 2 | 448 → 115 |
| Detail unavailable | 3 → 1 | 3 | 614 → 142 |
| Total | 10 → 4 | 10 | 2,293 → 490 |

Each side passed all four literal answers. The projected composite results carry fewer fields than the intermediate records. Byte counts describe these test representations only. Production envelopes, model usage, actual HTTP traffic, live latency and vendor MCP equivalence remain unmeasured. No candidate is promoted by these results.

Run the [baseline command](baseline.md) with the additional files below. Inspect HUGR_GROUPING_PAIRED in the verbose output.

- `packages/pagerduty/src/tools/tl_alert_grouping_diagnosis/collect.test.ts`
- `packages/runtime/test/utility/grouping-pilot.test.ts`

## Additional paired trials with batching

[Eight SDK replays](../../packages/runtime/test/utility/workflow-pairs.test.ts) keep the scoped starting keys, expected answer fields and provider script fixed. The control performs ordinary reads and computes the answer in the test client. A second control batches up to three independent reads when it already knows all their keys. This is a hypothetical batch facility, not a claim about vendor support. The composite derives later keys inside the tool. The replay checks all paths, query objects and call counts after each run. Each path got 8 of 8 projected answers right.

| Question | Cases | Individual MCP calls | Batched MCP calls | Composite MCP calls | Logical reads on each path |
| --- | ---: | ---: | ---: | ---: | ---: |
| Explicit Vercel deployment, required check and serving alias | 3 | 9 | 3 | 3 | 9 |
| Sentry release with overlapping issue pages or a timeout | 2 | 8 | 4 | 2 | 8 |
| Stripe transaction links with a second dispute page, timeout or chronology conflict | 3 | 12 | 6 | 3 | 12 |
| Total | 8 | 29 | 13 | 8 | 29 |

| UTF-8 bytes, summed over eight fresh clients | Individual | Batched | Composite |
| --- | ---: | ---: | ---: |
| Discovery | 2,856 | 3,976 | 4,344 |
| Arguments | 1,689 | 1,861 | 470 |
| SDK results | 3,711 | 3,071 | 1,706 |

The composite costs more to discover in aggregate. Vercel ties the batch on calls because all three keys are available at the start. The release cursor and transaction references require another round in the other two workflows. In these examples the client scripts implement only the stated cases. Discovery contains one synthetic tool per route. No model chose a tool, and no live provider, token, network byte, context caching or latency measurement is implied. The earlier grouping experiment uses a different control and is reported separately.

Run from packages/runtime with the frozen workspace dependencies installed.

```sh
../../node_modules/.bin/vitest run --config vitest.config.ts --reporter=verbose test/utility/workflow-pairs.test.ts
```

Each HUGR_PAIRED record contains the three answers and the counters. Only the normalized scoped reader fixtures are exercised. No production server registers a generic query tool or exposes the pilots.
