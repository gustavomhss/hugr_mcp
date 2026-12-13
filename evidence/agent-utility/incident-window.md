# Incident and release window pilot

**Isolated experiment.** [The composition](../../packages/runtime/src/candidates/incident-window.ts) reuses the existing [PagerDuty change association](../../packages/pagerduty/src/tools/tl_deployment_rca/snapshot.ts) and [Sentry request error comparison](../../packages/sentry/src/tools/tl_deploy_regression_report/snapshot.ts). It has no public descriptor, registry entry, account access or provider SDK binding.

An operator starts with two aliases, one incident and one release. A host supplies the service to project mapping, comparison population key, UTC interval, capture time, clock tolerance and review thresholds. It must confirm that the release time denotes the relevant deployment and the incident time denotes the recorded event. Neither is a proxy for failure onset. A request cannot override those bindings.

Three independent reads resolve the incident, the deployment time and the selected changes. A fourth read uses the verified deployment time to construct the largest pair of equal, adjacent traffic windows inside the host interval. The earlier window excludes the deployment second. The later window includes it. Each source must echo its scope, and the traffic source must also echo the comparison key, release and derived bounds. The host owns reader deadlines and cancellation. Tests use injected, normalized replies only.

## Example

A deployment and a configuration change share second 1100. The incident opens at 1110. The earliest observed failing request was at 1040. A third change at 1112 lies within the three-second clock tolerance of the incident. Errors rose from 2 to 20 while requests rose from 100 to 1,000. Both windows have a 2% affected-request share. The result retains all three changes, the earlier error and a zero basis point difference. No change is selected as the cause.

## Boundaries

- Only the earliest observed error inside the compared windows is reported. Missing earlier timestamps, incomplete coverage and clock uncertainty constrain the answer.
- Unknown traffic, no baseline duration and insufficient traffic remain separate. Missing changes do not erase a valid rate comparison. An invalid release prevents the dependent read.
- A single normalized selection supports up to 24 change aliases and 31 days. The host must identify incomplete selections and comparable request populations. A source identity mismatch discards that source.
- The timeline and rate evidence carry independent meanings. There is no combined risk score, attribution, rollback recommendation or claim of a real model improvement.

Run the [fixture tests](../../packages/runtime/test/incident-window.test.ts) from packages/runtime.

```sh
../../node_modules/.bin/vitest run --config vitest.config.ts test/incident-window.test.ts
../../node_modules/.bin/tsc --noEmit -p tsconfig.json
```
