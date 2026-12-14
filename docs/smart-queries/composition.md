# Compose Smart Queries with an MCP agent

Try the [credential-free build example](preview.md). In Studio, open **Exchange** to search agent queries. Open a plan to [edit its checks](studio-composer.md) or choose **Copy request**. For deferred reads, see [collection on demand](1.4.md). The snapshot commands below retain startup collection.

## Select the authorized sources

An operator prepares a [provider selection](../../packages/runtime/providers/README.md) with options and read-only permissions. Keep credentials in the host environment. The host collects **the entire selection once at startup**, even when a plan uses a subset. Configure only the required sources. Provider requests may cost money. The composition path uses startup snapshots and rejects automatic refresh. Reconnect to recollect.

| Server arguments | What the client can call |
| --- | --- |
| `--compose /absolute/selection.json` | Selected diagnostics and the catalog, validation and execution tools |
| `--compose /absolute/selection.json build_growth` | Only `smart_query_saved` with `{}` |
| `--compose /absolute/selection.json /absolute/request.json` | Only `smart_query_saved` for the reviewed request, with `{}` |
| `--compose /absolute/selection.json build_growth --with-details` | The saved query and its individual diagnostics. Also accepts a request path in place of the template. |

For a fixed question, call `smart_query_saved` once and compare the returned checks and scope with the request. Discovery lists the component diagnostics and, for custom plans, a summary of the fields. Filter values appear in the result. A match on field names alone does not establish matching criteria.

Enable `--with-details` only when the client may inspect the individual reports and use their allowed arguments independently, including steps skipped by a condition. For example, if the result already shows that the build slowed, open the build diagnostic only when you need the full stage breakdown. Repeating the same snapshot cannot close a gap in source coverage.

Use `--query-catalog` for all templates and their plans before selecting a provider. The eight Studio recipes use a separate schema. The diagnostic compositions reuse qualified tools. Neither mode adds entries to the offline inventory.

## Agent workflow

1. Call `smart_query_catalog` with `{}`. It lists selected IDs and MCP names and filters templates to the available sources. Pass `{"template":"build_growth"}` to inspect that plan.
2. Call `smart_query_validate` with a template request or a plan. Check `findings.valid`, `reason` and the zero-based `step`. Validation checks the advertised contracts without invoking a diagnostic. A diagnostic can still reject a query at execution when evidence is insufficient.
3. Call `smart_query_run` with the same request. Check the plan digest, outcome, alignment and per-source evidence. Request a specific diagnostic only if a detail you need is missing.

For example, this request checks whether artifact growth exceeded 20 bytes and any stage slowed by more than 60 seconds in the same project. The synthetic fixture has 30 bytes of growth and a maximum slowdown of 50 seconds, so the combined condition is `not_observed`.

```json
{
  "plan": {
    "version": 1,
    "match": "all",
    "align": ["project"],
    "steps": [
      {
        "id": "vercel/artifact_storage_audit",
        "checks": [
          { "field": "complete", "op": "eq", "value": true, "guard": true },
          { "field": "knownGrowth", "op": "gt", "value": 20 }
        ]
      },
      {
        "id": "vercel/build_cache_health",
        "checks": [{ "field": "rows[].deltaSeconds", "op": "gt", "value": 60 }]
      }
    ]
  }
}
```

## Version 1 semantics and limits

[Version 2](engine-v2.md) supports two to six sources, same-row filters, aggregates, dependencies and explicit alignment. Version 1 checks on one array may match different rows.

- Select two to four distinct source IDs from the startup registry. Each step accepts up to four checks and optional `args` matching the selected diagnostic's input schema. Leave host-bound fields out. Each step needs at least one non-guard check.
- Use field names from `findings.answer`. Compare scalar values with `eq`, numbers with `gt` or `lt`, and array sizes with `count_gt`. Use `rows[].field` for an existential check. Two such checks may match different rows. Replace a numeric `value` with `"than":"baseline.declineRate"` to compare `recent.declineRate` with the same metric in another group of the same answer.
- `match` applies to all non-guard checks across all steps. Choose `all` or `any`. A failed guard, missing comparison value, uncertain row match or failed alignment makes the outcome `inconclusive`. An invocation error fails the whole query. There is no remediation or arbitrary expression evaluation.
- `align` checks up to four common scalar paths for exact equality across sources. Verify provider identities, business scope, units and time windows independently. A matching alias alone cannot establish identity. `observed` and `not_observed` refer only to the selected evidence. Neither establishes causation or complete coverage.
- Keep plans containing private arguments local. The server accepts no credentials, provider configuration or file paths as composition controls over MCP. Diagnostic calls use the existing argument and observation size limits.
