# Parallel read pilots

Run the isolated comparison with workspace dependencies installed.

```sh
pnpm --filter @hugr/mcp-runtime run demo:parallel
```

The [first experiment](../../packages/runtime/test/utility/parallel-session.ts) uses one in-memory official SDK session, four calls in flight and 13 simulated reads. Each test invocation yields once so overlap can be observed deterministically. The server uses its existing admission limit. A simulated Vercel alias timeout leaves its known blocker intact, and the other three calls return independently. This exercises concurrency and isolation. It does not measure production throughput or latency.

| Parallel call | Observation |
| --- | --- |
| Stripe Issuing | Two matching disputes across two pages |
| Vercel checks | Blocker known, alias unavailable |
| Sentry release health | Higher observed session crash rate |
| PagerDuty and Sentry | First qualifying hour after the change |

## Two independent comparisons

The [second experiment](../../packages/runtime/test/utility/parallel-demo.ts) runs the two scenario suites concurrently, with a fresh client and separate readers for each arm. Every case uses one MCP call per arm. SDK tests check literal outcomes, evidence parity and text delivery.

| Suite | Composite | Batch | Simulated reads per arm | Composite content bytes | Batch content bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Stripe references](../../packages/runtime/test/utility/stripe-rest.test.ts) | 10/10 | 10/10 | 27 | 7,167 | 7,038 |
| [Incident timeline](../../packages/runtime/test/utility/timeline.test.ts) | 10/10 | 10/10 | 30 | 8,760 | 8,564 |

The composite supplies a server answer. Both paths use the same evaluator on the client. The additional answer cost 1.83% and 2.29% respectively in UTF-8 JSON of the MCP content array. Structured content, schemas and transport are excluded. No call or size advantage over the client-computed batch was observed. These comparisons use no model or live provider. No pilot enters the public catalog.

### Stripe

The [Issuing reader](stripe-rest.md) follows a test transaction or dispute. It checks reciprocal identities, chronology and pagination before reporting linked records. Only a complete empty selection with a null reference establishes absence. Readers remain scoped to one synthetic account. The demo uses a two-page budget.

### PagerDuty and Sentry

The host explicitly maps one PagerDuty service to one Sentry organization, project and environment. The operator supplies an incident ID. Two independent reads start together. Collection of change events depends on a verified incident. No mapping is guessed from names.

- The [PagerDuty collector](../../packages/pagerduty/src/tools/tl_deployment_rca/timeline.ts) uses the incident and service change-event operations in the [REST schema](https://github.com/PagerDuty/api-schema/blob/adc095352b94db9b3c6392733c9ac18e18c21186/reference/REST/openapiv3.json). It accepts at most four pages of 25 events, preserves partial reads and excludes the end boundary. Provider timestamps are reduced to whole seconds.
- The [Sentry collector](../../packages/sentry/src/tools/tl_deploy_regression_report/timeline.ts) projects [session statistics](https://docs.sentry.io/api/releases/retrieve-release-health-session-statistics/) for the same UTC window, at most 168 hours. Zero traffic, missing rates, gaps and unavailable sources prevent an ordering decision.
- The [reviewer](../../packages/runtime/test/utility/timeline.ts) compares the first hour at or above a host-defined crash-rate threshold with a single recorded change. The example uses 2% and a 60-second clock tolerance. A change inside or too close to that hour yields overlap. Multiple changes are left unresolved. An incident creation timestamp is separate from the first elevated hour. The result establishes neither failure onset nor a causal deployment, and a service change event need not represent a deploy.

The two controls retain the earlier snapshot and normalized pilot contracts. All fixtures use local replay. Account access, mapping correctness, independent clock accuracy and completeness of real provider responses remain unverified.
