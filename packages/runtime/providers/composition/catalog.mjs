// Browser-safe. These are executable predicates on qualified answers, never
// provider requests. Keep the limits of each comparison next to its question.
const test = (field, op, value) => ({ field, op, value });
const is = (field, value) => test(field, "eq", value);
const positive = (field) => test(field, "gt", 0);
const has = (field) => test(field, "count_gt", 0);
const rose = (metric) => ({ field: "recent." + metric, op: "gt", than: "baseline." + metric });
const guard = (field, value) => ({ ...is(field, value), guard: true });
const source = (id, ...checks) => ({ id, checks });
const query = (id, question, scope, steps, align = [], match = "all") => ({
  id, question, scope, plan: { version: 1, match, steps, align },
});

export function compositionCatalog() {
  return [
    query("build_growth", "Did a build stage slow down while artifact growth hid behind a flat total?",
      "Use comparable builds and two complete release manifests for one project. Inspect the slower stages before attributing a cause.", [
        source("vercel/artifact_storage_audit", guard("complete", true), is("netBytes", 0), positive("knownGrowth")),
        source("vercel/build_cache_health", positive("rows[].deltaSeconds")),
      ], ["project"]),
    query("release_churn", "Did both artifacts and configuration keys change without moving either total?",
      "Match the project and both release aliases. Compare logical bytes and key count independently.", [
        source("vercel/artifact_storage_audit", guard("complete", true), is("netBytes", 0), positive("knownGrowth")),
        source("vercel/edge_config_investigation", guard("complete", true), is("netKeys", 0), is("rows[].state", "added")),
      ], ["project", "before", "after"]),
    query("rollback_conflict", "Are there unresolved release checks and conflicting rollback references?",
      "Select a candidate and its stable reference on the same Vercel project. Confirm the deployment IDs before any rollout decision.", [
        source("vercel/check_gated_promotion", has("unresolved")),
        source("vercel/canary_rollback_context", has("conflicts")),
      ]),
    query("flag_promotion", "Did unexpected flag defaults ship in a revision with late checks?",
      "Select both revisions of one environment and the newer revision’s required checks. Defaults do not describe individual exposure.", [
        source("vercel/feature_flag_deployment_state", guard("baselineComplete", true), guard("revisedComplete", true), has("unexpected")),
        source("vercel/check_gated_promotion", has("late")),
      ]),
    query("release_baseline", "Does promotion need review for unresolved checks or above-limit issue counts?",
      "Use the same release in Vercel and Sentry. Check missing projects and lower bounds separately.", [
        source("vercel/check_gated_promotion", has("unresolved")),
        source("sentry/pre_deploy_baseline_snapshot", has("aboveLimit")),
      ], [], "any"),
    query("edge_release", "Did independent builds differ and did function settings deviate from policy?",
      "Select a Supabase project and the build under review. The policy result covers the selected function set.", [
        source("supabase/edge_deploy_readiness", is("repeatability", "different")),
        source("supabase/jwt_rotation_scope", positive("deviations")),
      ]),
    query("replica_rollout", "Do replica connection limits or unrepeatable builds need attention before scaling?",
      "For one workload, inspect a fresh pool reading and two builds of the worker that would consume those connections.", [
        source("supabase/replica_scale_readiness", is("plan", "exceeds")),
        source("supabase/edge_deploy_readiness", is("repeatability", "different")),
      ], [], "any"),
    query("migration_capacity", "Would the replica plan exceed capacity while storage partitions still show a shortfall?",
      "Check the target project’s replica plan and the bucket transfer for the same migration. Byte totals can hide partition gaps.", [
        source("supabase/replica_scale_readiness", is("plan", "exceeds")),
        source("supabase/storage_compliance_snapshot", positive("totals.shortageBytes")),
      ]),
    query("shift_handoff", "Are overdue transfers and unresolved incident pairs waiting at the same cutoff?",
      "Select one team’s handoff and deduplication queues. Both exports must cover the cutoff.", [
        source("pagerduty/escalation_resolver", guard("coverage", "complete"), is("transfers[].state", "overdue")),
        source("pagerduty/related_incident_audit", guard("coverage", "complete"), has("pending")),
      ], ["cutoff"]),
    query("response_trace", "Is there a deployment candidate and an action with only association evidence?",
      "Match the incident, service and opening time. A candidate is a lead. Association alone cannot confirm execution.", [
        source("pagerduty/deployment_rca", has("candidates")),
        source("pagerduty/incident_automation_triage", is("actions[].evidence", "association_only")),
      ], ["incident", "service", "openedAt"]),
    query("communication_gap", "Is an incident update overdue while a channel has incomplete records and a deployment merits review?",
      "Match the PagerDuty incident and distinguish the overdue commitments from channels with missing coverage.", [
        source("pagerduty/deployment_rca", has("candidates")),
        source("pagerduty/status_post_ready", has("uncovered"), is("updates[].state", "overdue")),
      ], ["incident", "service", "openedAt"]),
    query("postmortem_timing", "Do disputed milestones and overdue status updates both need reconciliation?",
      "Use a shared incident alias for Sentry and PagerDuty. Check publication receipts separately from the mitigation timeline.", [
        source("sentry/postmortem_builder", is("milestones[].state", "conflict")),
        source("pagerduty/status_post_ready", is("updates[].state", "overdue")),
      ], ["incident"]),
    query("failover_coverage", "Did the failover rehearsal regress while a shift transfer remained overdue?",
      "Select the responsible team’s shift and rehearsal. Check both timelines before assigning responsibility.", [
        source("pagerduty/workflow_finder", has("regressions")),
        source("pagerduty/escalation_resolver", guard("coverage", "complete"), is("transfers[].state", "overdue")),
      ]),
    query("interruption_notices", "Were service notices and monitored interruptions observed in the same window?",
      "Use a monitor serving the selected service. Shared windows do not prove the individual intervals intersect.", [
        source("cloudflare/bgp_anomaly_investigation", is("timeline[].classification", "coincides")),
        source("cloudflare/incident_triage", positive("interruptedMinutes")),
      ], ["window.start", "window.end"]),
    query("queue_delivery", "Is queue backlog accumulating while the share of delayed webhook deliveries rose?",
      "Select a Stripe destination feeding the Cloudflare queue. Verify the interval boundaries and consumer mapping.", [
        source("stripe/webhook_delivery_lag_vs_edge", guard("complete", true), rose("delayedShare")),
        source("cloudflare/platform_incident_triage", guard("residual", 0), is("assessment", "accumulation")),
      ]),
    query("migration_alignment", "Does the same migration have both address binding and placement discrepancies?",
      "Use the AWS migration revision in both plans. Review unresolved interfaces separately.", [
        source("aws-ec2/elastic_ip_inventory", is("bindings[].status", "different")),
        source("aws-ec2/network_interface_diagnosis", positive("divergent")),
      ], ["revision"]),
    query("rollout_blind_spot", "Did rollout share miss its target while latency periods were missing?",
      "Use identical CloudWatch periods and dimensions for the rollout. Gaps prevent a complete latency comparison.", [
        source("aws-cloudwatch/get_metric_data", positive("deviations")),
        source("aws-cloudwatch/get_metric_statistics", positive("missingSeconds")),
      ]),
    query("seasonal_errors", "Were selected errors present and did a metric leave its calendar reference band?",
      "Use one service and matched log and metric windows. Inspect the individual timestamps and missing reference points.", [
        source("aws-cloudwatch/filter_log_events", positive("selected")),
        source("aws-cloudwatch/metric_anomaly_check", is("points[].outsideCalendar", true)),
      ]),
    query("triage_backlog", "Are there issues needing triage while the release baseline exceeds a project limit?",
      "Select issues in the release scope. The comparison does not assign individual issues to a deployment.", [
        source("sentry/error_backlog_overview", is("issues[].action", "triage")),
        source("sentry/pre_deploy_baseline_snapshot", has("aboveLimit")),
      ]),
    query("incident_evidence", "Are rule rechecks and milestone conflicts both blocking the incident narrative?",
      "Choose the same incident in the rule report and timeline. Review conflicting records before ranking the phases.", [
        source("sentry/incident_triage", has("recheck")),
        source("sentry/postmortem_builder", is("milestones[].state", "conflict")),
      ]),
    query("checkout_friction", "Did the card decline rate rise while the selected payment still requires customer action?",
      "Use one Stripe account and a payment in the recent cohort. The payment illustrates a single case. Check the broader cohort separately.", [
        source("stripe/authorization_pattern_analysis", rose("declineRate")),
        source("stripe/payment_3ds_diagnosis", guard("latestAttempt", true), is("currentStatus", "requires_action")),
      ], ["currency", "live"]),
    query("dispute_coverage", "Were losses recorded and were any prior warnings observed for the selected dispute period?",
      "Match the account and start time. Compare portfolio signals independently. A warning cannot be assigned to a loss by this query.", [
        source("stripe/dispute_portfolio_review", positive("lostMinor")),
        source("stripe/fraud_coverage_gap_analysis", positive("withPrior")),
      ], ["live", "currency", "since"]),
    query("billing_reconciliation", "Did a temporary ledger imbalance disappear despite a wrong first regular subtotal?",
      "Select one Stripe account and migration period. Verify invoice references before connecting the discrepancies.", [
        source("stripe/balance_fund_flow_reconciliation", test("firstDifferenceAt", "gt", -1), is("overallDifferenceMinor", 0)),
        source("stripe/price_migration_verifier", is("items[].result", "wrong_subtotal")),
      ], ["currency", "live"]),
    query("issuing_followup", "Are there pending holds and unresolved transaction references in the issuing review?",
      "Use one issuing account and the selected cancellation review. Check the individual references before linking the two queues.", [
        source("stripe/card_cancellation_verifier", has("pending")),
        source("stripe/transaction_dispute_evidence_chain", has("pending")),
      ], ["live"]),
  ];
}
