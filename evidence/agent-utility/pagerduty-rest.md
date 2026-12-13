# PagerDuty grouping through an isolated MCP client

What grouping rule applies to Checkout, and how long does it group alerts? The host binds one known service ID and name before the request. The caller supplies only the name. This test exercises the official MCP client, the local runtime and an injected GET reader with synthetic replies. It cannot contact PagerDuty or read credentials.

From a workspace with dependencies installed, run

```sh
pnpm --filter @hugr/mcp-runtime run demo:pagerduty
```

| Synthetic reply | Client display | Logical GETs |
| --- | --- | ---: |
| Time grouping, 600 seconds | `time:600` | 3 |
| Time grouping until incident resolution | `until_resolved` | 3 |
| Content grouping shared by two services | `strategy_only`, `content_based` | 3 |
| Empty list, total zero | `absent` | 2 |
| Empty list, unknown total | `list_incomplete`, `coverage_unknown` | 2 |
| Two settings across two pages | `multiple_settings` | 3 |

Each scenario uses one MCP tool call. The [script](../../packages/runtime/test/utility/pagerduty-rest.ts) checks every requested path and query after the call. The [SDK tests](../../packages/runtime/test/utility/pagerduty-rest.test.ts) check the text, structured evidence and operator display. A supported display can explain an unresolved question. Absence applies only to listed settings for this service.

## Contract and choices

The [pinned PagerDuty REST specification](https://github.com/PagerDuty/api-schema/blob/adc095352b94db9b3c6392733c9ac18e18c21186/reference/REST/openapiv3.json) defines the service detail, alert grouping settings list and setting detail operations. The [collector](../../packages/pagerduty/src/tools/tl_alert_grouping_diagnosis/collect.ts) uses a separate entry point for these replies. The [earlier comparisons](holdout.md) keep their original normalized fixtures and task inputs.

1. Check the name locally before reading `/services/{id}`. Require both ID and name in the reply. Service discovery and its cost are outside this scoped test.
2. Request `/alert_grouping_settings` with `service_ids[]`, `total=true` and `limit=100`. Follow opaque `after` cursors for at most four pages. Require a matching numeric total and terminal page to conclude coverage. This conservative rule can withhold an answer if a provider omits the count. Stop on repeated cursors, duplicate IDs, inconsistent totals or a missing service association.
3. Read `/alert_grouping_settings/{id}` only for one unambiguous setting. Compare ID, strategy and the complete unordered service membership. The pilot accepts up to 1,000 distinct service references per setting. It suppresses other service identities, raw fields and cursors.
4. For the standalone `AlertGroupingSetting` time strategy, use `config.timeout` in seconds. Accept 60 through 86,400 and the documented special value zero for incident resolution. A conflicting list timeout invalidates the result. Other strategies expose only the strategy here. Rolling windows and recommendations need separate semantics.

The [provider tests](../../packages/pagerduty/src/tools/tl_alert_grouping_diagnosis/rest.test.ts) also cover cancellation, malformed data, changing membership and partial reads. No HTTP adapter, account permissions, provider behavior, model accuracy, latency or token savings are qualified by this demo. The public registry stays unchanged. An authorized sandbox remains necessary for live qualification.
