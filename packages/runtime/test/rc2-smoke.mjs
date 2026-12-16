// Exercise the installed launcher outside the checkout with the official SDK.
// The host supplies a fixed clock and synthetic HTTP responses, never a provider account.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import demo from "../examples/investigation.json" with { type: "json" };
import billing from "../examples/investigation-apis.json" with { type: "json" };
import { tasks } from "../providers/tasks/stripe.examples.mjs";

const launcher = process.argv[2];
assert(isAbsolute(launcher));
const directory = await mkdtemp(join(tmpdir(), "hugr rc2 "));
const options = { cwd: directory, env: { HOME: directory, PATH: "" } };
const preload = ["--import", new URL("rc2-preload.mjs", import.meta.url).href];
const { service, environment, start, end } = demo;
const source = id => structuredClone(demo.sources.find(s => s.id === id));

async function session(mode, path, env, check) {
  const client = new Client({ name: "rc2-smoke", version: "1" });
  try {
    await client.connect(new StdioClientTransport({
      ...options, env: { ...options.env, ...env }, command: process.execPath,
      args: [...preload, launcher, mode, path],
    }));
    const { tools } = await client.listTools();
    assert.equal(tools.length, 1);
    await check(tools[0].name, async args => {
      const reply = await client.callTool({ name: tools[0].name, arguments: args });
      assert(!reply.isError, reply.content[0].text);
      assert.deepEqual(JSON.parse(reply.content[0].text), reply.structuredContent);
      return reply;
    });
  } finally { await client.close(); }
}

async function investigate(name, sources, charges) {
  const config = charges ? { ...billing, billing: { vercel: billing.billing.vercel } }
    : { version: 1, service, environment, start, end, synthetic: true, sources, questions: [name] };
  const file = join(directory, "case.json");
  await writeFile(file, JSON.stringify(config), { mode: 0o600 });
  const env = charges ? { VERCEL_TOKEN: "synthetic", CHARGES: charges } : {};
  let result;
  await session("--investigate", file, env, async (tool, ask) => {
    assert.equal(tool, name);
    const summary = (await ask({})).structuredContent.findings;
    const full = await ask({ detail: "evidence" });
    const evidence = full.structuredContent.findings;
    assert.equal(summary.evidenceSha256, createHash("sha256").update(full.content[0].text).digest("hex"));
    for (const key of ["outcome", "coverage", "gaps"]) assert.deepEqual(summary[key], evidence[key]);
    result = { summary, evidence };
  });
  return result;
}

async function checkBills() {
  const one = await investigate("investigate_cost_anomaly", [], "single");
  assert.equal(one.evidence.evidence[0].metrics.deltaMinor, -400);
  assert.equal(one.summary.outcome, "not_observed");
  assert.match(one.summary.uncertainty, /Pacific/);
  const duplicate = await investigate("investigate_cost_anomaly", [], "reordered");
  assert.equal(duplicate.summary.outcome, "inconclusive");
  assert(duplicate.summary.gaps.some(gap => gap.reason === "duplicate_charge"));
}

async function checkLatency() {
  const mix = source("sentry/latency_spike_investigation");
  for (const h of mix.data.histograms) Object.assign(h, { counts: [1, 0], durationsMs: [55] });
  const connection = { accountId: "123456789012", region: "us-east-1" };
  const metric = { Namespace: "Demo/Checkout", MetricName: "Latency", Dimensions: [{ Name: "Stage", Value: "demo" }] };
  for (const recent of [0.1, 0.11]) {
    const rows = [1, 1, 3, 3].map((samples, i) => ({ ...connection, metric, period: 60,
      at: start + 60 * i, unit: "Milliseconds", average: i < 2 ? 0.1 : recent, samples }));
    const id = "aws-cloudwatch/get_metric_statistics";
    const { summary, evidence } = await investigate("investigate_latency_spike", [
      mix, { id, connection, options: { metric, start, period: 60, periods: 4, source: "export", rows } },
      source("supabase/connection_pool_diagnostics"), source("cloudflare/incident_triage"),
    ]);
    assert.equal(summary.outcome, recent === 0.1 ? "not_observed" : "observed");
    assert.equal(evidence.overlaps.length, recent === 0.1 ? 0 : 2);
    if (recent === 0.1) assert.equal(evidence.evidence.find(e => e.source === id).metrics.deltaMs, 0);
  }
}

async function checkCoverage() {
  const release = source("sentry/deploy_regression_report");
  const [current, previous] = release.data.traffic.counters;
  release.data.traffic.counters = [{ ...current, withError: 0 }, previous, { ...current, route: "new" }];
  const deploy = await investigate("investigate_deployment_regression", [
    release, source("vercel/deployment_failure_triage"),
  ]);
  assert.equal(deploy.summary.outcome, "inconclusive");
  assert.match(deploy.summary.explanation, /0 of 1 matched route window.*1 unmatched route window/);
  const impact = await investigate("investigate_incident_blast_radius", [
    { id: "pagerduty/incident_health_snapshot", query: { incidentId: "I", minimumStableMinutes: 1 },
      data: { incidentId: "I", openedAt: start, cutoff: start + 300, servicesComplete: true, historyComplete: true,
        services: [{ serviceId: "A" }],
        intervals: [{ serviceId: "A", start, end: start + 60, state: "impacted" },
          { serviceId: "A", start: start + 60, end: start + 300, state: "operational" }],
        current: { observedAt: start + 480, rows: [{ serviceId: "A", status: "impacted" }] } } },
    source("aws-cloudwatch/log_error_investigation"),
  ]);
  assert.match(impact.summary.explanation, /cutoff 1700000340/);
  assert.match(impact.summary.explanation, /at 1700000520.*A.*impacted/);
  assert.equal(impact.evidence.review.serviceSeconds, 60);
}

async function checkBulk() {
  const id = "stripe/webhook_delivery_lag_vs_edge", name = "stripe_destination_delivery_trend";
  const { attempts } = tasks[id].options;
  assert.equal(attempts.length, 200);
  const file = join(directory, "receiver log.json");
  const json = JSON.stringify(attempts);
  await writeFile(file, json, { mode: 0o600 });
  const config = join(directory, "selection.json");
  for (const answer of [json, "@" + file]) {
    const answers = ["1", "no", "checkout", "100", "100", "10", "1700000000", "yes", "1699999700", answer, "1", "yes"];
    const input = [name, ...answers, "", ""].join("\n");
    await rm(config, { force: true });
    execFileSync(process.execPath, [...preload, launcher, "--init", config],
      { ...options, input, stdio: ["pipe", "pipe", "pipe"] });
    const selection = JSON.parse(await readFile(config, "utf8"));
    assert.deepEqual(selection.sources, [{ id, options: tasks[id].options, connection: {} }]);
  }
  await rm(file);
  await session("--providers", config, {}, async (tool, ask) => {
    assert.equal(tool, name);
    const report = (await ask({})).structuredContent.findings.answer;
    assert.equal(report.baseline.delayedShare, 0.1);
    assert.equal(report.recent.delayedShare, 0.08);
    assert.equal(report.recent.pending, 50);
    assert.equal(report.deadlineTrend.result, "higher_miss_rate");
  });
}

try {
  await checkBills();
  await checkLatency();
  await checkCoverage();
  await checkBulk();
  console.log("PASS: RC2 packaged billing, latency, deploy, impact and two 200-attempt setup paths.");
} finally { await rm(directory, { recursive: true, force: true }); }
