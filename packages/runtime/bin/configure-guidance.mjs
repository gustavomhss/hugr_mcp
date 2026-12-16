// Local hints only. The adapter schemas and preflight decide which options are valid.
export const variables = {
  aws: ["AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY"],
  stripe: ["STRIPE_SECRET_KEY"], sentry: ["SENTRY_AUTH_TOKEN"],
  cloudflare: ["CLOUDFLARE_API_TOKEN"], pagerduty: ["PAGERDUTY_API_TOKEN"],
  supabase: ["SUPABASE_ACCESS_TOKEN"], vercel: ["VERCEL_TOKEN"],
};

export function requirements(provider) {
  return variables[provider].join(", ")
    + (provider === "aws" ? " with AWS CLI v2 and AWS_SESSION_TOKEN for temporary credentials" : "");
}

// Parameterized analyzers have no fixed-task kind. Describe the choices that
// affect evidence requirements, including narrower reads and prerequisites.
const analysis = {
  cloudwatch_alarm_explanation: "Direct alarm transition history or hybrid with a confirmed evaluation end.",
  cloudwatch_error_recurrence: "Direct. Choose a log group, window and structured errors.",
  ec2_check_history: "Direct. Select instances explicitly or authorize an inventory lookup.",
  lambda_reservation_headroom: "Direct. A regional target reads the function inventory and peer reservations.",
  rds_attributed_cost_review: "Hybrid. Bring database stability evidence. Cost Explorer requires charge approval. usage_only skips billing.",
  rds_storage_trend: "Hybrid. Supply database IDs and a stability declaration for the window.",
  secrets_rotation_deadlines: "Hybrid. Bring a rotation calendar or shared cycle for the selected secrets.",
  iam_role_revision_review: "Hybrid. Bring the approved role revision, even for trust_only.",
  cloudflare_actor_history: "Direct audit log with history unavailable, or hybrid with actor history.",
  cloudflare_fleet_transitions: "Direct. Select devices and two observation times.",
  cloudflare_device_regressions: "Hybrid. Supply device evaluation records and roster coverage.",
  cloudflare_dns_plan_diff: "Hybrid. Supply a zone and the approved DNS record plan.",
  cloudflare_notification_receipts: "Hybrid. Supply policy triggers and destination links. Confirming delivery needs receipts.",
  cloudflare_worker_target_review: "Direct version lookup or hybrid with deployment approvals.",
  stripe_requirement_deadlines: "Direct current_due or hybrid with a prior capability snapshot.",
  stripe_cancellation_cohorts: "Direct for a fixed lifetime price or hybrid with price history.",
  stripe_entitlement_gaps: "Direct. Choose a price, product feature and customer scope.",
  stripe_refund_reconciliation: "Direct refund status by charge or PaymentIntent. For hybrid approval records use catalog.",
  stripe_order_recovery: "Direct by PaymentIntent or hybrid with order links.",
  vercel_build_env_history: "Direct with host policy. Select two builds and supply the required key names or dated rules.",
  vercel_deployment_retries: "Direct. Select a team, project and production deployment window.",
  vercel_canary_comparison: "Direct checks_only or hybrid with deployment traffic records.",
  vercel_log_receipts: "Direct probe_only or hybrid with emissions and receipt records.",
  vercel_command_timing: "Direct starts_only or hybrid with command observations.",
  vercel_sso_membership_history: "Direct events_only or hybrid with membership history.",
  pagerduty_recovery_stability: "Direct current_impacts or hybrid with historical service intervals.",
  pagerduty_policy_history: "Direct current_context or hybrid with opening policy and team history.",
  pagerduty_group_mixing: "Direct observed_groups or hybrid with version and review records.",
  pagerduty_oncall_load: "Direct. Select a team and schedules. Time bounds use Unix minutes.",
  sentry_repeated_notifications: "Direct. Requires instrumented sender receipts in Sentry Logs.",
  sentry_release_comparison: "Direct. Requires instrumented request receipts in Sentry Logs.",
  sentry_latency_mix: "Direct. Choose a project, environment and time window with HTTP spans.",
  sentry_issue_recurrence: "Direct occurrences_only or hybrid with issue state history.",
  supabase_migration_integrity: "Hybrid. Bring the approved migration manifest.",
  supabase_pool_pressure: "Hybrid. Bring connection and queue readings with capacity history.",
  supabase_project_cost_change: "Hybrid. Supply project statements. The API verifies project scope.",
  supabase_function_error_change: "Direct. Select a project, function scope and release time.",
  supabase_recovery_point: "Direct. Requires backup metadata access for one project.",
};

// File-import fields can span several different variants. Show the actual
// evidence needed for the API option where the field names alone are ambiguous.
const examples = {
  aws_cloudwatch_select_recurring_errors: "Select a log group, filter, time window and minimum count.",
  aws_macie_bucket_threshold_review: "Select finding IDs, bucket thresholds and minimum severity.",
  cf_missing_identity_references: "Choose an account and identity provider ID.",
  cf_custom_rule_changes: "Choose an account, zone, ruleset and approved version.",
  sentry_backlog_assignment_review: "Choose an organization, project and age threshold.",
  sentry_latest_verified_event: "Choose an organization, project, issue and time bounds.",
  stripe_card_decline_mix: "Choose account mode, currency, baseline start and period length.",
  stripe_dispute_prior_warnings: "Choose account mode, currency and earliest creation time.",
  vercel_build_stage_regression: "For deployments choose a team, project, deployment and comparison IDs.",
  vercel_canary_stable_references: "Bring the approved revisions for the canary and stable deployments.",
  vercel_route_manifest_history: "Bring an approved route manifest.",
  stripe_destination_delivery_trend: "Supply receiver HTTP attempts. Event times alone cannot prove delivery.",
  stripe_balance_first_difference: "Bring checkpoints or use manual setup for rolling balance history.",
  supabase_compare_edge_builds: "Bring CI build evidence for the deployed function.",
  supabase_reconcile_login_times: "Bring the independent login ledger for the selected account.",
  supabase_reconcile_storage_partitions: "Bring the expected inventory and partition boundaries.",
  cf_queue_balance: "Supply a local ledger or use manual setup for queue metric checkpoints.",
  cf_observed_interruption_time: "Choose a DEX HTTP test or supply monitor observations.",
  pd_dependency_paths: "Choose up to 12 authorized service IDs and a focus service.",
  sentry_incident_phase_review: "Use instrumented incident logs or supply the meaning of selected notes.",
  aws_cloudwatch_rollout_share: "Bring the rollout schedule and version dimension.",
};

export function guidance(entry) {
  const modes = entry.modes ?? [entry.kind];
  const source = entry.kind ? modes.join("/") + ". " : "";
  const fields = entry.evidenceFields;
  const hint = analysis[entry.name] ?? examples[entry.name] ?? (
    fields.length ? "Check evidence for your mode (" + fields.join(", ") + ")."
      : "Select scope and filters at setup.");
  return source + hint + (entry.supportsHistory ? " History modes require manual setup." : "");
}

export function hostRequirement(provider) {
  return "For API reads at launch, set " + requirements(provider) + " in the host environment.\n";
}
