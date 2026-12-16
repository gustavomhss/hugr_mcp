import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { configure } from "./configure.mjs";
import { diagnostics, matches } from "./configure-search.mjs";
import { investigationPlan, investigate } from "../providers/investigations.mjs";
import { collectBatch, preflight, providerSchemas } from "../providers/session.mjs";

const cli = fileURLToPath(new URL("local-decisions.mjs", import.meta.url));

async function destination(t) {
  const dir = await mkdtemp(join(tmpdir(), "hugr setup-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return join(dir, "my selection.json");
}

async function run(path, ...answers) {
  let stdout = "", stderr = "";
  const ok = await configure(path, {
    input: Readable.from([answers.join("\n") + "\n"]),
    output: { write: text => { stdout += text; } },
    diagnostics: { write: text => { stderr += text; } },
  });
  return { ok, stdout, stderr };
}

test("checkout --init emits only MCP JSON on stdout and creates a runnable private local selection", async t => {
  const path = await destination(t);
  const child = spawnSync(process.execPath, [cli, "--init", path], {
    input: "demo\n\n", encoding: "utf8", env: { CLOUDFLARE_API_TOKEN: "must-never-escape" },
  });
  assert.equal(child.status, 0, child.stderr);
  const { hugr } = JSON.parse(child.stdout).mcpServers;
  assert.deepEqual(hugr, { command: process.execPath, args: [cli, "--providers", path] });
  const preview = spawnSync(hugr.command, [hugr.args[0], "--preflight", path], { encoding: "utf8", env: {} });
  assert.equal(preview.status, 0, preview.stderr);
  assert.equal(JSON.parse(preview.stdout).status, "configuration_valid");
  assert.match(child.stderr, /Synthetic local/);
  assert.match(child.stderr, /Added cf_queue_balance .*Local inputs only/);
  assert.match(child.stderr, /--preflight/);
  const contents = await readFile(path, "utf8");
  assert.doesNotMatch(child.stderr + child.stdout + contents, /must-never-escape|CLOUDFLARE_API_TOKEN/);
  assert.equal((await stat(path)).mode & 0o777, 0o600);
  const { registry } = await collectBatch(JSON.parse(contents), { env: {} });
  const result = await registry.get("cf_queue_balance").invoke({}, new AbortController().signal);
  assert.equal(result.structuredContent.findings.answer.growth, 60);
  assert.equal(result.structuredContent.findings.answer.shortfall, 40);
});

test("CLI explains terminal and stdio modes and gives redacted recovery steps", async t => {
  const path = await destination(t);
  const launch = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", env: {} });
  const help = launch("--help");
  assert.equal(help.status, 0);
  assert.match(help.stdout, /investigate, demo, all/);
  assert.match(help.stdout, /Stdio servers wait for requests/);
  const failed = (args, expected) => {
    const child = launch(...args);
    assert.equal(child.status, 1);
    assert.equal(child.stdout, "");
    assert.match(child.stderr, expected);
    assert.ok(!child.stderr.includes(path));
    assert.doesNotMatch(child.stderr, /private-input|ch_private/);
  };
  failed([], /--help.*--init/);
  await writeFile(path, '{"private-input":');
  failed(["--preflight", path], /invalid_setup.*readable JSON/);
  await writeFile(path, '{"version":1,"sources":[{"id":"private-input","options":{}}]}');
  failed(["--preflight", path], /invalid_config.*--provider-schemas/);
  failed(["--investigation-plan", path], /invalid_setup.*choose investigate/);
  const selected = path + ".stripe";
  assert.ok((await run(selected, "stripe", "ch_private", "test", "")).ok);
  failed(["--preflight", selected], /not_configured.*MCP host environment/);
});

test("menu help and failed entries preserve earlier choices and never echo rejected input", async t => {
  const path = await destination(t);
  const result = await run(path, "demo", "help", "catalog", "stripe", "stripe_refund_reconciliation",
    '{"private-input":', "stripe", "ch_private", "private-input",
    "catalog", "stripe", "stripe_requirement_deadlines",
    '{"automatic":true,"account":"shop","id":"acct_A","capabilities":[{"id":"card_payments","alias":"cards"}]}', "", "");
  assert.ok(result.ok, result.stderr);
  assert.equal(result.stderr.match(/Provider shortcuts/g).length, 2);
  assert.match(result.stderr, /JSON object on one line/);
  assert.match(result.stderr, /Choose test or live/);
  assert.match(result.stderr, /needs private history/);
  const bytes = await readFile(path, "utf8");
  assert.doesNotMatch(result.stdout + result.stderr + bytes, /private-input|ch_private|acct_A/);
  assert.deepEqual(JSON.parse(bytes).sources.map(s => s.id), ["cloudflare/platform_incident_triage"]);
});

test("seven presets use actual provider schemas, bind scope and identify credentials without reading them", async t => {
  const path = await destination(t);
  const { ok, stderr } = await run(path, "stripe", "ch_demo", "",
    "supabase", "abcdefghijklmnopqrst", "pagerduty", "eu", "A, B, C", "C",
    "vercel", "team_demo", "prj_demo", "", "cloudflare", "a".repeat(32), "",
    "sentry", "de", "acme", "123", "prod", "", "1699999700", "1699999940",
    "aws", "123456789012", "us-east-1", "", "demo-orders", "");
  assert.ok(ok, stderr);
  const bytes = await readFile(path, "utf8");
  const selection = JSON.parse(bytes);
  assert.equal(selection.sources.length, 7, stderr);
  assert.equal(selection.bindScope, true);
  assert.deepEqual(selection.sources[0].options, { mode: "refunds_only", id: "ch_demo", live: false });
  assert.deepEqual(selection.sources[2].options, { services: ["A", "B", "C"], focus: ["C"] });
  assert.deepEqual(selection.sources[5].connection, { region: "de" });
  assert.deepEqual(selection.sources[6].connection, { accountId: "123456789012", region: "us-east-1" });
  const keys = ["STRIPE_SECRET_KEY", "SUPABASE_ACCESS_TOKEN", "PAGERDUTY_API_TOKEN", "VERCEL_TOKEN",
    "CLOUDFLARE_API_TOKEN", "SENTRY_AUTH_TOKEN", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN"];
  for (const key of keys) assert.ok(stderr.includes(key), key);
  assert.doesNotMatch(bytes, /TOKEN|SECRET|KEY|configuration-only/);
  await assert.rejects(preflight(selection, { env: {} }), { code: "not_configured" });
  const env = Object.fromEntries(keys.map(k => [k, "not-used"]));
  assert.equal((await preflight(selection, { env })).providerAccess, "not_checked");
});

test("catalog accepts names from both registries and rejects invalid input without echo or duplicate entries", async t => {
  const path = await destination(t);
  const { ok, stderr, stdout } = await run(path,
    "stripe", "ch_bad", "accidental-secret",
    "catalog", "stripe", "stripe_refund_reconciliation",
    '{"mode":"refunds_only","id":"ch_test","live":true}', '{"token":"accidental-secret"}',
    "catalog", "stripe", "stripe_refund_reconciliation",
    '{"mode":"refunds_only","id":"ch_test","live":true}', "",
    "stripe", "ch_second", "",
    "catalog", "pagerduty", "pd_dependency_paths", '{"services":["A","B"],"focus":["B"]}', '{"region":"us"}', "");
  assert.ok(ok, stderr);
  assert.match(stderr, /already selected/);
  assert.match(stderr, /Invalid preset/);
  const bytes = await readFile(path, "utf8");
  assert.doesNotMatch(stderr + stdout + bytes, /accidental-secret|ch_second/);
  const { sources } = JSON.parse(bytes);
  assert.equal(sources.length, 2);
  assert.equal(sources[0].options.live, true);
  assert.equal(sources[1].id, "pagerduty/service_topology_snapshot");
});

test("invalid paths, interrupted sessions and symlinks cannot overwrite a file", async t => {
  const path = await destination(t);
  assert.equal((await run("relative.json", "demo", "")).ok, false);
  assert.equal((await run(path, "demo")).ok, false);
  assert.equal((await run(path, "stripe", "invalid", "test")).ok, false);
  await assert.rejects(stat(path), { code: "ENOENT" });
  await writeFile(path, "keep");
  await symlink(path, path + ".link");
  for (const name of [path, path + ".link"]) {
    const result = await run(name, "demo", "");
    assert.equal(result.ok, false);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /already exists/);
  }
  assert.equal(await readFile(path, "utf8"), "keep");
});


test("question search covers the full operational catalog and resolves only selected resources at startup", async t => {
  assert.equal(diagnostics().length, 108);
  assert.deepEqual(diagnostics().map(s => s.id), providerSchemas().map(s => s.id));
  for (const s of diagnostics()) {
    assert.ok(s.name && s.question, s.id);
    assert.deepEqual(matches(s.name), [s], s.name);
    assert.deepEqual(matches(s.id), [s], s.id);
  }
  assert.equal(matches("How do I reconcile Stripe refunds?")[0].name, "stripe_refund_reconciliation");
  const path = await destination(t);
  const result = await run(path, "search", "noSuchQuestion", "search", "stripe refunds",
    "stripe_refund_reconciliation", "pi_Example", "test", "acct_A",
    "search", "deployment retries", "vercel/deployment_failure_triage", "team_demo", "name", "my-project", "", "",
    "search", "recovery point", "supabase/pitr_restore_readiness", "abcdefghijklmnopqrst", "no", "yes", "");
  assert.ok(result.ok, result.stderr);
  assert.match(result.stderr, /No matching/);
  assert.doesNotMatch(result.stderr, /Invalid preset/);
  const { sources } = JSON.parse(await readFile(path, "utf8"));
  assert.deepEqual(sources.map(s => s.id), ["stripe/ops_charge_refund_resolver", "vercel/deployment_failure_triage",
    "supabase/pitr_restore_readiness"], result.stderr);
  assert.deepEqual(sources[0].options, { mode: "refunds_only", live: false, paymentIntent: "pi_Example" });
  assert.deepEqual(sources[0].connection, { connectedAccount: "acct_A" });
  assert.deepEqual(sources[1].options, { teamId: "team_demo", projectName: "my-project", project: "app", lookbackSeconds: 3600 });
  assert.deepEqual(sources[2].options, { ref: "abcdefghijklmnopqrst" });
  assert.doesNotMatch(result.stdout + result.stderr, /my-project|pi_Example|acct_A/);
});

const topics = ["revenue", "deployment", "latency", "incident", "cost", "payment"];
test("each guided demo and the combined case run locally without credentials", async t => {
  for (const topic of ["all", ...topics]) {
    const path = await destination(t);
    const { ok, stderr, stdout } = await run(path, "investigate", "demo", topic);
    assert.ok(ok, stderr);
    assert.deepEqual(JSON.parse(stdout).mcpServers.hugr.args.slice(-2), ["--investigate", path]);
    assert.match(stderr, /--investigation-plan/);
    assert.doesNotMatch(stderr, /SECRET|_TOKEN/);
    const c = JSON.parse(await readFile(path, "utf8"));
    const expectedLocal = ["all", "latency", "payment"].includes(topic) ? ["cloudflare/incident_triage"] : [];
    assert.equal(c.synthetic, true);
    const { synthetic, ...legacy } = c;
    assert.equal((await investigationPlan(legacy)).synthetic, true, topic);
    assert.equal((await investigationPlan(c)).synthetic, true);
    assert.deepEqual((await investigationPlan(c)).collection, expectedLocal);
    if (expectedLocal.length) {
      const { sources } = await preflight({ version: 1, sources: c.sources.filter(s => s.options) }, { env: {} });
      assert.deepEqual(sources.map(s => s.kind), ["local"]);
    }
    const registry = await investigate(c, { env: {} });
    assert.deepEqual([...registry.keys()].map(name => name.split("_")[1]), topic === "all" ? topics : [topic]);
    for (const tool of registry.values()) {
      const response = await tool.invoke({}, new AbortController().signal);
      assert.ok(response.structuredContent?.findings, topic);
      assert.match(tool.descriptor.description, /^Synthetic demo/);
      assert.equal(response.structuredContent.findings.synthetic, true);
      assert.match(response.structuredContent.findings.explanation, /^Synthetic demo/);
    }
  }
});

test("invalid case dates stop before asking for provider scope", async t => {
  const path = await destination(t);
  const end = Math.floor(Date.now() / 60000) * 60 - 60;
  const result = await run(path, "investigate", "api", "latency", "shop", "test", end - 180, end);
  assert.equal(result.ok, false);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /even steps/);
  assert.match(result.stderr, /No case saved.*--init/);
  assert.doesNotMatch(result.stderr, /Sentry region/);
  await assert.rejects(stat(path), { code: "ENOENT" });
});

test("guided API cases validate one scoped plan per question without providers or credential input", async t => {
  const end = Math.floor(Date.now() / 60000) * 60 - 60, start = end - 600;
  const sentry = ["global", "acme", "123"];
  const aws = ["123456789012", "us-east-1"];
  const cases = {
    revenue: [start, end, "cus_A", "test", "usd"],
    cost: [1741478400, 1741564800, "aws,vercel,supabase", ...aws, "yes", "team_demo", "abcdefghijklmnopqrst"],
    payment: [start, end + 3600, ...sentry, "77", "pi_A", "test"],
    deployment: [start, end, "production", ...aws, "/demo/shop", "team_demo", "id", "prj_demo"],
    incident: [start, end + 3600, ...sentry, "77", "eu", "PINC1"],
    latency: [start, end, ...sentry, ...aws, "Demo/Checkout", "Latency", "Stage", "test", ""],
  };
  for (const [topic, answers] of Object.entries(cases)) {
    const path = await destination(t);
    const { ok, stderr, stdout } = await run(path, "investigate", "api", topic, "shop", "test", ...answers, "yes");
    assert.ok(ok, stderr);
    const contents = await readFile(path, "utf8");
    const c = JSON.parse(contents);
    const plan = await investigationPlan(c);
    assert.deepEqual(plan.questions.map(q => q.name.split("_")[1]), [topic]);
    assert.deepEqual(plan.collection, plan.questions[0].sources);
    assert.equal(plan.providerAccess, "not_checked");
    assert.equal(JSON.parse(stdout).mcpServers.hugr.args.at(-2), "--investigate");
    assert.doesNotMatch(contents + stdout + stderr, /configuration-only/);
    assert.match(stderr, /_TOKEN|_KEY/);
    if (topic === "revenue") assert.deepEqual(c.billing, { stripe: { customer: "cus_A", currency: "usd", live: false } });
    if (topic === "cost") assert.equal(c.billing.aws.acceptCostExplorerCharges, true);
    if (topic === "deployment") assert.equal(c.target, "production");
    if (topic === "incident") assert.deepEqual(c.sources[0].options.serviceId, { fromIncident: true });
  }
});

test("billing requires valid scopes and explicit approval, mixed sessions never widen a selection", async t => {
  const path = await destination(t);
  for (const [topic, environment, ...answers] of [
    ["cost", "test", "aws", "123456789012", "us-east-1", "no", "yes"],
    ["cost", "test", "vercel", "team_A", ""],
    ["revenue", "test", "accidental-secret", "test", "usd", "yes"],
    ["revenue", "prod", "cus_A", "test", "usd", "yes"],
    ["revenue", "test", "cus_A", "test", "usd"],
  ]) {
    const r = await run(path, "investigate", "api", topic, "shop", environment, 1741478400, 1741564800, ...answers);
    assert.equal(r.ok, false);
    assert.equal(r.stdout, "");
    assert.doesNotMatch(r.stderr, /accidental-secret/);
    await assert.rejects(stat(path), { code: "ENOENT" });
  }
  const mixed = await run(path, "demo", "investigate", "");
  assert.ok(mixed.ok);
  assert.match(mixed.stderr, /separate --init/);
  assert.equal(JSON.parse(mixed.stdout).mcpServers.hugr.args.at(-2), "--providers");
});

test("guided API deployment rejects preview before saving or asking for provider scope", async t => {
  const path = await destination(t);
  const result = await run(path, "investigate", "api", "deployment", "shop", "test", 1699999400, 1699999900,
    "preview", "123456789012", "us-east-1", "/demo/shop", "team_demo", "id", "prj_demo", "yes");
  assert.equal(result.ok, false);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /production only/);
  assert.doesNotMatch(result.stderr, /AWS account ID/);
  await assert.rejects(readFile(path), { code: "ENOENT" });
});
