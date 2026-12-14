// Explicit opt-in host for local exports. Not imported by the qualified CLI.
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { defineObservationTool } from "../observation-tool.js";
import type { LocalTool } from "../registry.js";
import * as refunds from "@hugr/stripe/decision/ops_charge_refund_resolver";
import * as orders from "@hugr/stripe/decision/payment_failure_triage";
import * as migrations from "@hugr/supabase/decision/schema_deploy_gate";
import * as releases from "@hugr/sentry/decision/deploy_regression_report";
import * as canary from "@hugr/vercel/decision/canary_health_snapshot";
import * as recovery from "@hugr/pagerduty/decision/incident_health_snapshot";
import * as pressure from "@hugr/supabase/decision/connection_pool_diagnostics";
import * as alarm from "@hugr/aws-cloudwatch/decision/alarm_triage";
import * as cloudwatchErrorRecurrence from "@hugr/aws-cloudwatch/decision/log_error_investigation";
import * as ec2CheckHistory from "@hugr/aws-ec2/decision/instance_health_triage";
import * as iamRoleRevisionReview from "@hugr/aws-iam/decision/role_permission_blast_radius";
import * as lambdaReservationHeadroom from "@hugr/aws-lambda/decision/concurrency_capacity_planner";
import * as rdsAttributedCostReview from "@hugr/aws-rds/decision/db_cost_optimizer";
import * as rdsStorageTrend from "@hugr/aws-rds/decision/db_instance_health";
import * as secretsRotationDeadlines from "@hugr/aws-security/decision/secrets_rotation_compliance";
import * as cloudflareActorHistory from "@hugr/cloudflare/decision/account_security_investigation";
import * as cloudflareFleetTransitions from "@hugr/cloudflare/decision/connectivity_investigation";
import * as cloudflareDeviceRegressions from "@hugr/cloudflare/decision/device_posture_triage";
import * as cloudflareDnsPlanDiff from "@hugr/cloudflare/decision/dns_incident_triage";
import * as cloudflareNotificationReceipts from "@hugr/cloudflare/decision/sre_alert_investigation";
import * as cloudflareWorkerTargetReview from "@hugr/cloudflare/decision/worker_dependency_diagnosis";
import * as pagerdutyGroupMixing from "@hugr/pagerduty/decision/alert_grouping_diagnosis";
import * as pagerdutyPolicyHistory from "@hugr/pagerduty/decision/incident_context";
import * as pagerdutyOncallLoad from "@hugr/pagerduty/decision/oncall_program_health_audit";
import * as sentryRepeatedNotifications from "@hugr/sentry/decision/alert_noise_audit";
import * as sentryLatencyMix from "@hugr/sentry/decision/latency_spike_investigation";
import * as sentryIssueRecurrence from "@hugr/sentry/decision/release_regression_analysis";
import * as stripeRequirementDeadlines from "@hugr/stripe/decision/account_capability_inspector";
import * as stripeCancellationCohorts from "@hugr/stripe/decision/cancellation_spike_analysis";
import * as stripeEntitlementGaps from "@hugr/stripe/decision/entitlement_rollout_verifier";
import * as supabaseProjectCostChange from "@hugr/supabase/decision/fleet_cost_audit";
import * as supabaseFunctionErrorChange from "@hugr/supabase/decision/incident_triage";
import * as supabaseRecoveryPoint from "@hugr/supabase/decision/pitr_restore_readiness";
import * as vercelBuildEnvHistory from "@hugr/vercel/decision/broken_env_recovery_check";
import * as vercelDeploymentRetries from "@hugr/vercel/decision/deployment_failure_triage";
import * as vercelLogReceipts from "@hugr/vercel/decision/log_drain_health_check";
import * as vercelCommandTiming from "@hugr/vercel/decision/sandbox_incident_inspector";
import * as vercelSsoMembershipHistory from "@hugr/vercel/decision/sso_lockout_diagnosis";

interface Diagnostic<Q extends z.ZodType, D extends z.ZodType, A extends z.ZodType, S extends z.ZodType = Q> {
  description: string;
  input: Q;
  source: D;
  answer: A;
  queryIssue?(query: z.output<Q> | z.output<S>, data: z.output<D>): { field: string; hint: string } | undefined;
  snapshotFor?(data: z.output<D>): { input: S; description: string } | undefined;
  analyze(query: z.output<Q> | z.output<S>, data: z.output<D>): z.output<A>;
}

type BoundDecision = LocalTool & { acceptsQuery(query: unknown): boolean };

// Bind a validated copy once. Keep the full export with its owner instead of
// returning unrelated orders, incidents or deployments in every MCP response.
export function candidate<Q extends z.ZodType, D extends z.ZodType, A extends z.ZodType, S extends z.ZodType = Q>(
  id: string, name: string, diagnostic: Diagnostic<Q, D, A, S>,
) {
  const { source, answer, analyze } = diagnostic;
  return {
    id, name, description: diagnostic.description,
    schema: () => z.toJSONSchema(source, { io: "input" }),
    contract: () => ({
      name,
      input: z.toJSONSchema(diagnostic.input, { io: "input" }),
      answer: z.toJSONSchema(answer, { io: "output" }),
    }),
    bind(raw: unknown): BoundDecision {
      const data = source.parse(raw);
      if (!isDeepStrictEqual(data, raw)) throw Error("lossy_source");
      // The validated source, never a client flag, selects a narrower question.
      const { input, description } = diagnostic.snapshotFor?.(data) ?? diagnostic;
      const sourceSha256 = createHash("sha256").update(JSON.stringify(raw)).digest("hex");
      const findings = z.strictObject({
        query: input.nonoptional(), sourceSha256: z.string().regex(/^[a-f0-9]{64}$/), answer: answer.nonoptional(),
      }).refine(report => report.sourceSha256 === sourceSha256
        && isDeepStrictEqual(report.answer, analyze(report.query, data)));
      const tool = defineObservationTool({
        id, name, input, findings,
        queryIssue: query => diagnostic.queryIssue?.(query, data),
        description: "Local export only. " + description,
        async run(query) {
          return { query, sourceSha256, answer: analyze(query, data) };
        },
      });
      return {
        ...tool,
        acceptsQuery: query => input.safeParse(query).success,
        descriptor: {
          ...tool.descriptor, annotations: { ...tool.descriptor.annotations, openWorldHint: false },
        },
      };
    },
  };
}

const candidates = [
  candidate("stripe/ops_charge_refund_resolver", "stripe_refund_reconciliation", refunds.diagnostic),
  candidate("stripe/payment_failure_triage", "stripe_order_recovery", orders),
  candidate("supabase/schema_deploy_gate", "supabase_migration_integrity", migrations),
  candidate("sentry/deploy_regression_report", "sentry_release_comparison", releases),
  candidate("vercel/canary_health_snapshot", "vercel_canary_comparison", canary),
  candidate("pagerduty/incident_health_snapshot", "pagerduty_recovery_stability", recovery),
  candidate("supabase/connection_pool_diagnostics", "supabase_pool_pressure", pressure),
  candidate("aws-cloudwatch/alarm_triage", "cloudwatch_alarm_explanation", alarm),
  candidate("aws-cloudwatch/log_error_investigation", "cloudwatch_error_recurrence", cloudwatchErrorRecurrence),
  candidate("aws-ec2/instance_health_triage", "ec2_check_history", ec2CheckHistory),
  candidate("aws-iam/role_permission_blast_radius", "iam_role_revision_review", iamRoleRevisionReview),
  candidate("aws-lambda/concurrency_capacity_planner", "lambda_reservation_headroom", lambdaReservationHeadroom),
  candidate("aws-rds/db_cost_optimizer", "rds_attributed_cost_review", rdsAttributedCostReview),
  candidate("aws-rds/db_instance_health", "rds_storage_trend", rdsStorageTrend),
  candidate("aws-security/secrets_rotation_compliance", "secrets_rotation_deadlines", secretsRotationDeadlines),
  candidate("cloudflare/account_security_investigation", "cloudflare_actor_history", cloudflareActorHistory),
  candidate("cloudflare/connectivity_investigation", "cloudflare_fleet_transitions", cloudflareFleetTransitions),
  candidate("cloudflare/device_posture_triage", "cloudflare_device_regressions", cloudflareDeviceRegressions),
  candidate("cloudflare/dns_incident_triage", "cloudflare_dns_plan_diff", cloudflareDnsPlanDiff),
  candidate("cloudflare/sre_alert_investigation", "cloudflare_notification_receipts", cloudflareNotificationReceipts),
  candidate("cloudflare/worker_dependency_diagnosis", "cloudflare_worker_target_review", cloudflareWorkerTargetReview),
  candidate("pagerduty/alert_grouping_diagnosis", "pagerduty_group_mixing", pagerdutyGroupMixing),
  candidate("pagerduty/incident_context", "pagerduty_policy_history", pagerdutyPolicyHistory),
  candidate("pagerduty/oncall_program_health_audit", "pagerduty_oncall_load", pagerdutyOncallLoad),
  candidate("sentry/alert_noise_audit", "sentry_repeated_notifications", sentryRepeatedNotifications),
  candidate("sentry/latency_spike_investigation", "sentry_latency_mix", sentryLatencyMix),
  candidate("sentry/release_regression_analysis", "sentry_issue_recurrence", sentryIssueRecurrence),
  candidate("stripe/account_capability_inspector", "stripe_requirement_deadlines", stripeRequirementDeadlines),
  candidate("stripe/cancellation_spike_analysis", "stripe_cancellation_cohorts", stripeCancellationCohorts),
  candidate("stripe/entitlement_rollout_verifier", "stripe_entitlement_gaps", stripeEntitlementGaps),
  candidate("supabase/fleet_cost_audit", "supabase_project_cost_change", supabaseProjectCostChange),
  candidate("supabase/incident_triage", "supabase_function_error_change", supabaseFunctionErrorChange),
  candidate("supabase/pitr_restore_readiness", "supabase_recovery_point", supabaseRecoveryPoint),
  candidate("vercel/broken_env_recovery_check", "vercel_build_env_history", vercelBuildEnvHistory),
  candidate("vercel/deployment_failure_triage", "vercel_deployment_retries", vercelDeploymentRetries),
  candidate("vercel/log_drain_health_check", "vercel_log_receipts", vercelLogReceipts),
  candidate("vercel/sandbox_incident_inspector", "vercel_command_timing", vercelCommandTiming),
  candidate("vercel/sso_lockout_diagnosis", "vercel_sso_membership_history", vercelSsoMembershipHistory),
];

const config = z.strictObject({
  version: z.literal(1),
  sources: z.array(z.strictObject({ id: z.string(), data: z.unknown() })).min(1).max(candidates.length),
});

// Public, unbound fields only. Snapshot-specific restrictions still apply at runtime.
export function decisionContracts() {
  return new Map(candidates.map(c => [c.id, c.contract()] as const));
}

export function sourceSchemas() {
  return candidates.map(c => ({ id: c.id, name: c.name, data: c.schema() }));
}

export function sourceDescriptions(): Map<string, string> {
  return new Map(candidates.map(c => [c.id, c.description]));
}

export function bindDecisions(raw: unknown): ReadonlyMap<string, BoundDecision> {
  const { sources } = config.parse(raw);
  const registry = new Map<string, BoundDecision>();
  for (const { id, data } of sources) {
    const entry = candidates.find(c => c.id === id);
    if (!entry || registry.has(entry.name)) throw Error("invalid_source_selection");
    registry.set(entry.name, entry.bind(data));
  }
  return registry;
}
