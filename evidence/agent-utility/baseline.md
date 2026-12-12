# Imported workflow characterization and conventional control

Base [1f2dcdb](https://github.com/gustavomhss/hugr_mcp/commit/1f2dcdb1af0cc4e923b89703bb3d5faf5c5d7d24) includes the three offline additions in PR #42. The 93 registered snapshots and all imported handlers stay unchanged by this baseline.

## Frozen observations

Each row is a comparison of a specific answer field against the policy in [the pilot contracts](../../docs/agent-utility.md). The inputs deliberately exercise known failure paths. The proportions describe only these cases. Read counts include failed logical operations against a synthetic provider, with no live network access.

| Imported handler | Cases | Logical reads | Matches | Divergences requiring correction |
| --- | ---: | ---: | ---: | --- |
| [PagerDuty](../../packages/pagerduty/src/tools/tl_alert_grouping_diagnosis/utility.test.ts) | 4 | 14 | 2 | List timeout and failed detail both produce absence. A successful empty list and a configured time window are the controls. |
| [Vercel](../../packages/vercel/src/tools/tl_check_gated_promotion/utility.test.ts) | 7 | 37 | 3 | Empty, registered, skipped and canceled produce PASS. The fixture requires the tests check and grants no waiver. Missing means unknown. Registered, running, skipped, failed and canceled block. Only succeeded passes. |
| [Sentry](../../packages/sentry/src/tools/tl_release_regression_analysis/utility.test.ts) | 3 | 3 | 1 | Timeout and unavailable collapse to no_data. Confirmed nonexistence is the control. These are injected exceptions at the logical read boundary. |
| [Stripe](../../packages/stripe/src/tools/tl_transaction_dispute_evidence_chain/utility.test.ts) | 3 | 9 | 2 | A failed dispute list appears absent. A complete empty list and a linked dispute are the controls. |

All 17 imported projections are pinned to guard the historical comparison. Nine diverge from the required answer. The expected correction is a separate literal in each fixture. A candidate must satisfy the required answer even if the frozen legacy implementation still diverges. The replay verifies paths, query objects and read counts outside the handler so a swallowed exception cannot hide an unexpected call.

## Conventional grouping control

The [fixture client](../../packages/runtime/test/utility/grouping-control.ts) runs a scripted sequence through the official MCP SDK and in-memory transport. It starts with Checkout, uses the service ID returned by the first tool and obtains the setting ID from the list. It omits the redundant service-detail read. The four cases use identical source observations to the corresponding imported replay.

| Scenario | Required answer | MCP calls | Logical reads | Argument bytes | Result bytes |
| --- | --- | ---: | ---: | ---: | ---: |
| Configured | time:300 | 3 | 3 | 55 | 774 |
| Complete empty | absent | 2 | 2 | 37 | 457 |
| List timeout | list_unavailable | 2 | 2 | 37 | 448 |
| Failed detail | detail_unavailable | 3 | 3 | 55 | 614 |

The synthetic three-tool discovery result is measured separately. Bytes are UTF-8 lengths of JSON-serialized argument objects and SDK results. The control is a local one-read-per-operation decomposition. It makes no claim about a particular vendor MCP client. The grouping-count snapshot answers a different question and is ineligible for this comparison. Model tokens, agent rounds, real HTTP requests and provider latency remain unmeasured.

## Reproduction

After the frozen development install, run from the repository root.

```sh
pnpm exec vitest run --reporter=verbose \
  packages/pagerduty/src/tools/tl_alert_grouping_diagnosis/utility.test.ts \
  packages/vercel/src/tools/tl_check_gated_promotion/utility.test.ts \
  packages/sentry/src/tools/tl_release_regression_analysis/utility.test.ts \
  packages/stripe/src/tools/tl_transaction_dispute_evidence_chain/utility.test.ts \
  packages/runtime/test/utility/grouping-control.test.ts
```

The provider and runtime suites in Foundation also discover these tests. Inspect HUGR_LEGACY_REPLAY and HUGR_GROUPING_CONTROL records. The fixtures never enter the production registry.
