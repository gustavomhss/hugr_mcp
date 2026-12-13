// Production-dependency integration. Only the HTTP and AWS process boundaries are mocked.
import assert from "node:assert/strict";
import { readFile, mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { providerSchemas } from "../providers/session.mjs";
import { exerciseProvider, marker } from "./exercise-provider.mjs";
import { examples as stripe } from "../providers/stripe.examples.mjs";
import { examples as pagerduty } from "../providers/pagerduty.examples.mjs";
import { examples as sentry } from "../providers/sentry.examples.mjs";
import { examples as vercel } from "../providers/vercel.examples.mjs";
import { examples as cloudflare } from "../providers/cloudflare.examples.mjs";
import { examples as supabase } from "../providers/supabase.examples.mjs";
import { examples as awsMetrics } from "../providers/aws-metrics.examples.mjs";
import { examples as awsRecords } from "../providers/aws-records.examples.mjs";

const cases = JSON.parse(await readFile(new URL("../../../evidence/operational-decisions/cases.json", import.meta.url)));
const entries = [stripe, pagerduty, sentry, vercel, cloudflare, supabase, awsMetrics, awsRecords].flatMap(Object.entries);
const examples = new Map(entries);
assert.equal(entries.length, 38);
assert.equal(examples.size, 38);
const { tools } = JSON.parse(await readFile(new URL("../../../catalog/inventory.json", import.meta.url)));
const schemas = providerSchemas();
assert.equal(schemas.length, 108);
assert.deepEqual(new Set(schemas.map(x => x.id)), new Set(tools.map(t => t.id)));
assert.deepEqual(new Set(schemas.filter(s => !s.kind).map(x => x.id)), new Set(cases.map(x => x.id)));

// Pin a decision-bearing field for every wire example, including partial cases.
const expected = {
  stripe_refund_reconciliation: ["confirmedMinusApprovedMinor", -100],
  stripe_order_recovery: ["recovered", 1],
  supabase_migration_integrity: ["verifiedPrefix", 1],
  sentry_release_comparison: ["windows.0.assignedRate", "higher"],
  vercel_canary_comparison: ["comparison", "canary_higher"],
  pagerduty_recovery_stability: ["services.0.continuousSeconds", 3000],
  supabase_pool_pressure: ["series.0.highWithQueue.0.minutes", 2],
  cloudwatch_alarm_explanation: ["observedBreaches", 2],
  cloudwatch_error_recurrence: ["groups.0.after", 2],
  ec2_check_history: ["lines.0.latest", "ok"],
  iam_role_revision_review: ["permissions.changes.0.fields", ["condition_added"]],
  lambda_reservation_headroom: ["margin", -10],
  rds_attributed_cost_review: ["instances.0.directMinor", 313],
  rds_storage_trend: ["volumes.0.secondsToThreshold", 92],
  secrets_rotation_deadlines: ["cycles.0.state", "late"],
  cloudflare_actor_history: ["events.0.state", "supported"],
  cloudflare_fleet_transitions: ["sites.0.disconnected", 1],
  cloudflare_device_regressions: ["devices.0.status", "regression"],
  cloudflare_dns_plan_diff: ["sets.0.missing", ["new"]],
  cloudflare_notification_receipts: ["confirmedDestinations", 1],
  cloudflare_worker_target_review: ["decision", "verified"],
  pagerduty_group_mixing: ["before.mixed", ["group1"]],
  pagerduty_policy_history: ["subsequent.0.policyVsIncident", "different"],
  pagerduty_oncall_load: ["medianMinutes", 30],
  sentry_repeated_notifications: ["rules.0.candidateRepeats", 1],
  sentry_latency_mix: ["reweightedP95Ms", 500],
  sentry_issue_recurrence: ["recurring", ["bug"]],
  stripe_requirement_deadlines: ["requirements.0.links.0.change", "earlier"],
  stripe_cancellation_cohorts: ["deltaBps", 10000],
  stripe_entitlement_gaps: ["recipients.0.result", "confirmed_absent"],
  supabase_project_cost_change: ["projects.0.overMinor", 5],
  supabase_function_error_change: ["rows.0.excessErrors", 3],
  supabase_recovery_point: ["distanceSeconds", 20],
  vercel_build_env_history: ["rows.0.transition", "new"],
  vercel_deployment_retries: ["observedFailures", 1],
  vercel_log_receipts: ["events.0.status", "missing"],
  vercel_command_timing: ["aboveLimit", ["attempt1"]],
  vercel_sso_membership_history: ["membershipAtAttempt", "confirmed"],
};

let total = 0;
const boundExamples = [];
let additionalProviderReads = 0;
for (const { id, name } of cases) {
  const [path, value] = expected[name];
  const { reads, answer, fixed, args, additionalProviderReads: extra } = await exerciseProvider(
    { id, name }, examples.get(id), { [path]: value },
  );
  console.log(JSON.stringify({ id, name, reads, answer }));
  total += reads;
  additionalProviderReads += extra;
  boundExamples.push({ id, fixed, client: Object.keys(args) });
}

// Also exercise the actual --providers entry point from an unrelated directory.
// The preload is only supplied by this test process, never by host JSON or MCP.
const dir = await mkdtemp(join(tmpdir(), "provider-test-"));
try {
  const file = join(dir, "selection.json");
  const id = "stripe/ops_charge_refund_resolver";
  await writeFile(file, JSON.stringify({ version: 1, sources: [{ id, options: stripe[id].options }] }));
  const launcher = fileURLToPath(new URL("../bin/local-decisions.mjs", import.meta.url));
  const args = ["--import", new URL("./provider-preload.mjs", import.meta.url).href, launcher, "--providers", file];
  const transport = new StdioClientTransport({
    command: process.execPath, args, cwd: dir, env: { STRIPE_SECRET_KEY: marker }, stderr: "pipe",
  });
  let stderr = "";
  transport.stderr.on("data", data => { stderr += data; });
  const client = new Client({ name: "provider-process", version: "1" });
  try {
    await client.connect(transport);
    const [tool] = (await client.listTools()).tools;
    assert.equal(tool.name, "stripe_refund_reconciliation");
    const reply = await client.callTool({ name: tool.name, arguments: stripe[id].query });
    assert(!reply.isError);
    assert.equal(reply.structuredContent.findings.answer.decision, "below");
  } finally {
    await client.close();
  }
  assert.equal(stderr, "");
} finally {
  await rm(dir, { recursive: true, force: true });
}
console.log(JSON.stringify({ providerExamples: examples.size, readsExcludingSTS: total, stdio: true }));

assert.equal(additionalProviderReads, 0);
console.log(JSON.stringify({ preflight: cases.length, replayed: cases.length, additionalProviderReads }));

console.log(JSON.stringify({ boundExamples }));

await import("./refund-status-smoke.mjs");
