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

## More decisions by provider

Each link opens the interpretation guide. Look for the field under `findings.answer`, sometimes inside an individual row. Missing fields can mean an older recording or insufficient evidence. A scenario holds the other observations fixed.

### AWS

| Tool and evidence | Decision |
| --- | --- |
| [cloudwatch_error_recurrence](../packages/runtime/providers/aws-metrics.md) · `repeatTiming` | How long after the first error did the same signature return? |
| [aws_cloudwatch_compare_reference_bands](../packages/runtime/providers/tasks/aws-metrics.md) · `jointRuns` | For how many consecutive periods did both reference bands flag a deviation? Did the directions agree? |
| [ec2_check_history](../packages/runtime/providers/aws-metrics.md) · `fleetPeak` | How many instances failed checks at once, and how much higher could the peak be with missing observations? |
| [iam_role_revision_review](../packages/runtime/providers/aws-records.md) · `approval` | Does today's revision agree with the approved document even if intermediate revisions differed? |
| [aws_lambda_work_boundary_review](../packages/runtime/providers/tasks/aws-records.md) · `carry` | Can two balanced snapshots account for the distinct jobs that had to cross the handoff? |
| [aws_lambda_allocation_followup](../packages/runtime/providers/tasks/aws-records.md) · `followup` | At the observed allocation pace, would the pending request meet its deadline? |
| [rds_attributed_cost_review](../packages/runtime/providers/aws-records.md) · `allocationSensitivity` | Would the same database lead under every split of shared costs? |
| [rds_storage_trend](../packages/runtime/providers/aws-records.md) · `horizonBufferMiB` | How much free space would keep the volume strictly above its limit at each observed decline rate? |
| [aws_macie_bucket_threshold_review](incident-signals.md) · `selectedThresholds` | How many buckets could cross their thresholds together if each ambiguous record counts only once? |
| [secrets_rotation_deadlines](../packages/runtime/providers/aws-records.md) · `deadlineOffsetSeconds` | Did a later cycle finish while an earlier deadline remained outstanding? |

### Cloudflare

| Tool and evidence | Decision |
| --- | --- |
| [cloudflare_fleet_transitions](../packages/runtime/providers/cloudflare.md) · `dropOverlap` | Did drops across sites coincide in the same minutes? |
| [cloudflare_device_regressions](../packages/runtime/providers/cloudflare.md) · `pairedChange` | Does the change in failures persist among devices with comparable evaluations in both periods? |
| [cloudflare_dns_plan_diff](../packages/runtime/providers/cloudflare.md) · `targetGap` | How many planned targets could still be missing under every feasible matching of ambiguous records? |
| [cf_route_reference_changes](../packages/runtime/providers/tasks/cloudflare.md) · `reconciliation` | Would changing just the route or just the tunnel inventory reproduce the observed reference change? |
| [cf_missing_identity_references](../packages/runtime/providers/tasks/cloudflare.md) · `registrationImpact` | How many application lists could gain their first or lose their last registered match? |
| [cloudflare_notification_receipts](../packages/runtime/providers/cloudflare.md) · `deadlineStage` | Where did the deadline slip between trigger, first send, confirming send and receipt? |
| [cf_custom_rule_changes](../packages/runtime/providers/tasks/cloudflare.md) · `order` | Did retained rules change their relative order or just shift after insertions? |
| [cloudflare_worker_target_review](incident-signals.md) · `targetReuse` | Did bindings swap approved destinations or converge on a single target? |

### PagerDuty

| Tool and evidence | Decision |
| --- | --- |
| [pagerduty_group_mixing](incident-signals.md) · `pairComparison` | Could unresolved labels reverse the trend in pairs of unrelated alerts grouped together? |
| [pd_incident_deployment_candidates](incident-signals.md) · `recency` | Could missing opening dependencies change which deployment was most recent? |
| [pagerduty_recovery_stability](incident-signals.md) · `jointRecovery` | Which service limits the uninterrupted recovery period, and how long must it hold? |
| [pd_incident_update_deadlines](incident-signals.md) · `commitmentDelays` | Which update is most overdue across channels, and where could missing records change the ranking? |
| [pd_rehearsal_regressions](incident-signals.md) · `failureEpisodes` | Did this step fail again after a comparable pass? |

### Sentry

| Tool and evidence | Decision |
| --- | --- |
| [sentry_repeated_notifications](../packages/runtime/providers/sentry.md) · `cadenceReplay` | Which minimum set of notifications would have to wait to respect the cadence? |
| [sentry_backlog_assignment_review](../packages/runtime/providers/tasks/sentry.md) · `postRemoval` | How many events definitely occurred after assignment removal, even with a capped page? |
| [sentry_incident_phase_review](../packages/runtime/providers/tasks/sentry.md) · `verifyMilestones` | Which timestamps would settle the longest phase across all feasible incident timelines? |
| [sentry_release_manifest_coverage](../packages/runtime/providers/tasks/sentry.md) · `budgetReview` | How many projects could meet their issue limits under the available resolution budget? |
| [sentry_issue_recurrence](../packages/runtime/providers/sentry.md) · `lastRecurrences` | Which releases served the last proven recurrence, and was the issue resolved again? |

### Stripe

| Tool and evidence | Decision |
| --- | --- |
| [stripe_requirement_deadlines](../packages/runtime/providers/stripe.md) · `workload` | Which requirements are shared across deadlines, and which lack a dated commitment? |
| [stripe_cancellation_cohorts](../packages/runtime/providers/stripe.md) · `sensitivity` | Would the cancellation cohort still cross the threshold without recent-only cancellations? |
| [stripe_canceled_card_holds](../packages/runtime/providers/tasks/stripe.md) · `afterExposure` | What amount could have remained on hold after cancellation, and which references need review? |
| [stripe_dispute_loss_share](../packages/runtime/providers/tasks/stripe.md) · `openScenarios` | Which open disputes would be enough for losses to exceed half of classified value? |
| [stripe_refund_reconciliation](../packages/runtime/providers/stripe.md) · `exposure` | Which pending confirmations could put refunds over approval? Is capture also at risk of being exceeded? |
| [stripe_payment_action_progress](../packages/runtime/providers/tasks/stripe.md) · `handoff` | What evidence should be checked next when payment milestones repeat? |
| [stripe_reader_assignments](../packages/runtime/providers/tasks/stripe.md) · `storeBalance` | Do matching fleet totals conceal a shortage in a particular store? |
| [stripe_issuing_blocked_references](delivery-signals.md) · `lookupImpact` | Which missing references block the most dispute chains? |
| [stripe_destination_delivery_trend](delivery-signals.md) · `deadlineTrend` | Did deadline misses rise even though completed deliveries appeared faster? |

### Supabase

| Tool and evidence | Decision |
| --- | --- |
| [supabase_pool_pressure](../packages/runtime/providers/supabase.md) · `capacitySensitivity` | What uniform increase would break all observed consecutive pressure pairs at fixed demand? |
| [supabase_compare_edge_builds](../packages/runtime/providers/tasks/supabase.md) · `payloads` | Did file contents change, or did identical copies move between aliases? |
| [supabase_project_cost_change](../packages/runtime/providers/supabase.md) · `growthReview` | Which category increases would have to reverse to offset net growth? How much remains unassigned? |
| [supabase_function_error_change](../packages/runtime/providers/supabase.md) · `errorBridge` | How much of the error change came from total volume, traffic mix and within-function rates? |
| [supabase_compare_function_jwt_policy](../packages/runtime/providers/tasks/supabase.md) · `exceptionCalendar` | When will exceptions expire together, and how many deviations would accumulate? |
| [supabase_recovery_point](../packages/runtime/providers/supabase.md) · `toleranceWindow` | What recovery margin is feasible within the tolerance, and how far away is the nearest alternative? |
| [supabase_migration_integrity](../packages/runtime/providers/supabase.md) · `prefixReview` | Where does verified migration order first break, and did later migrations already run? |
| [supabase_reconcile_storage_partitions](delivery-signals.md) · `partitionReview` | Which partition deficits are hidden by surpluses elsewhere, even if total bytes agree? |

### Vercel

| Tool and evidence | Decision |
| --- | --- |
| [vercel_group_assignment_plan](../packages/runtime/providers/tasks/vercel.md) · `assignmentImpact` | How many member–project pairs would still differ after aligning only members or only projects? |
| [vercel_artifact_growth_by_label](../packages/runtime/providers/tasks/vercel.md) · `sizeScenarios` | Which smallest set of artifact labels accounts for the net increase in bytes? |
| [vercel_build_env_history](delivery-signals.md) · `baselineReplay` | Which policy violations would return or clear with the previous build's key set? |
| [vercel_build_stage_regression](../packages/runtime/providers/tasks/vercel.md) · `sensitivity` | Would a build stage still look slower if any single comparable sample were removed? |
| [vercel_canary_comparison](delivery-signals.md) · `canaryLoad` | Does the canary still show excess errors after excluding the largest contributing window? |
| [vercel_required_check_attempts](../packages/runtime/providers/tasks/vercel.md) · `unresolvedIfActiveSucceeded` | Which required checks would remain unresolved if every active attempt succeeded? |
| [vercel_deployment_retries](delivery-signals.md) · `episodes` | Did the same revision fail again after a successful retry? |
| [vercel_release_flag_plan](../packages/runtime/providers/tasks/vercel.md) · `defaultScenarios` | Would reverting only unexpected flag changes restore the planned defaults? |
| [vercel_log_receipts](delivery-signals.md) · `backlog` | How much overdue time accumulated across emitted events, including those still awaiting receipts? |
| [vercel_service_certificate_review](../packages/runtime/providers/tasks/vercel.md) · `registeredCoverage` | Which registered certificate intervals cover the entire shift, and where are the gaps? |
| [vercel_project_webhook_events](../packages/runtime/providers/tasks/vercel.md) · `routingCoverage` | Which events depend on a single destination or lack confirmed coverage? |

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
