# Which decision changes?

The 2.0 development build uses the same selected observations for the analyses below. A diagnostic can answer a specific question on its own. Six investigations combine them when the decision spans providers. No additional provider permission or remediation step is needed for the new calculations.

Start with the [15 examples](#payments-and-billing) below or jump to [AWS](#aws), [Cloudflare](#cloudflare), [PagerDuty](#pagerduty), [Sentry](#sentry), [Stripe](#stripe), [Supabase](#supabase), [Vercel](#vercel) or [the six investigations](#six-cross-provider-investigations).

**API mode** means at least one configuration reads a provider. You may still need a plan, historical export or independent evidence. The [26 additional collection options](automatic-collection.md) describe what can be retrieved automatically and which inputs still come from the operator. Existing local selections stay offline. The linked guides explain what to provide. Look for each field under `findings.answer`, sometimes inside a row. An absent field can indicate an older recording, insufficient evidence or a size limit. Large EC2 case reviews and PagerDuty policy histories or backlogs prioritize the original records over optional summaries.

From a prepared checkout, substitute any diagnostic name below to run its simulated example.

```sh
node packages/runtime/test/provider-tasks.mjs stripe_card_decline_mix
```

In the synthetic case declines go from 1 of 10 to 4 of 10. Would fixing a particular card network help? With the previous brand weights, the later decline rate is still 10%. At the later volume, the shift in mix accounts for three additional expected declines. Check the population before escalating a network incident.

## Payments and billing

| Tool and evidence | Collection | Decision |
| --- | --- | --- |
| [stripe_card_decline_mix](../packages/runtime/providers/tasks/stripe.md) · `commonAttribution` | API mode | Separate the contribution of the mix from changes within brands. Check how many attempts were comparable. |
| [stripe_balance_first_difference](../packages/runtime/providers/tasks/stripe.md) · `excursions` | API mode | Find the largest temporary divergence and where it closed. A balanced statement can hide offsetting discrepancies. |
| [stripe_first_regular_price](../packages/runtime/providers/tasks/stripe.md) · `subtotalExposure` | API mode | Bound overcharges and undercharges separately when multiple first invoice lines are plausible. |
| [stripe_entitlement_gaps](../packages/runtime/providers/stripe.md) · `absenceBounds` | API mode | See how unresolved lookups change the bounds on missing benefits among eligible customers. Application access is outside this check. |
| [stripe_dispute_prior_warnings](../packages/runtime/providers/tasks/stripe.md) · `firstDisputeWindows` | API mode | Count distinct charges with enough lead time before the first selected dispute. Later disputes cannot make a warning earlier. |
| [stripe_order_recovery](../packages/runtime/providers/stripe.md) · `retryReview` | API mode | Separate repeated failures from later recoveries across explicitly linked payment intents before contacting customers. |

## Reliability and capacity

| Tool and evidence | Collection | Decision |
| --- | --- | --- |
| [sentry_latency_mix](../packages/runtime/providers/sentry.md) · `jointRecovery` | API mode | Find the smallest simultaneous route changes that would restore p95 in the model, plus any routes common to every minimum set. |
| [sentry_release_comparison](../packages/runtime/providers/sentry.md) · `unassignedBounds` | API mode | Could unknown build assignments flip the comparison? Optionally set the exact host marker `unassignedVersion` for instrumented logs. |
| [pd_dependency_paths](../packages/runtime/providers/tasks/pagerduty.md) · `sensitivity` | API mode | Which services occur on every observed path? Check whether a path survives removal of one-sided reports. |
| [pagerduty_oncall_load](../packages/runtime/providers/pagerduty.md) · `staffing` | API mode | Measure uncovered, solo and shared time after deduplicating overlapping shifts held by the same person. |
| [cloudwatch_alarm_explanation](../packages/runtime/providers/aws-metrics.md) · `sensitivity` | API mode | Find the threshold pivots and tied periods under opposite assumptions about missing samples. |
| [aws_cloudwatch_rollout_share](../packages/runtime/providers/tasks/aws-metrics.md) · `exposure` | API mode | How many requests would have to move to meet the approved tolerance? Some totals admit no integer allocation. |
| [lambda_reservation_headroom](../packages/runtime/providers/aws-metrics.md) · `alternatives` | API mode | Compare a proposed reservation with the regional ceiling. Check the quota gap and the fewest peers that could cover it arithmetically. |
| [supabase_replica_connection_limits](../packages/runtime/providers/tasks/supabase.md) · `demandLimits` | API mode | Find the maximum per-worker demand each pool could support at the requested scale. Recheck under sampled peak load. |
| [vercel_canary_stable_references](../packages/runtime/providers/tasks/vercel.md) · `scenarios` | API mode | Would changing only the alias or only the stable deployment resolve the mismatch with the approved version? |

## More decisions by provider

For example, a plan can require two interfaces to share a placement and indirectly require them to differ. Check `aws_ec2_deployment_constraints` for a contradiction in the plan before investigating the actual assignments with `aws_ec2_migration_bindings`. Use the same approved revision for both. A valid plan alone cannot confirm the deployed state.

### AWS

| Tool and evidence | Collection | Decision |
| --- | --- | --- |
| [cloudwatch_error_recurrence](../packages/runtime/providers/aws-metrics.md) · `repeatTiming` | API mode | How long after the first error did the same signature return? |
| [aws_cloudwatch_compare_reference_bands](../packages/runtime/providers/tasks/aws-metrics.md) · `jointRuns` | API mode | For how many consecutive periods did both reference bands flag a deviation? Did the directions agree? |
| [ec2_check_history](../packages/runtime/providers/aws-metrics.md) · `fleetPeak` | API mode | How many instances failed checks at once, and how much higher could the peak be with missing observations? |
| [iam_role_revision_review](../packages/runtime/providers/aws-records.md) · `approval` | API mode | Does today's revision agree with the approved document even if intermediate revisions differed? |
| [aws_lambda_work_boundary_review](../packages/runtime/providers/tasks/aws-records.md) · `carry` | API mode | Can two balanced snapshots account for the distinct jobs that had to cross the handoff? |
| [aws_lambda_allocation_followup](../packages/runtime/providers/tasks/aws-records.md) · `followup` | API mode | At the observed allocation pace, would the pending request meet its deadline? |
| [rds_attributed_cost_review](../packages/runtime/providers/aws-records.md) · `allocationSensitivity` | API mode | Would the same database lead under every split of shared costs? |
| [rds_storage_trend](../packages/runtime/providers/aws-records.md) · `horizonBufferMiB` | API mode | How much free space would keep the volume strictly above its limit at each observed decline rate? |
| [aws_macie_bucket_threshold_review](incident-signals.md) · `selectedThresholds` | API mode | How many buckets could cross their thresholds together if each ambiguous record counts only once? |
| [secrets_rotation_deadlines](../packages/runtime/providers/aws-records.md) · `deadlineOffsetSeconds` | API mode | Did a later cycle finish while an earlier deadline remained outstanding? |
| [aws_cloudwatch_select_recurring_errors](../packages/runtime/providers/tasks/aws-metrics.md) · `recurrenceSpread` | API mode | Which error signatures recur even after removing any one log stream? |
| [aws_cloudwatch_window_latency](../packages/runtime/providers/tasks/aws-metrics.md) · `meanSensitivity` | API mode | Could duplicate readings or a single omitted period reverse the mean latency comparison? A mean cannot recover p95. |
| [aws_ec2_migration_bindings](../packages/runtime/providers/tasks/aws-metrics.md) · `targetCoverage` | API mode | Could a redistribution alone account for the planned targets even with ambiguous observations? |
| [aws_ec2_deployment_constraints](../packages/runtime/providers/tasks/aws-metrics.md) · `planConflicts` | API mode | Which combinations of placement rules contradict each other before checking the observed deployment? |
| [aws_ec2_review_ingress_cases](../packages/runtime/providers/tasks/aws-metrics.md) · `reviewWorkload` | API mode | How many distinct records underpin the selected case reviews, and how much work is repeated? |
| [aws_iam_compare_action_clauses](clause-review.md) · `clauseReview` | API mode | Did the selected action text change or was it regrouped across statements? Effective permissions are outside scope. |
| [aws_lambda_url_declaration_review](../packages/runtime/providers/tasks/aws-records.md) · `captureWindow` | API mode | Do the recorded revision times support a comparison at the selected instant? |
| [aws_rds_category_change](../packages/runtime/providers/tasks/aws-records.md) · `movement` | API mode | How much category turnover does the net change in event volume conceal? |
| [aws_detective_reference_changes](../packages/runtime/providers/tasks/aws-records.md) · `pairReview` | API mode | How few files could start every review of a linked pair, and does that set still suffice for possible links? |
| [aws_guardduty_review_changes](../packages/runtime/providers/tasks/aws-records.md) · `reviewWorkload` | API mode | How many entries could be replaced while the review list stays the same size? |
| [aws_inspector_ticket_handoff](../packages/runtime/providers/tasks/aws-records.md) · `assignmentHistory` | API mode | Which tickets changed owners or had their deadline extended after it passed? |

### Cloudflare

| Tool and evidence | Collection | Decision |
| --- | --- | --- |
| [cloudflare_fleet_transitions](../packages/runtime/providers/cloudflare.md) · `dropOverlap` | API mode | Did drops across sites coincide in the same minutes? |
| [cloudflare_device_regressions](../packages/runtime/providers/cloudflare.md) · `pairedChange` | API mode | Does the change in failures persist among devices with comparable evaluations in both periods? |
| [cloudflare_dns_plan_diff](../packages/runtime/providers/cloudflare.md) · `targetGap` | API mode | How many planned targets could still be missing under every feasible matching of ambiguous records? |
| [cf_route_reference_changes](../packages/runtime/providers/tasks/cloudflare.md) · `reconciliation` | API mode | Would changing just the route or just the tunnel inventory reproduce the observed reference change? |
| [cf_missing_identity_references](../packages/runtime/providers/tasks/cloudflare.md) · `registrationImpact` | API mode | How many application lists could gain their first or lose their last registered match? |
| [cloudflare_notification_receipts](../packages/runtime/providers/cloudflare.md) · `deadlineStage` | API mode | Where did the deadline slip between trigger, first send, confirming send and receipt? |
| [cf_custom_rule_changes](../packages/runtime/providers/tasks/cloudflare.md) · `order` | API mode | Did retained rules change their relative order or just shift after insertions? |
| [cloudflare_worker_target_review](incident-signals.md) · `targetReuse` | API mode | Did bindings swap approved destinations or converge on a single target? |
| [cloudflare_actor_history](continuity.md) · `gapReview` | API mode | Which actor records could be clarified by the same missing interval of documentation? |
| [cf_service_notice_timeline](continuity.md) · `durationCoverage` | API mode | Which service notices uniquely account for time within the selected window? |
| [cf_campaign_issue_queue](../packages/runtime/providers/tasks/cloudflare.md) · `openCover` | API mode | What is the smallest set of open issues covering all linked aliases, and which issues are unavoidable? |
| [cf_profile_requirement_review](../packages/runtime/providers/tasks/cloudflare.md) · `evidenceGaps` | API mode | Which independent records could resolve several pending requirements at once? |
| [cf_observed_interruption_time](continuity.md) · `continuity` | API mode | Could interruptions have been continuous across gaps in monitoring? |
| [cf_queue_balance](continuity.md) · `reconciliation` | API mode | How many new arrivals must have finished, even if all older work finished first? |
| [cf_message_review_queue](../packages/runtime/providers/tasks/cloudflare.md) · `workload` | API mode | What is the smallest batch covering half the pending findings, and which deadlines come next? |
| [cf_package_mode_changes](../packages/runtime/providers/tasks/cloudflare.md) · `retainedMix` | API mode | How many retained records changed mode even when the totals stayed level? |
| [cf_category_share_and_volume](../packages/runtime/providers/tasks/cloudflare.md) · `volumeBridge` | API mode | Did a category gain share, or did its count simply rise with total volume? |

### PagerDuty

| Tool and evidence | Collection | Decision |
| --- | --- | --- |
| [pagerduty_group_mixing](incident-signals.md) · `pairComparison` | API mode | Could unresolved labels reverse the trend in pairs of unrelated alerts grouped together? |
| [pd_incident_deployment_candidates](incident-signals.md) · `recency` | API mode | Could missing opening dependencies change which deployment was most recent? |
| [pagerduty_recovery_stability](incident-signals.md) · `jointRecovery` | API mode | Which service limits the uninterrupted recovery period, and how long must it hold? |
| [pd_incident_update_deadlines](incident-signals.md) · `commitmentDelays` | API mode | Which update is most overdue across channels, and where could missing records change the ranking? |
| [pd_rehearsal_regressions](incident-signals.md) · `failureEpisodes` | API mode | Did this step fail again after a comparable pass? |
| [pd_shift_ack_deadlines](../packages/runtime/providers/tasks/pagerduty.md) · `overdueWindows` | API mode | How long did overdue handoffs overlap, and what could partial logs hide? |
| [pd_incident_action_records](../packages/runtime/providers/tasks/pagerduty.md) · `followUp` | API mode | Did a later execution of the same action version complete after an error or abort? |
| [pagerduty_policy_history](../packages/runtime/providers/pagerduty.md) · `jointDrift` | API mode | How long could a policy or team mismatch have persisted without interruption? |
| [pd_incident_pair_review_queue](../packages/runtime/providers/tasks/pagerduty.md) · `conflictReview` | API mode | Which pair reviews disagree, and which records prevent a definitive reconciliation? |
| [pd_team_field_backlog](../packages/runtime/providers/tasks/pagerduty.md) · `reviewCover` | API mode | What is the smallest group of teams covering the missing fields, and does it cover unresolved fields too? |

### Sentry

| Tool and evidence | Collection | Decision |
| --- | --- | --- |
| [sentry_repeated_notifications](../packages/runtime/providers/sentry.md) · `cadenceReplay` | API mode | Which minimum set of notifications would have to wait to respect the cadence? |
| [sentry_backlog_assignment_review](../packages/runtime/providers/tasks/sentry.md) · `postRemoval` | API mode | How many events definitely occurred after assignment removal, even with a capped page? |
| [sentry_incident_phase_review](../packages/runtime/providers/tasks/sentry.md) · `verifyMilestones` | API mode | Which timestamps would settle the longest phase across all feasible incident timelines? |
| [sentry_release_manifest_coverage](../packages/runtime/providers/tasks/sentry.md) · `budgetReview` | API mode | How many projects could meet their issue limits under the available resolution budget? |
| [sentry_issue_recurrence](../packages/runtime/providers/sentry.md) · `lastRecurrences` | API mode | Which releases served the last proven recurrence, and was the issue resolved again? |
| [sentry_rule_rechecks](../packages/runtime/providers/tasks/sentry.md) · `identityReview` | API mode | Do mismatched rechecks form independent discrepancies, connected chains or loops? |
| [sentry_latest_verified_event](../packages/runtime/providers/tasks/sentry.md) · `clockReview` | API mode | Would changing the timestamp tolerance change which event needs verification? |
| [sentry_prevent_batch_scope](../packages/runtime/providers/tasks/sentry.md) · `scopeBounds` | API mode | Can pending and critical label counts reach their maxima together when unattributed batches share aliases? |
| [sentry_synthetic_replay_check](../packages/runtime/providers/tasks/sentry.md) · `fixtureReview` | API mode | How many distinct records must the synthetic fixture check when links can share keys? |

### Stripe

| Tool and evidence | Collection | Decision |
| --- | --- | --- |
| [stripe_requirement_deadlines](../packages/runtime/providers/stripe.md) · `workload` | API mode | Which requirements are shared across deadlines, and which lack a dated commitment? |
| [stripe_cancellation_cohorts](../packages/runtime/providers/stripe.md) · `sensitivity` | API mode | Would the cancellation cohort still cross the threshold without recent-only cancellations? |
| [stripe_canceled_card_holds](../packages/runtime/providers/tasks/stripe.md) · `afterExposure` | API mode | What amount could have remained on hold after cancellation, and which references need review? |
| [stripe_dispute_loss_share](../packages/runtime/providers/tasks/stripe.md) · `openScenarios` | API mode | Which open disputes would be enough for losses to exceed half of classified value? |
| [stripe_refund_reconciliation](../packages/runtime/providers/stripe.md) · `exposure` | API mode | Which pending confirmations could put refunds over approval? Is capture also at risk of being exceeded? |
| [stripe_payment_action_progress](../packages/runtime/providers/tasks/stripe.md) · `handoff` | API mode | What evidence should be checked next when payment milestones repeat? |
| [stripe_reader_assignments](../packages/runtime/providers/tasks/stripe.md) · `storeBalance` | API mode | Do matching fleet totals conceal a shortage in a particular store? |
| [stripe_issuing_blocked_references](delivery-signals.md) · `lookupImpact` | API mode | Which missing references block the most dispute chains? |
| [stripe_destination_delivery_trend](delivery-signals.md) · `deadlineTrend` | API mode | Did deadline misses rise even though completed deliveries appeared faster? |

### Supabase

| Tool and evidence | Collection | Decision |
| --- | --- | --- |
| [supabase_pool_pressure](../packages/runtime/providers/supabase.md) · `capacitySensitivity` | API mode | What uniform increase would break all observed consecutive pressure pairs at fixed demand? |
| [supabase_compare_edge_builds](../packages/runtime/providers/tasks/supabase.md) · `payloads` | API mode | Did file contents change, or did identical copies move between aliases? |
| [supabase_project_cost_change](../packages/runtime/providers/supabase.md) · `growthReview` | API mode | Which category increases would have to reverse to offset net growth? How much remains unassigned? |
| [supabase_function_error_change](../packages/runtime/providers/supabase.md) · `errorBridge` | API mode | How much of the error change came from total volume, traffic mix and within-function rates? |
| [supabase_compare_function_jwt_policy](../packages/runtime/providers/tasks/supabase.md) · `exceptionCalendar` | API mode | When will exceptions expire together, and how many deviations would accumulate? |
| [supabase_recovery_point](../packages/runtime/providers/supabase.md) · `toleranceWindow` | API mode | What recovery margin is feasible within the tolerance, and how far away is the nearest alternative? |
| [supabase_migration_integrity](../packages/runtime/providers/supabase.md) · `prefixReview` | API mode | Where does verified migration order first break, and did later migrations already run? |
| [supabase_reconcile_storage_partitions](delivery-signals.md) · `partitionReview` | API mode | Which partition deficits are hidden by surpluses elsewhere, even if total bytes agree? |
| [supabase_compare_ipv4_membership](../packages/runtime/providers/tasks/supabase.md) · `inventoryReconciliation` | API mode | How much of the difference between the supplied sets does the selected inventory account for? |
| [supabase_reconcile_login_times](../packages/runtime/providers/tasks/supabase.md) · `linkGaps` | API mode | How many event records are still missing even under the most favorable resolution of ambiguous links? |

### Vercel

| Tool and evidence | Collection | Decision |
| --- | --- | --- |
| [vercel_group_assignment_plan](../packages/runtime/providers/tasks/vercel.md) · `assignmentImpact` | API mode | How many member–project pairs would still differ after aligning only members or only projects? |
| [vercel_artifact_growth_by_label](../packages/runtime/providers/tasks/vercel.md) · `sizeScenarios` | API mode | Which smallest set of artifact labels accounts for the net increase in bytes? |
| [vercel_build_env_history](delivery-signals.md) · `baselineReplay` | API mode | Which policy violations would return or clear with the previous build's key set? |
| [vercel_build_stage_regression](../packages/runtime/providers/tasks/vercel.md) · `sensitivity` | API mode | Would a build stage still look slower if any single comparable sample were removed? |
| [vercel_canary_comparison](delivery-signals.md) · `canaryLoad` | API mode | Does the canary still show excess errors after excluding the largest contributing window? |
| [vercel_required_check_attempts](../packages/runtime/providers/tasks/vercel.md) · `unresolvedIfActiveSucceeded` | API mode | Which required checks would remain unresolved if every active attempt succeeded? |
| [vercel_deployment_retries](delivery-signals.md) · `episodes` | API mode | Did the same revision fail again after a successful retry? |
| [vercel_release_flag_plan](../packages/runtime/providers/tasks/vercel.md) · `defaultScenarios` | API mode | Would reverting only unexpected flag changes restore the planned defaults? |
| [vercel_log_receipts](delivery-signals.md) · `backlog` | API mode | How much overdue time accumulated across emitted events, including those still awaiting receipts? |
| [vercel_service_certificate_review](../packages/runtime/providers/tasks/vercel.md) · `registeredCoverage` | API mode | Which registered certificate intervals cover the entire shift, and where are the gaps? |
| [vercel_project_webhook_events](../packages/runtime/providers/tasks/vercel.md) · `routingCoverage` | API mode | Which events depend on a single destination or lack confirmed coverage? |
| [vercel_edge_config_release_diff](../packages/runtime/providers/tasks/vercel.md) · `contentBalance` | API mode | Could the same contents have been redistributed among keys, or did the content counts change? |
| [vercel_exception_approval_review](../packages/runtime/providers/tasks/vercel.md) · `approvalHistory` | API mode | Could resolving simultaneous approvals settle the review? Do superseded entries change the comparison? |
| [vercel_control_policy_history](../packages/runtime/providers/tasks/vercel.md) · `policyTimeline` | API mode | Did a requirement change and revert between captures? Which intervals remain uncertain? |
| [vercel_route_manifest_history](../packages/runtime/providers/tasks/vercel.md) · `reportFit` | API mode | Does a complete report match the approved manifest, or does agreement require mixing records or fields? |
| [vercel_command_timing](../packages/runtime/providers/vercel.md) · `limitSensitivity` | API mode | Does including queue time change the limit comparison? Which disputed starts matter? |
| [vercel_sso_membership_history](../packages/runtime/providers/vercel.md) · `historyCoverage` | API mode | For how long is membership documented, and where does the uninterrupted record stop? |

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
