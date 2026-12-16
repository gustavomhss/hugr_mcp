# Which decision changes?

The 2.0 development build uses the same selected observations for the analyses below. A diagnostic can answer a specific question on its own. Six investigations combine them when the decision spans providers. No additional provider permission or remediation step is needed for the new calculations.

From a prepared checkout, use the name in the table to replay an example.

```sh
node packages/runtime/test/provider-tasks.mjs stripe_card_decline_mix
```

In the synthetic case declines go from 1 of 10 to 4 of 10. Would fixing a particular card network help? With the previous brand weights, the later decline rate is still 10%. At the later volume, the shift in mix accounts for three additional expected declines. Check the population before escalating a network incident.

## Payments and billing

| Tool | What to inspect |
| --- | --- |
| [stripe_card_decline_mix](../packages/runtime/providers/tasks/stripe.md) | Separate the contribution of the mix from changes within brands. Check how many attempts were comparable. |
| [stripe_balance_first_difference](../packages/runtime/providers/tasks/stripe.md) | Find the largest temporary divergence and where it closed. A balanced statement can hide offsetting discrepancies. |
| [stripe_first_regular_price](../packages/runtime/providers/tasks/stripe.md) | Bound overcharges and undercharges separately when multiple first invoice lines are plausible. |
| [stripe_entitlement_gaps](../packages/runtime/providers/stripe.md) | See how unresolved lookups change the bounds on missing benefits among eligible customers. Application access is outside this check. |
| [stripe_dispute_prior_warnings](../packages/runtime/providers/tasks/stripe.md) | Count distinct charges with enough lead time before the first selected dispute. Later disputes cannot make a warning earlier. |
| [stripe_order_recovery](../packages/runtime/providers/stripe.md) | Separate repeated failures from later recoveries across explicitly linked payment intents before contacting customers. |

## Reliability and capacity

| Tool | What to inspect |
| --- | --- |
| [sentry_latency_mix](../packages/runtime/providers/sentry.md) | Find the smallest simultaneous route changes that would restore p95 in the model, plus any routes common to every minimum set. |
| [sentry_release_comparison](../packages/runtime/providers/sentry.md) | Could unknown build assignments flip the comparison? Optionally set the exact host marker `unassignedVersion` for instrumented logs. |
| [pd_dependency_paths](../packages/runtime/providers/tasks/pagerduty.md) | Which services occur on every observed path? Check whether a path survives removal of one-sided reports. |
| [pagerduty_oncall_load](../packages/runtime/providers/pagerduty.md) | Measure uncovered, solo and shared time after deduplicating overlapping shifts held by the same person. |
| [cloudwatch_alarm_explanation](../packages/runtime/providers/aws-metrics.md) | Find the threshold pivots and tied periods under opposite assumptions about missing samples. |
| [aws_cloudwatch_rollout_share](../packages/runtime/providers/tasks/aws-metrics.md) | How many requests would have to move to meet the approved tolerance? Some totals admit no integer allocation. |
| [lambda_reservation_headroom](../packages/runtime/providers/aws-metrics.md) | Compare a proposed reservation with the regional ceiling. Check the quota gap and the fewest peers that could cover it arithmetically. |
| [supabase_replica_connection_limits](../packages/runtime/providers/tasks/supabase.md) | Find the maximum per-worker demand each pool could support at the requested scale. Recheck under sampled peak load. |
| [vercel_canary_stable_references](../packages/runtime/providers/tasks/vercel.md) | Would changing only the alias or only the stable deployment resolve the mismatch with the approved version? |

## Six cross-provider investigations

Start with a [synthetic case](../packages/runtime/examples/investigation.json). Inspect [the interpretation rules](investigations.md#sensitivity-checks) before applying a result. An absent optional field indicates unavailable or inapplicable analysis. Time overlap alone cannot prove a cause.

| Tool | Additional decision |
| --- | --- |
| `investigate_latency_spike` | Separate queue-only, interruption-only and simultaneous seconds. Look for a joint recovery example in the latency evidence if no single route suffices. |
| `investigate_deployment_regression` | Bound excess errors across matched windows under all assignments of unknown-version traffic. |
| `investigate_incident_blast_radius` | Identify the first confirmed peak and measure how much peak time overlaps a rising error window. Point readings leave duration unknown. |
| `investigate_payment_failure` | Identify failures that continued outside interruptions and bound how many unrecovered units could have overlapped one. |
| `investigate_revenue_drop` | Test whether the apparent decline depends on a single large entry or persists without it. |
| `investigate_cost_anomaly` | Find the smallest groups of provider increases whose removal would offset the net rise. Hold other bills constant. |

## Verification scope

The [contract check](../scripts/rc-contract.test.mjs) compares discovery, host inputs and representative findings for 108 diagnostics and six investigations. The new output fields are optional. The offline registry and host selection version are unchanged. The [MCP examples](../packages/runtime/providers/README.md) use simulated data. Check the provider guides for collection limits. No live validation or accuracy improvement is inferred from the examples.
