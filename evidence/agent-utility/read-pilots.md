# Four isolated read pilots

The [frozen baseline](baseline.md) records nine discrepancies in seventeen intentionally selected situations. The four separate collectors reproduce the required answer fields in all seventeen synthetic cases. This is regression evidence for those specific distinctions. No legacy body, public runtime entry or qualification has changed.

The [reader](../../packages/kernel/src/ports/observations.ts) accepts only an injected GET operation. It checks cancellation before and after each read, validates observations, and passes through a closed set of source failure reasons. Unknown exceptions yield unavailable. Provider binding, authorization, source-specific pagination and timeout enforcement are pending. The tests use no accounts or network.

| Collector | Scope under test | Limitations before qualification |
| --- | --- | --- |
| [PagerDuty](../../packages/pagerduty/src/tools/tl_alert_grouping_diagnosis/collect.ts) | One exact service and setting. Unknown completeness, multiple settings, mismatched IDs and failed reads stay distinct. | Only one bounded page. The reader must report coverage. A confirmed empty selection says nothing about account defaults. |
| [Vercel](../../packages/vercel/src/tools/tl_check_gated_promotion/collect.ts) | Explicit project, deployment, branch and required check names. A ready production target needs positive evidence for each mandatory check. | No branch discovery or alias assessment. Reader must supply a complete flag for the list. PASS is scoped to these checks and never authorizes a deployment. |
| [Sentry](../../packages/sentry/src/tools/tl_release_regression_analysis/collect.ts) | Distinguish release lookup failures, retain magnitude, refuse a delta on incomplete or inconsistent project scopes. | Success tests use synthetic project-scoped aggregates. A real reader must verify comparable populations, deduplication and pagination. No causal attribution. |
| [Stripe](../../packages/stripe/src/tools/tl_transaction_dispute_evidence_chain/collect.ts) | Verify typed references in both directions. Preserve matched authorization when the dispute list fails. Accept multiple matches and mark incomplete pages. | One page of ten at most. No settlement, amounts or financial judgment. |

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
