import { z } from "zod";
const alias = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,95}$/);
export const reviewSchema = z.strictObject({
  case: alias, population: alias,
  anchors: z.record(z.string().max(96), z.union([z.string().min(1).max(200), z.number(), z.boolean()])),
});

// These paths are owned by the runtime. Operator aliases assert relationships
// across namespaces. Concrete anchors constrain the inputs of that assertion.
const anchors = {
  "vercel/artifact_storage_audit": "project baseline.release revised.release",
  "vercel/edge_config_investigation": "project baseline.release revised.release",
  "vercel/build_cache_health": "project build answer.revision",
  "vercel/check_gated_promotion": "teamId projectId deploymentId revision",
  "vercel/canary_rollback_context": "teamId projectId canaryId aliasId",
  "vercel/feature_flag_deployment_state": "teamId projectId environment baselineId revisedId",
  "vercel/firewall_bypass_audit": "project capture.at",
  "vercel/firewall_incident_state": "project baseline.at revised.at",
  "vercel/ssl_cert_health": "teamId inventory.at by",
  "vercel/webhook_registration_check": "teamId projectId",
  "sentry/pre_deploy_baseline_snapshot": "organization release environment manifest",
  "sentry/error_backlog_overview": "organization projectId days",
  "sentry/postmortem_builder": "incident",
  "sentry/issue_triage_and_forensics": "organization projectId issueId start end",
  "pagerduty/deployment_rca": "incident environment answer.service answer.openedAt",
  "pagerduty/status_post_ready": "incident answer.service answer.openedAt",
  "pagerduty/incident_automation_triage": "incident answer.service answer.openedAt",
  "pagerduty/escalation_resolver": "shift start end",
  "pagerduty/related_incident_audit": "queue.cutoff queue.nominations",
  "pagerduty/workflow_finder": "before.workflow after.workflow before.at after.at",
  "pagerduty/required_field_audit": "policy.version services",
  "pagerduty/service_topology_snapshot": "services focus",
  "cloudflare/incident_triage": "monitor window.start window.end",
  "cloudflare/bgp_anomaly_investigation": "account service window.start window.end",
  "cloudflare/platform_incident_triage": "queue window.start window.end",
  "cloudflare/emergency_network_triage": "accountId before.at",
  "cloudflare/weekly_threat_landscape": "series category current.window.start current.window.end",
  "cloudflare/campaign_ioc_investigation": "account dataset event",
  "cloudflare/threat_triage": "account message",
  "aws-lambda/function_health_snapshot": "id functionName version connection.accountId connection.region",
  "aws-rds/db_event_log": "id name end seconds connection.accountId connection.region",
  "supabase/storage_compliance_snapshot": "ref bucket expected.at observed.at",
  "supabase/replica_scale_readiness": "ref readings.at",
  "supabase/jwt_rotation_scope": "ref policy.revision",
  "supabase/network_threat_view": "ref answer.revision",
  "stripe/authorization_pattern_analysis": "live currency baselineStart duration",
  "stripe/payment_3ds_diagnosis": "live currency attempt",
  "stripe/webhook_delivery_lag_vs_edge": "live destination baselineStart duration followUp",
  "stripe/dispute_portfolio_review": "live currency since cutoff",
  "stripe/fraud_coverage_gap_analysis": "live currency since",
  "stripe/balance_fund_flow_reconciliation": "live currency opening.at",
  "stripe/price_migration_verifier": "live currency price changeAt",
  "stripe/transaction_dispute_evidence_chain": "live disputes",
  "stripe/terminal_fleet_audit": "live expectedAt expected",
};
export function reviewRequiredFields(id) {
  return Object.hasOwn(anchors, id) ? anchors[id].split(" ") : [];
}

import { createHash } from "node:crypto";
import { canonical } from "../history.mjs";
const digest = v => createHash("sha256").update(JSON.stringify(canonical(v))).digest("hex");
const placeholder = /^(unknown|none|unavailable|unspecified|null|n\/a)$/i;
export function reviewBinding(id, review, options, connection, data) {
  const parsed = reviewSchema.safeParse(review);
  const fields = reviewRequiredFields(id);
  if (!parsed.success || !fields.length) return null;
  const { anchors, case: caseId, population } = parsed.data;
  if (placeholder.test(caseId) || placeholder.test(population) || fields.length !== Object.keys(anchors).length) return null;
  for (const field of fields) {
    const v = field.split(".").reduce((acc, key) =>
      acc && typeof acc === "object" && Object.hasOwn(acc,key) ? acc[key] : undefined,
      { ...options, connection, answer: data.answer });
    if (!Object.hasOwn(anchors,field) || (Array.isArray(v) ? digest(v) : v) !== anchors[field] ||
      (typeof v === "string" && (!v.trim() || placeholder.test(v)))) return null;
  }
  // Retain only fingerprints of the operator's claim and comparable private
  // dimensions. No raw options, aliases or account identifiers enter MCP.
  const dims = {};
  const provider = id.split("/")[0];
  const comparable = { vercel:["teamId","projectId","project"], supabase:["ref"],
    cloudflare:["account","accountId"], sentry:["organization","projectId"] };
  for (const key of comparable[provider] ?? []) {
    if (Object.hasOwn(anchors,key)) dims[provider+"."+key] = digest(anchors[key]);
  }
  if (provider === "stripe") dims.stripe = digest(connection?.connectedAccount ?? "default");
  if (provider.startsWith("aws-")) dims.aws = digest([connection.accountId,connection.region]);
  return { group: digest([caseId, population]), dims, source: data.sourceSha256,
    ...(provider === "sentry" && Array.isArray(options.manifest) && { projects: options.manifest.map(p => digest(p.projectId)) }) };
}

export function verifyBinding(answers, sources) {
  const dims = new Map();
  let group;
  for (const id of answers.keys()) {
    const review = sources.get(id)?.tool?.snapshot?.review;
    if (!review?.group || review.source !== answers.get(id).sourceSha256 || (group && group !== review.group)) return false;
    group = review.group;
    for (const [key,value] of Object.entries(review.dims)) {
      if (dims.has(key) && dims.get(key) !== value) return false;
      dims.set(key, value);
    }
  }
  const get = id => answers.get(id)?.answer;
  const auth = get("stripe/authorization_pattern_analysis");
  const attempt = get("stripe/payment_3ds_diagnosis");
  const monitor = get("cloudflare/incident_triage");
  if (auth && attempt) {
    const start = auth.baselineStart + auth.duration, end = start + auth.duration;
    if (!Number.isSafeInteger(end) || attempt.openedAt == null || attempt.openedAt < start || attempt.openedAt >= end)
      return false;
    if (monitor && !monitor.observedInterruptions.some(r => r.start < end && r.end > start)) return false;
  }
  const fields = get("pagerduty/required_field_audit");
  const topology = get("pagerduty/service_topology_snapshot");
  const status = get("pagerduty/status_post_ready");
  if (fields && topology && status &&
      (topology.focus.length !== 1 || !topology.paths.some(p => p.service === status.service && p.focus === topology.focus[0]))) return false;
  const sentry = get("sentry/pre_deploy_baseline_snapshot");
  if (sentry && get("sentry/error_backlog_overview")) {
    const selected = sources.get("sentry/pre_deploy_baseline_snapshot").tool.snapshot.review;
    if (!selected.projects.some(project => project === dims.get("sentry.projectId"))) return false;
  }
  return group !== undefined && answers.size === sources.size;
}
