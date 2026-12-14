# Which services had an incident after a production deployment?

Use the same [sequence operator](correlation.md) as the checkout queries. Here the host binds project and service identities. The result counts distinct services and shows when the events occurred. An incident opening alone cannot establish customer impact or blame a deployment.

## Run the local example

From `packages/runtime` after the [source install](yaml.md), try the [service fixture](../../packages/runtime/examples/pilot/services.json) and [declaration](../../packages/runtime/providers/pilot/planner/examples/service-incidents.yaml).

```sh
host="$PWD/examples/pilot/services.json"
query="$PWD/providers/pilot/planner/examples/service-incidents.yaml"
node bin/local-pilot.mjs find "$host" 'Incidentes após deploy'
node bin/local-pilot.mjs plan "$host" "$query"
node bin/local-pilot.mjs run "$host" "$query"
```

```yaml
question: investigate_incident_blast_radius
use: [deployment_outcome, service_impact]
operation: correlate
by: service
sequence:
  - {from: deployments, outcome: succeeded}
  - {from: incidents, event: opened, withinSeconds: 900}
outcome: any
groupBy: team
output:
  view: rows
  fields: [ref, tier, trace]
  limit: 50
```

Two of the three services match. The catalog service has two incidents after its deployment and contributes once. Billing matches at exactly 900 seconds. Search has an incident before its deployment. Reversing the two steps and moving the window to the new second step selects search instead.

The service contract accepts `succeeded` or `failed` deployment outcomes, incident openings and grouping by `team` or `tier`. Use `outcome: any` because the service has no terminal payment-like classification. Each step after the first requires a positive gap in whole UTC seconds. Choose a two-to-four-step sequence containing both sources. Add a failed deployment before the success to look for incidents after successful retries on the same service. This does not establish that the deployments used the same revision.

Inspect the summary via `smart_query_saved` and retrieve the selected event witnesses via `smart_query_page`. Each trace contains one sequence of aliases and timestamps. The summary includes up to twelve groups and reports how many it omits. Both events must be inside the selected interval. The test compares observed event times, so a deployment just before the interval ends may have less than 900 seconds of follow-up.

## Bind the two APIs

For an approved production selection, replace the local fixture with private host JSON. The following example uses illustrative IDs and timestamps.

```json
{
  "serviceHistory": {
    "scope": {
      "environment": "production",
      "start": 1750000000,
      "end": 1750003600,
      "complete": {"deployments": false, "incidents": false}
    },
    "pagerduty": {"region": "us"},
    "mappings": [
      {"ref": "catalog", "team": "store", "tier": "critical",
       "teamId": "team_example", "projectId": "prj_catalog", "serviceId": "PCATALOG"}
    ]
  }
}
```

- Each mapping pairs one production Vercel project with one PagerDuty service. Use one to eight mappings. Repeated aliases, projects or service IDs are invalid. The host must verify service ownership and production isolation. The query cannot select accounts, supply endpoints or override the mapping.
- Use a past interval of up to 31 days, inclusive start and exclusive end in UTC seconds. Confirm both coverage flags independently before setting them to true. Partial history, missing outcome data or unknown states withhold totals and rows. A collection error closes the attempt. Restart the session to retry.
- The existing [Vercel deployment reader](https://vercel.com/docs/rest-api/reference/endpoints/deployments/list-deployments) traverses retained production history for the chosen project and may fetch individual failure details. Deployment creation and completion times differ. Authorize the project history before enabling reads. Only outcomes in the selected interval participate. The [PagerDuty incidents API](https://github.com/PagerDuty/api-schema/blob/main/reference/REST/openapiv3.json) supplies creation times filtered by service and interval. A current health snapshot cannot supply these events.
- Use host-only read credentials in `VERCEL_TOKEN` and `PAGERDUTY_API_TOKEN`. Set the applicable PagerDuty region (`us` or `eu`). Pass a final integer read allowance for `plan`, `save`, `run` or `serve`. Default zero. Allow at least two reads per mapping. Both providers and all pages share a ceiling of 32. The Vercel reader bounds history to eight list pages and 48 attempts per project. The incident reader accepts up to 500 incidents per service, subject to the shared budget.
- Planning and saving perform no provider reads. Execution can incur provider costs. The first summary collects one snapshot. Later calls reuse it for up to five minutes. The receipt includes per-provider reads, normalized counts and an evidence digest.

The API integration tests use simulated paginated provider responses. The CLI example above uses local synthetic records.
