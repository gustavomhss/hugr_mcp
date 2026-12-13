// Disk-backed, two-session checks with synthetic HTTP and AWS responses.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath, pathToFileURL } from "node:url";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { isBuiltin } from "node:module";
import { build } from "esbuild";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createLocalServer } from "../src/server.ts";
import { collectBatch, evidenceTemplates, providerSchemas, replayBatch } from "../providers/session.mjs";
import { caller, checkCommand, checkRequest } from "./reviewed-operations.mjs";

const args = process.argv.slice(2);
assert(args.length === 0 || (args.length === 3 && args[0] === "--launcher"
  && isAbsolute(args[1]) && args[2] === "--commands-only"),
  "Usage: history-smoke.mjs [--launcher ABSOLUTE_PATH --commands-only]");
const commandOnly = args.length > 0;
// Fixed questions exercise their own scoped imports in exercise-provider.
const schemas = providerSchemas().filter(s => !s.kind);
assert.equal(schemas.length, 38);
const groups = ["aws-records", "stripe", "vercel", "supabase", "sentry", "pagerduty", "cloudflare"];
const histories = {}, examples = {};
for (const group of [...groups, "aws-metrics"]) {
  Object.assign(examples, (await import("../providers/" + group + ".examples.mjs")).examples);
  if (groups.includes(group)) Object.assign(histories, (await import("../providers/" + group + ".history.examples.mjs")).histories);
}
assert.equal(schemas.filter(s => s.evidenceFields.length).length, 22);
assert.equal(Object.keys(histories).length, 13);
assert.deepEqual(new Set(schemas.filter(s => s.supportsHistory).map(s => s.id)), new Set(Object.keys(histories)));

const env = Object.fromEntries(["STRIPE_SECRET_KEY", "SENTRY_AUTH_TOKEN", "PAGERDUTY_API_TOKEN",
  "CLOUDFLARE_API_TOKEN", "VERCEL_TOKEN", "SUPABASE_ACCESS_TOKEN", "AWS_ACCESS_KEY_ID",
  "AWS_SECRET_ACCESS_KEY"].map(name => [name, "synthetic"]));
env.HUGR_MCP_HISTORY_KEY = randomBytes(32).toString("hex");

async function exercise(id, sample, directory, fields = []) {
  const { now, mock, query, region = "us-east-1", accountId = "123456789012" } = sample;
  const connection = id.startsWith("aws-") ? { region, accountId } : id.startsWith("sentry/") ?
    { region: "global" } : id.startsWith("pagerduty/") ? { region: "us" } : {};
  const options = structuredClone(sample.options);
  const source = { id, options, connection };
  const config = { version: 1, sources: [source] };
  if (fields.length) {
    const file = join(directory, "producer.json");
    source.evidence = { file, fields };
    const records = {};
    for (const key of fields) {
      records[key] = options[key];
      delete options[key];
    }
    const [template] = evidenceTemplates(config);
    await writeFile(file, JSON.stringify({ ...template, observedAt: now, options: records }));
  } else config.history = { directory, snapshotTtlSeconds: 120 };
  const { registry, seeded } = await collectBatch(config, {
    env, clock: () => now * 1000,
    async fetchImpl(url, init) {
      checkRequest(id, url, init);
      const query = Object.fromEntries(url.searchParams);
      for (const k in query) {
        const values = url.searchParams.getAll(k);
        if (values.length > 1) query[k] = values;
      }
      const { body, headers } = await mock({ path: url.pathname, query });
      return Response.json(body, { headers });
    },
    async run(_, args) {
      const [service, operation] = args;
      checkCommand(id, service, operation);
      const input = JSON.parse(args.at(-1));
      const body = service === "sts" ? caller(accountId) : await mock({ service, operation, input });
      return { stdout: JSON.stringify(body) };
    },
  });
  if (seeded.length) {
    assert.deepEqual(seeded, [id]);
    assert.equal(registry.size, 0);
    return null;
  }
  if (config.history) {
    const { registry: offline } = await replayBatch(config, {
      env: { HUGR_MCP_HISTORY_KEY: env.HUGR_MCP_HISTORY_KEY }, clock: () => (now + 1) * 1000,
    });
    const [saved] = offline.values();
    const [fresh] = registry.values();
    const signal = new AbortController().signal;
    assert.deepEqual(await saved.invoke(query, signal), await fresh.invoke(query, signal));
  }
  const server = createLocalServer(registry);
  const client = new Client({ name: "history", version: "1" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(a);
    await client.connect(b);
    const { tools } = await client.listTools();
    assert.equal(tools.length, 1);
    const name = tools[0].name;
    const reply = await client.callTool({ name, arguments: query });
    assert(!reply.isError, id);
    assert(!JSON.stringify([tools, reply]).includes(directory));
    const invalid = await client.callTool({ name, arguments: { ...query, history: {} } });
    assert.equal(invalid.isError, true);
    return reply.structuredContent.findings.answer;
  } finally {
    await client.close();
    await server.close();
  }
}

function splitExample(id) {
  const e = examples[id];
  if (id === "stripe/cancellation_spike_analysis") {
    const { fixedLifetimePrice, ...options } = e.options;
    return { ...e, options: { ...options, additionalPrices: [], priceHistory: {
      through: e.now, coverage: "complete", rows: [
        { subscription: "sub_A", price: options.price, from: e.now - 100, until: e.now - 1 },
      ],
    } } };
  }
  if (id.startsWith("aws-rds/") || id.startsWith("aws-security/")) {
    const first = histories[id].first;
    const { trackConfiguration, trackRotations, ...options } = first.options;
    return { ...first, options };
  }
  if (id === "stripe/account_capability_inspector") {
    const { baselineAt, capabilities, ...options } = e.options;
    const rows = capabilities.map(({ id, ...r }) => r);
    return { ...e, options: { ...options, previousCapture: { at: baselineAt, rows },
      capabilities: capabilities.map(({ id, alias }) => ({ id, alias })) } };
  }
  return e;
}

const checks = {
  "stripe/account_capability_inspector": a => assert.equal(a.requirements[0].links[0].change, "earlier"),
  "aws-security/secrets_rotation_compliance": a => assert.deepEqual(a.cycles.map(c => c.cycle), ["A", "B"]),
  "aws-rds/db_cost_optimizer": a => assert.equal(a.instances[0].directMinor, 313),
  "aws-rds/db_instance_health": a => assert.equal(a.volumes[0].secondsToThreshold, 92),
  "vercel/canary_health_snapshot": a => assert.equal(a.alignedWindows, 2),
  "vercel/log_drain_health_check": a => assert.equal(a.events[0].status, "late"),
  "vercel/sso_lockout_diagnosis": a => assert.deepEqual(a.timeline.map(r => r.state), ["confirmed", "absent"]),
  "supabase/connection_pool_diagnostics": a => assert.equal(a.series[0].highWithQueue[0].minutes, 2),
  "supabase/fleet_cost_audit": a => assert.equal(a.projects[0].deltaMinor, 13),
  "sentry/release_regression_analysis": a => assert.deepEqual(a.recurring, ["bug"]),
  "pagerduty/incident_health_snapshot": a => assert.equal(a.services[1].decision, "inconclusive"),
  "pagerduty/incident_context": a => assert.deepEqual(a.subsequent.map(s => s.state), ["unique", "gap", "unique"]),
  "cloudflare/device_posture_triage": a => assert.equal(a.devices[0].status, "regression"),
};

async function verifyCommands(temp) {
  const id = "stripe/account_capability_inspector";
  const { first, second } = histories[id];
  const directory = join(temp, "cli");
  const file = join(temp, "client.json");
  const program = args[1] ?? fileURLToPath(new URL("../bin/local-decisions.mjs", import.meta.url));
  // The child receives only a plain-JavaScript simulation file outside the checkout.
  // No TypeScript loader or workspace dependency is available to the packaged host.
  const preload = join(temp, "history-preload.mjs");
  const simulation = await build({
    entryPoints: [fileURLToPath(new URL("./history-preload.mjs", import.meta.url))],
    outfile: preload, bundle: true, platform: "node", target: "node22.12", format: "esm", metafile: true,
    logLevel: "silent",
  });
  assert.equal(simulation.warnings.length, 0);
  for (const output of Object.values(simulation.metafile.outputs)) {
    assert(output.imports.every(item => item.external && isBuiltin(item.path)));
  }
  const prefix = ["--import", pathToFileURL(preload).href, program];
  const config = { version: 1, history: { directory, snapshotTtlSeconds: 300 }, sources: [{ id, options: first.options }] };
  await writeFile(file, JSON.stringify(config));
  const launch = promisify(execFile);
  const commandEnv = { PATH: "", HOME: temp, STRIPE_SECRET_KEY: env.STRIPE_SECRET_KEY,
    HUGR_MCP_HISTORY_KEY: env.HUGR_MCP_HISTORY_KEY };
  const options = { cwd: temp, env: { ...commandEnv, TEST_PHASE: "first" } };
  const check = await launch(process.execPath, [...prefix, "--preflight", file],
    { cwd: temp, env: { ...commandEnv, TEST_PHASE: "offline" } });
  assert.equal(check.stderr, "");
  assert.equal(JSON.parse(check.stdout).providerAccess, "not_checked");
  assert(!check.stdout.includes(first.options.id));
  const { stdout, stderr } = await launch(process.execPath, [...prefix, "--collect-once", file], options);
  assert.equal(stderr, "");
  assert.deepEqual(JSON.parse(stdout), { ready: [], seeded: [id] });
  const client = new Client({ name: "history-command", version: "1" });
  const transport = new StdioClientTransport({
    cwd: temp, command: process.execPath, args: [...prefix, "--providers", file],
    env: { ...commandEnv, TEST_PHASE: "second" }, stderr: "pipe",
  });
  let diagnostics = "";
  let observed;
  transport.stderr.on("data", data => { diagnostics += data; });
  try {
    await client.connect(transport);
    const result = await client.callTool({ name: "stripe_requirement_deadlines", arguments: second.query });
    observed = result;
    checks[id](result.structuredContent.findings.answer);
    assert.equal(result.structuredContent.findings.answer.baselineAt, first.now);
  } finally { await client.close(); }
  assert.equal(diagnostics, "");
  // Repeat on a fresh store with only scheduled collectors before the offline client.
  config.history.directory = join(temp, "scheduled");
  await writeFile(file, JSON.stringify(config));
  const collect = [...prefix, "--collect-once", file];
  const seed = await launch(process.execPath, collect, options);
  assert.deepEqual(JSON.parse(seed.stdout), { ready: [], seeded: [id] });
  const ready = await launch(process.execPath, collect, { cwd: temp, env: { ...commandEnv, TEST_PHASE: "second" } });
  assert.deepEqual(JSON.parse(ready.stdout), { ready: [id], seeded: [] });
  const reader = new Client({ name: "saved-command", version: "1" });
  const local = new StdioClientTransport({
    cwd: temp, command: process.execPath, args: [...prefix, "--replay", file],
    env: { PATH: "", HOME: temp, HUGR_MCP_HISTORY_KEY: env.HUGR_MCP_HISTORY_KEY, TEST_PHASE: "offline" },
  });
  try {
    await reader.connect(local);
    const [tool] = (await reader.listTools()).tools;
    assert.match(tool.description, /Saved copy, expires/);
    const saved = await reader.callTool({ name: tool.name, arguments: second.query });
    assert.deepEqual(saved, observed, "Replay preserves the complete collected MCP result");
    checks[id](saved.structuredContent.findings.answer);
    assert.equal(saved.structuredContent.findings.answer.baselineAt, first.now);
  } finally { await reader.close(); }
  const refund = "stripe/ops_charge_refund_resolver";
  const { requests, ...fixed } = examples[refund].options;
  const raw = { version: 1, sources: [{ id: refund, options: fixed,
    evidence: { file: join(temp, "never-opened"), fields: ["requests"] } }] };
  await writeFile(file, JSON.stringify(raw));
  const templates = await launch(process.execPath, [program, "--evidence-templates", file], { cwd: temp, env: {} });
  assert.deepEqual(JSON.parse(templates.stdout), evidenceTemplates(raw));
  await assert.rejects(launch(process.execPath, [program, "--providers", file], { cwd: temp, env: {} }),
    e => e.code === 1 && !e.stdout && e.stderr.includes("invalid_evidence") && !e.stderr.includes(temp));
}

const temp = await mkdtemp(join(tmpdir(), "hugr-history-"));
try {
  for (const { id, evidenceFields } of commandOnly ? [] : schemas) {
    if (!evidenceFields.length) continue;
    const sample = splitExample(id);
    const fields = evidenceFields.filter(key => Object.hasOwn(sample.options, key));
    assert(fields.length, id);
    const result = await exercise(id, sample, temp, fields);
    assert(result, id);
    if (id === "stripe/cancellation_spike_analysis") {
      assert.equal(result.decision, "threshold_met");
      assert.deepEqual(result.migrations, { intoPlan: 0, outOfPlan: 0 });
      assert.equal(result.recent.cancellations, 1);
    }
    console.log(JSON.stringify({ imported: id, fields }));
  }
  for (const [id, { first, second, bootstrap }] of commandOnly ? [] : Object.entries(histories)) {
    const directory = join(temp, id.replace("/", "_"));
    const initial = await exercise(id, first, directory);
    assert.equal(initial === null, Boolean(bootstrap), id);
    const subsequent = await exercise(id, second, directory);
    assert(subsequent, id);
    checks[id](subsequent);
    console.log(JSON.stringify({ history: id, initial, subsequent }));
  }
  await verifyCommands(temp);
  console.log(JSON.stringify(commandOnly
    ? { commandHistory: 1, preflight: true, collectOnce: true, replay: true, evidenceTemplates: true, crossProcess: true }
    : { imports: 22, histories: 13, crossProcess: true }));
} finally {
  await rm(temp, { recursive: true, force: true });
}
