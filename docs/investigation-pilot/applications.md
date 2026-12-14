# Which applications saw errors, failed payments and an incident after a deploy?

Select any three or all four sources in a single YAML declaration. The host maps each production application to its own projects, service and dedicated checkout. Only the selected readers run. The report counts each application once and keeps a trace of one matching sequence.

## Try both questions on the same data

From `packages/runtime` after the [source install](yaml.md), use the [synthetic snapshot](../../packages/runtime/examples/pilot/applications.json).

```sh
host="$PWD/examples/pilot/applications.json"
examples="$PWD/providers/pilot/planner/examples"
node bin/local-pilot.mjs find "$host" 'Deploy na nova versão, incidente e falha de pagamento'
node bin/local-pilot.mjs run "$host" "$examples/application-incidents.yaml"
node bin/local-pilot.mjs run "$host" "$examples/application-payments.yaml"
```

The [three-source query](../../packages/runtime/providers/pilot/planner/examples/application-incidents.yaml) finds `shop` and `billing`. A successful Vercel deployment precedes a Sentry error on the same revision, then PagerDuty opens an incident. The error on `portal` came from a different revision.

The [four-source query](../../packages/runtime/providers/pilot/planner/examples/application-payments.yaml) also requires a successful request before the error and a failed Stripe payment within 60 seconds after the error. Only `shop` matches. Its two failures count once. The failure on `billing` arrived after 61 seconds. Change just that bound to 61 to include it.

```yaml
question: investigate_payment_failure
use: [deployment_outcome, release_exposure, payment_outcome, service_impact]
operation: correlate
by: application
sequence:
  - {from: deployments, outcome: succeeded}
  - {from: traffic, result: ok, withinSeconds: 120}
  - {from: traffic, result: error, withinSeconds: 300}
  - {from: payments, state: failed, withinSeconds: 60}
  - {from: incidents, event: opened, withinSeconds: 900}
outcome: any
groupBy: tier
output:
  view: rows
  fields: [ref, tier, trace]
  limit: 50
```

## Compose a different sequence

| Provider | Capability in `use` | Stream | Event filter |
| --- | --- | --- | --- |
| Vercel | `deployment_outcome` | `deployments` | `outcome` of `succeeded` or `failed` |
| Sentry | `release_exposure` | `traffic` | `result` of `ok` or `error` |
| PagerDuty | `service_impact` | `incidents` | `event` of `opened` |
| Stripe | `payment_outcome` | `payments` | `state` of `failed` or `captured` |

Use three to six steps and list each participating capability once. Steps may repeat. Each gap is measured from the previous matched event in whole UTC seconds, inclusive from 1 through `withinSeconds` (maximum 2,592,000). Other events may occur between matches. All deployment and request steps must share one revision, even across intervening events. Incidents and payments establish only application and time. Two payments may belong to different customers. The trace alone cannot establish causality or loss. For a commercial order identity use [checkout correlation](correlation.md).

Choose `investigate_incident_blast_radius`, `investigate_deployment_regression` or `investigate_payment_failure` as the question. Group by `team` or `tier`. Keep `outcome: any`. Use `view: summary` alone for totals or project fields from `ref`, `team`, `tier` and `trace` for rows. With `serve`, call `smart_query_saved` then `smart_query_page`. Each trace step has a stream, an opaque reference, a timestamp and, where applicable, a revision alias.

## Use private API bindings

Replace the sample IDs and UTC window in this host file before planning. Keep credentials in the host environment. Confirm production isolation, ownership and coverage independently before marking each stream complete.

```json
{
  "applicationHistory": {
    "scope": {
      "start": 1750000000, "end": 1750001000, "environment": "production",
      "complete": {"deployments": false, "traffic": false, "incidents": false, "payments": false}
    },
    "pagerduty": {"region": "eu"},
    "sentry": {"region": "de"},
    "mappings": [{
      "ref": "shop", "team": "store", "tier": "critical",
      "teamId": "team_demo", "projectId": "prj_demo",
      "serviceId": "PSHOP",
      "organization": "store", "projectSlug": "shop", "sentryProjectId": "51",
      "stripe": {"connectedAccount": "acct_demo", "dedicatedCheckout": true, "live": true, "currency": "BRL"}
    }]
  }
}
```

- Configure one to eight applications with distinct provider identities. The keys in `scope.complete` declare the configured streams. For a host without Stripe, remove both `payments` and each `stripe` mapping. A four-source host can also run a three-source query without credentials for the omitted provider.
- Use the [Vercel and Sentry instrumentation](revisions.md) with full commit SHAs and [PagerDuty service mapping](services.md). Set the selected credentials in `VERCEL_TOKEN`, `SENTRY_AUTH_TOKEN`, `PAGERDUTY_API_TOKEN` and `STRIPE_SECRET_KEY`. Stripe requires a dedicated, single-currency live checkout. Omit `connectedAccount` for the platform itself. Only failed and captured PaymentIntent transitions participate. No order metadata is needed for this binding.
- Use a past interval including start and excluding end, up to 31 days. When selecting Stripe, start within the last 30 days and limit the interval to 14 days. An incomplete selected stream withholds totals and rows. A failed collection requires a fresh session.
- Append a read allowance to `plan`, `save`, `run` or `serve`. Planning and saving perform zero reads. Execution may incur costs. Budget at least one read per selected provider per application plus pagination. All concurrent readers share one cap of 32 requests. The first summary returns counts and an evidence digest. Subsequent calls reuse the snapshot for up to five minutes.
- A snapshot accepts up to 1,000 applications and 20,000 events per stream. The matcher stops with `correlation_work_limit` above two million event visits, including repeated scans across revisions. Narrow the window if this happens.

[Integration tests](../../packages/runtime/providers/pilot/host/application.test.mjs) exercise the four triples, the full quartet, cancellation, scope checks, pagination and typed MCP output with simulated APIs and synthetic records.
