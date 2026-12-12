# Sentry release health and issue context

Did the observed session crash rate change between two versions during the same hours? The caller provides the baseline and candidate versions. The host binds the organization, project ID and slug, environment and UTC window. The [pilot](../../packages/sentry/src/tools/tl_release_regression_analysis/rest.ts) uses synthetic GET responses through the official MCP client. It cannot read credentials or access a Sentry account.

From an installed workspace, run

```sh
pnpm --filter @hugr/mcp-runtime run demo:sentry
```

## Measured cases

| Synthetic observations | Result | Logical reads per arm |
| --- | --- | ---: |
| 100 to 1,000 sessions, both at 1%, one new group and one resolution link | Same rate | 3 |
| Same traffic change with 10,000 new groups and 10,000 links | Same rate, both counts retained | 3 |
| 1% to 3%, no new groups | Higher by 2 percentage points | 3 |
| 1% to 0.5%, 200 new groups | Lower by 0.5 percentage points | 3 |
| Only baseline returned | Incomplete, baseline retained | 3 |
| Missing hour | Window mismatch | 3 |
| No candidate sessions | Rate unavailable | 3 |
| Resolution links timed out | Higher rate, links unknown | 3 |
| Session statistics timed out | Rates unknown, issue context retained | 3 |
| Release lookup returned not found | Release not found | 1 |
| Release lookup timed out | Release timeout | 1 |

[SDK tests](../../packages/runtime/test/utility/sentry-rest.test.ts) check the two paths against explicit expectations. Each delivered 11/11, with 11 MCP calls and 29 logical reads. Both use the same evaluator and reduced evidence. The batch relies on a client calculation. The composite also returns a server answer which the client verifies.

The [demo](../../packages/runtime/test/utility/sentry-demo.ts) measured 5,504 bytes for the composite and 5,317 for the batch (+3.52%) in UTF-8 JSON of the MCP content array. This excludes structured content, tools and transport. No size or call advantage was observed over a batch with the evaluator installed. No model, token or latency result follows from these counts.

## Reading the result

1. Check the [candidate release](https://docs.sentry.io/api/releases/retrieve-an-organizations-release/) and require exactly one matching project by both ID and slug. Use only that project's new group count. A missing release and a failed lookup stop collection with separate states.
2. The [project resolution endpoint](https://github.com/getsentry/sentry/blob/3c207db633af9ae14ad137251f8b79f9b8d902ec/src/sentry/issues/endpoints/project_issues_resolved_in_release.py) is experimental. Its [selection logic](https://github.com/getsentry/sentry/blob/3c207db633af9ae14ad137251f8b79f9b8d902ec/src/sentry/api/helpers/releases.py) includes links to release commits. Count distinct associated issues only from an array of at most 10,000 valid rows with matching project identity. Reject duplicates and paginated shapes. The array cannot prove all issues were fixed. There is no subtraction of these links from new groups. The [earlier pilot](read-pilots.md) used independently supplied comparable counts.
3. Read both [session cohorts](https://docs.sentry.io/api/releases/retrieve-release-health-session-statistics/) together, repeating field and groupBy parameters. Request session count and session crash rate grouped by project, environment and release. Only two keys are expected. Request space for a third to detect overflow. Require the exact filter, matching UTC boundaries, 1 to 168 consecutive hourly buckets, positive denominators, matching series sums and non-null rates for a comparison. A missing version remains unobserved. Never fill missing groups with zero.
4. Compare the reported fractions before rounding the displayed percentage-point difference to 12 significant digits. Counts of issues describe release associations separately from time-bounded session populations. The rate direction alone cannot establish statistical significance, population equivalence, instrumentation completeness, regression causality or release readiness.

[Provider tests](../../packages/sentry/src/tools/tl_release_regression_analysis/rest.test.ts) cover scope conflicts, malformed and incomplete responses, cancellation and evidence preservation. Fixtures exercise a projection of the API. They cannot validate live response shapes, truncation, permissions or collection latency. No registry entry or imported handler changed.
