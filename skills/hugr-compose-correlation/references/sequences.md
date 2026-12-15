# Local sequence authoring

Run from `packages/runtime` in a source checkout with dependencies installed. Use absolute paths to the private host JSON and query. Discovery, planning and saving perform no provider reads.

```sh
node bin/local-pilot.mjs find "$host" "$question"
node bin/local-pilot.mjs schema "$host" correlate
node bin/local-pilot.mjs plan "$host" "$query" "$reads"
```

Inspect the matching `by` contract. Use stream names in steps and measurement IDs in `use`. Orders, services and revisions need both streams across 2–4 steps. Applications need 3–4 distinct streams across 3–6 steps. Keep one UTF-8 YAML or JSON mapping within 32 KiB. Use `output: {view: summary}` for totals alone. Row page sizes range from 1 to 100.

Set `reads=0` for both synthetic hosts below. For remote plans use the authorized read allowance. Verify `ready`, `route: linked`, the match and output. When asked to save, use a fresh private file and check the exit status.

```sh
saved="$(mktemp)" && node bin/local-pilot.mjs save "$host" "$query" "$reads" > "$saved"
```

## Recoveries by served revision

With `host="$PWD/examples/pilot/shop.json"`, a failed attempt must follow a request within 30 seconds and a capture must follow that failure within 120 seconds. Only recovered orders qualify.

```yaml
question: investigate_payment_failure
use: [payment_outcome, release_exposure]
operation: correlate
by: order
sequence:
  - {from: requests, revision: any}
  - {from: attempts, state: failed, withinSeconds: 30}
  - {from: attempts, state: captured, withinSeconds: 120}
outcome: recovered
groupBy: revision
output: {view: rows, fields: [ref, revision, trace], limit: 50}
```

## Incident openings after a deployment

With `host="$PWD/examples/pilot/services.json"`, count each service once even if multiple incidents opened within 15 minutes. Group services by team.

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
output: {view: rows, fields: [ref, tier, trace], limit: 50}
```
