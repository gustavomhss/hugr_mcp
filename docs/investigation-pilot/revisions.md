# Which deployed revisions served a successful request and then an error?

The [revision query](../../packages/runtime/providers/pilot/planner/examples/revision-errors.yaml) uses a Vercel production deployment and two Sentry request observations. It requires the same project and commit for all three events. The first request must succeed within five minutes of deployment. The error must follow that request within ten minutes. Other requests can occur between the selected events.

```yaml
question: investigate_deployment_regression
use: [deployment_outcome, release_exposure]
operation: correlate
by: revision
sequence:
  - {from: deployments, outcome: succeeded}
  - {from: traffic, result: ok, withinSeconds: 300}
  - {from: traffic, result: error, withinSeconds: 600}
outcome: any
groupBy: project
output:
  view: rows
  fields: [ref, project, trace]
  limit: 50
```

## Run it locally

From `packages/runtime` after the [source install](yaml.md), try the [synthetic snapshot](../../packages/runtime/examples/pilot/revisions.json).

```sh
host="$PWD/examples/pilot/revisions.json"
query="$PWD/providers/pilot/planner/examples/revision-errors.yaml"
node bin/local-pilot.mjs find "$host" 'Deploy e erros na nova versão'
node bin/local-pilot.mjs plan "$host" "$query"
node bin/local-pilot.mjs run "$host" "$query"
```

One of the three revisions matches. The trace for `shop-a` contains deployment `d1` at 1100, successful request `q1` at 1145 and error `q2` at 1160. The second error contributes no extra revision. Change the last bound to 14 seconds to see zero matches. Use `serve` and `smart_query_page` for trace rows.

The population includes distinct project revisions observed in either stream. Multiple deployments of the same commit in one project share a revision. A match identifies a sequence to review. Establishing a regression needs denominators, controls and other evidence.

## Use the API binding

Replace the local example with a private host file for approved projects. The timestamps and IDs below are illustrative.

```json
{
  "revisionHistory": {
    "scope": {
      "environment": "production",
      "start": 1750000000,
      "end": 1750001200,
      "complete": {"deployments": false, "traffic": false}
    },
    "sentry": {"region": "global"},
    "mappings": [
      {"project": "shop", "team": "store",
       "teamId": "team_example", "projectId": "prj_shop",
       "organization": "store", "sentryProjectId": "51", "projectSlug": "shop"}
    ]
  }
}
```

- Verify each one-to-one project mapping. Supply one to eight pairs. Each Vercel project must represent one repository throughout the interval. The host supplies read-only access through `VERCEL_TOKEN` and `SENTRY_AUTH_TOKEN`.
- The Vercel reader walks retained production history to locate outcome timestamps and full Git SHAs. Authorize access to that project history. The Sentry project must record structured string attributes `release_event=served`, `request_id`, `revision` and `with_error` (`true` or `false`). Use an opaque unique request ID, the actual serving commit's full 40- or 64-digit hexadecimal SHA and the request timestamp. An abbreviated SHA or a release label cannot establish identity.
- The join uses the Vercel project identifier and a shared case-normalized commit alias. The result exposes opaque references. Revisions from different project mappings remain separate even at identical timestamps with identical SHAs.
- Use UTC seconds in a past interval up to 31 days, inclusive start and exclusive end. Set each coverage flag to true only after verifying the population, retention, ingestion and sampling. Missing coverage withholds the total and rows. Invalid records, repeated identities or an exhausted read budget fail collection.
- Append a read allowance to the launcher command. Planning and saving make zero provider calls. Execution may incur costs. Allow at least two reads per project pair with a shared ceiling of 32. Vercel bounds list history to eight pages and 48 attempts per project. Sentry bounds traffic to eight pages and 800 records per project. The MCP session reuses its first successful snapshot for five minutes.

The automated API tests use simulated paginated responses. The local example requires no accounts.

## How the catalog provides the contract

[entities.json](../../packages/runtime/providers/pilot/catalog/entities.json) is a reviewed file in the source tree. Each entry chooses a population, identity, dimensions, two to four compatible streams and allowed questions. The compiler uses these to build validation, discovery, group names, row projections and the MCP output schema. The service, revision and [application](applications.md) entries use the same collection, matching and reporting code.

Adding a combination of supported streams and keys can be a data change. A new event source still needs a bounded reader and an approved identity rule. The host owns project mappings. Query authors cannot supply URLs, code, credentials or alternate identity functions. Financial reconciliation remains specific to orders.
