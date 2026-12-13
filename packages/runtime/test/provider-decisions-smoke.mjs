// Production-dependency integration. Only the HTTP and AWS process boundaries are mocked.
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { readFile, mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { collectDecisions, providerSchemas, preflight, replayBatch } from "../providers/session.mjs";
import { createLocalServer } from "../src/server.ts";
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
assert.deepEqual(new Set(providerSchemas().map(x => x.id)), new Set(cases.map(x => x.id)));

const marker = "test_only_not_a_credential";
const env = Object.fromEntries(["STRIPE_SECRET_KEY", "SENTRY_AUTH_TOKEN", "PAGERDUTY_API_TOKEN",
  "CLOUDFLARE_API_TOKEN", "VERCEL_TOKEN", "SUPABASE_ACCESS_TOKEN", "AWS_ACCESS_KEY_ID",
  "AWS_SECRET_ACCESS_KEY"].map(name => [name, marker]));
const origins = {
  stripe: "api.stripe.com", pagerduty: "api.pagerduty.com", sentry: "sentry.io",
  supabase: "api.supabase.com", vercel: "api.vercel.com", cloudflare: "api.cloudflare.com",
};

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
  const { options, now, query, mock, accountId = "123456789012", region = "us-east-1" } = examples.get(id);
  const prefix = id.split("/")[0];
  const aws = prefix.startsWith("aws-");
  const connection = aws ? { accountId, region } : prefix === "pagerduty" ? { region: "us" }
    : prefix === "sentry" ? { region: "global" } : {};
  let reads = 0;
  const config = { version: 1, sources: [{ id, options, connection }] };
  const deps = {
    env, clock: () => now * 1000,
    async fetchImpl(url, init) {
      assert.equal(url.origin, "https://" + origins[prefix]);
      assert.equal(init.method, "GET");
      assert.equal(init.redirect, "error");
      assert(init.headers.authorization);
      const params = Object.fromEntries(url.searchParams);
      for (const key of Object.keys(params)) {
        const values = url.searchParams.getAll(key);
        if (values.length > 1) params[key] = values;
      }
      reads++;
      const { body, headers } = await mock({ path: url.pathname, query: params });
      return Response.json(body, { headers });
    },
    async run(program, args) {
      assert(aws);
      assert.equal(program, "aws");
      const [service, operation] = args;
      const input = JSON.parse(args.at(-1));
      if (service === "sts") {
        assert.equal(operation, "get-caller-identity");
        return { stdout: JSON.stringify({ Account: accountId }) };
      }
      reads++;
      return { stdout: JSON.stringify(await mock({ service, operation, input })) };
    },
  };
  async function verify(registry, before, fixed = []) {
    const client = new Client({ name: "provider-smoke", version: "1" });
    const server = createLocalServer(registry);
    const [left, right] = InMemoryTransport.createLinkedPair();
    try {
      await server.connect(right);
      await client.connect(left);
      const { tools } = await client.listTools();
      assert.deepEqual(tools.map(t => t.name), [name]);
      const [tool] = tools;
      assert.equal(tool.annotations.readOnlyHint, true);
      assert.match(tool.description, /Provider snapshot started/);
      const args = { ...query };
      for (const key of fixed) {
        assert(!Object.hasOwn(tool.inputSchema.properties, key));
        assert(!tool.inputSchema.required?.includes(key));
        assert(tool.description.includes(JSON.stringify(key) + ":" + JSON.stringify(query[key])));
        delete args[key];
      }
      const result = await client.callTool({ name, arguments: args });
      assert(!result.isError, name + " " + JSON.stringify(result.content));
      const { findings } = result.structuredContent;
      assert.deepEqual(findings.query, query);
      const [path, target] = expected[name];
      assert.deepEqual(path.split(".").reduce((value, key) => value[key], findings.answer), target, name);
      assert.match(findings.sourceSha256, /^[a-f0-9]{64}$/);
      assert(!JSON.stringify([tools, result]).includes(marker));
      assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
      for (const key of fixed) {
        for (const value of [query[key], "not_permitted"]) {
          const override = await client.callTool({ name, arguments: { ...args, [key]: value } });
          assert.equal(override.isError, true);
        }
      }
      const invalid = await client.callTool({ name, arguments: { ...args, connection } });
      assert.equal(invalid.isError, true);
      for (const [key, spec] of Object.entries(tool.inputSchema.properties)) {
        if (!Object.hasOwn(spec, "const")) continue;
        assert.equal(spec.const, query[key]);
        const mismatch = typeof spec.const === "number" ? spec.const + 1 : "other";
        const other = await client.callTool({ name, arguments: { ...query, [key]: mismatch } });
        assert.equal(other.isError, true);
      }
      assert.equal(reads, before);
      return { result, input: tool.inputSchema };
    } finally {
      await client.close();
      await server.close();
    }
  }

  const directory = await mkdtemp(join(tmpdir(), "provider-snapshot-"));
  try {
    const HUGR_MCP_HISTORY_KEY = randomBytes(32).toString("hex");
    config.history = { directory, snapshotTtlSeconds: 300 };
    deps.env = { ...env, HUGR_MCP_HISTORY_KEY };
    const deny = () => {
      additionalProviderReads++;
      assert.fail("unexpected provider read");
    };
    const status = await preflight(config, { ...deps, fetchImpl: deny, run: deny });
    assert.equal(status.providerAccess, "not_checked");
    assert.equal(reads, 0);
    const registry = await collectDecisions(config, deps);
    const before = reads;
    assert(before > 0, id);
    const original = await verify(registry, before);
    const saved = await replayBatch(config, {
      env: { HUGR_MCP_HISTORY_KEY }, clock: () => (now + 1) * 1000, fetchImpl: deny, run: deny,
    });
    assert.deepEqual(await verify(saved.registry, before), original);
    const { answer } = original.result.structuredContent.findings;
    console.log(JSON.stringify({ id, name, reads, answer }));
    total += reads;

    // Compare a second independent collection using only client-controlled inputs.
    const fixed = Object.entries(original.input.properties)
      .filter(([, spec]) => Object.hasOwn(spec, "const")).map(([key]) => key);
    const bound = { ...config, bindScope: true };
    const second = await collectDecisions(bound, deps);
    assert.equal(reads, before * 2);
    const compact = await verify(second, reads, fixed);
    assert.deepEqual(compact.result, original.result);
    const replay = await replayBatch(bound, {
      env: { HUGR_MCP_HISTORY_KEY }, clock: () => (now + 1) * 1000, fetchImpl: deny, run: deny,
    });
    assert.deepEqual(await verify(replay.registry, reads, fixed), compact);
    await assert.rejects(replayBatch(config, deps), e => e.code === "snapshot_mismatch");
    boundExamples.push({ id, fixed, client: Object.keys(query).filter(key => !fixed.includes(key)) });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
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
