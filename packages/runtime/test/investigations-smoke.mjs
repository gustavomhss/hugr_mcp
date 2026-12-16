// Verify discovery and calls through the extracted launcher, without provider credentials.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtemp, copyFile, readFile, rm, writeFile } from "node:fs/promises";
import { join, isAbsolute } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const launcher = process.argv[2] ?? fileURLToPath(new URL("../bin/local-decisions.mjs", import.meta.url));
assert(isAbsolute(launcher));
const directory = await mkdtemp(join(tmpdir(), "investigations "));
const env = { PATH: "", HOME: directory };
const input = join(directory, "case.json");
const names = ["cost_anomaly", "deployment_regression", "incident_blast_radius",
  "latency_spike", "payment_failure", "revenue_drop"].map(key => "investigate_" + key);

// Exercise the composed results through the packaged stdio boundary. A second
// capture intentionally disagrees with the happy path on coverage and timing.
async function checkPartialEvidence() {
  const scenario = JSON.parse(await readFile(input, "utf8"));
  const { start, end } = scenario;
  const source = id => scenario.sources.find(s => s.id === id);
  const counters = source("sentry/deploy_regression_report").data.traffic.counters;
  counters.push({ ...counters[0], route: "search" }); // only v2 has traffic on search
  // Two interruptions inside the latency window, neither touching the failed
  // attempt at start + 130. The first interruption is outside that window.
  source("cloudflare/incident_triage").options.observations.interruptions = [
    { start: start + 1, end: start + 11 },
    { start: start + 120, end: start + 125 },
    { start: start + 140, end: start + 230 },
  ];
  scenario.finance.statements = scenario.finance.statements.filter(s => s.provider !== "stripe");
  scenario.billing = { stripe: { live: true, currency: "usd", customer: "cus_fixture" } };
  const incident = source("pagerduty/incident_health_snapshot");
  incident.query.minimumStableMinutes = 1;
  incident.data = {
    incidentId: incident.query.incidentId, openedAt: start, cutoff: end,
    servicesComplete: true, historyComplete: true,
    services: [{ serviceId: "api" }, { serviceId: "cart" }],
    intervals: [
      { serviceId: "api", start, end: start + 180, state: "impacted" },
      { serviceId: "api", start: start + 180, end, state: "operational" },
      { serviceId: "cart", start, end, state: "impacted" },
    ],
  };
  const path = join(directory, "partial.json");
  await writeFile(path, JSON.stringify(scenario), { flag: "wx", mode: 0o600 });
  const client = new Client({ name: "investigation-boundaries", version: "1" });
  const transport = new StdioClientTransport({
    command: process.execPath, cwd: directory, stderr: "pipe",
    args: ["--import", new URL("./investigations-preload.mjs", import.meta.url).href, launcher, "--investigate", path],
    env: { ...env, STRIPE_SECRET_KEY: "synthetic" },
  });
  let logs = "";
  transport.stderr.on("data", chunk => { logs += chunk; });
  async function ask(question) {
    const result = await client.callTool({ name: "investigate_" + question, arguments: { detail: "evidence" } });
    assert(!result.isError, question);
    assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
    assert.equal(result.structuredContent.findings.causality, "not_established");
    return result.structuredContent.findings;
  }
  try {
    await client.connect(transport);
    const deploy = await ask("deployment_regression");
    const release = deploy.evidence.find(r => r.source === "sentry/deploy_regression_report");
    assert.equal(deploy.coverage, "partial");
    assert.deepEqual(release.labels, ["checkout"]);
    assert.equal(release.metrics.compared, 1);
    assert.equal(release.metrics.unmatched, 1);
    assert.equal(release.metrics.maxDeltaPoints, 1);
    assert.equal(deploy.sensitivity.direction, "always_positive");
    assert.equal(deploy.sensitivity.unassignedRequests, 100);
    const failure = await ask("payment_failure");
    assert.equal(failure.outcome, "observed");
    assert.deepEqual(failure.overlaps, []);
    assert.deepEqual(failure.hypotheses, []);
    assert.equal(failure.sensitivity.maximumPossibleHits, 0);
    const impact = await ask("incident_blast_radius");
    const reported = impact.evidence.find(r => r.source === incident.id);
    assert.equal(reported.metrics.impactedInWindow, 2);
    assert.equal(reported.metrics.impactedAtCutoff, 1);
    assert.deepEqual(reported.cutoffLabels, ["cart"]);
    assert.deepEqual(impact.sensitivity.services, ["api","cart"]);
    assert.equal(impact.sensitivity.totalPeakSeconds, 180);
    const latency = await ask("latency_spike");
    const pair = latency.overlaps.find(r => r.related === "cloudflare/incident_triage");
    assert.equal(pair.count, 2);
    assert.equal(pair.totalSeconds, 95);
    assert.equal(latency.sensitivity.windows[0].bothSeconds, 95);
    assert.equal(latency.sensitivity.windows[0].queueAloneSeconds, 25);
    assert.deepEqual(pair.longest, { start: start + 140, end: start + 230, seconds: 90 });
    const revenue = await ask("revenue_drop");
    const captures = revenue.evidence.find(r => r.source === "stripe/charges");
    assert.equal(captures.mode, "direct");
    assert.equal(captures.metrics.deltaMinor, -500);
    assert.equal(captures.metrics.beforeCaptures, 10);
    assert.equal(captures.metrics.afterCaptures, 5);
    assert.equal(captures.metrics.beforeAverageMinor, 100);
    assert.equal(captures.metrics.afterAverageMinor, 100);
    assert.equal(captures.metrics.afterPending, 1);
    assert.equal(revenue.sensitivity.minimumEntriesToEraseDrop, 5);
    const cost = await ask("cost_anomaly");
    assert.deepEqual(cost.sensitivity.minimumFlatSets, [
      {providers:["aws","supabase"],remainingDeltaMinor:0},
    ]);
    assert.equal(logs, "");
  } finally { await client.close(); }
}

try {
  const apiCase = join(directory, "billing.json");
  await copyFile(new URL("../examples/investigation-apis.json", import.meta.url), apiCase);
  const preview = JSON.parse(execFileSync(process.execPath, [launcher, "--investigation-plan", apiCase], { cwd: directory, env }));
  assert.equal(preview.providerAccess, "not_checked");
  assert.deepEqual(preview.collection, ["stripe/charges", "aws-ce/get_cost_and_usage",
    "vercel/billing_charges", "supabase/project_addons"]);
  assert.deepEqual(preview.questions.map(q => q.name), ["investigate_revenue_drop", "investigate_cost_anomaly"]);
  await copyFile(new URL("../examples/investigation.json", import.meta.url), input);
  const plan = JSON.parse(execFileSync(process.execPath, [launcher, "--investigation-plan", input], { cwd: directory, env }));
  assert.deepEqual(plan.questions.map(q => q.name).sort(), names);
  assert.equal(plan.providerAccess, "not_checked");
  // Each process creates an independent snapshot. The fixed-task collector
  // fingerprints its collection time, so its digest may legitimately differ.
  // Compare all other fields across captures and all fields on the wire.
  const comparable = value => {
    const copy = structuredClone(value);
    if (copy.findings.detail === "summary") {
      assert.match(copy.findings.evidenceSha256, /^[a-f0-9]{64}$/);
      // Checked byte-for-byte against the full reply in this same capture below.
      if (copy.findings.sources.includes("cloudflare/incident_triage")) copy.findings.evidenceSha256 = "independent_capture";
      return copy;
    }
    for (const row of copy.findings.evidence) {
      assert.match(row.sourceSha256, /^[a-f0-9]{64}$/);
      if (row.source === "cloudflare/incident_triage") row.sourceSha256 = "independent_capture";
    }
    return copy;
  };
  const jsonReplies = new Map();
  for (const mode of ["json", "summary"]) {
    const client = new Client({ name: "investigation-smoke", version: "1" });
    const transport = new StdioClientTransport({
      command: process.execPath, args: [launcher, "--investigate", input], cwd: directory,
      env: { ...env, HUGR_MCP_TEXT_MODE: mode }, stderr: "pipe",
    });
    const captureHashes = new Map();
    let logs = "";
    transport.stderr.on("data", chunk => { logs += chunk; });
    try {
      await client.connect(transport);
      const { tools } = await client.listTools();
      assert.match(client.getInstructions(), /^Synthetic demo/);
      assert.deepEqual(tools.map(t => t.name).sort(), names);
      const routes = {
        investigate_revenue_drop: /gross captures.*statement/i,
        investigate_payment_failure: /unrecovered.*retries/i,
        investigate_latency_spike: /route mix.*sample counts/i,
        investigate_deployment_regression: /error rates.*version tags/i,
        investigate_incident_blast_radius: /observed impact.*dependencies/i,
        investigate_cost_anomaly: /provider bills.*currency/i,
      };
      for (const name of names) {
        const tool = tools.find(t => t.name === name);
        assert(tool.annotations.readOnlyHint);
        assert.match(tool.description, /^Synthetic demo/);
        assert.match(tool.description, routes[name]);
        assert.match(tool.description, /Read-only startup snapshot/);
        assert.match(tool.description, /detail=evidence/);
        const detail = tool.inputSchema.properties.detail;
        assert.deepEqual(detail.enum, ["summary", "evidence"]);
        assert.equal(detail.default, "summary");
        assert.match(detail.description, /summary.*evidence.*same session/);
        assert.deepEqual(Object.keys(tool.inputSchema.properties), ["detail"]);
        let summary;
        for (const args of [{}, { detail: "evidence" }]) {
          const reply = await client.callTool({ name, arguments: args });
          assert(!reply.isError);
          assert(Buffer.byteLength(JSON.stringify(reply.structuredContent)) <= 20000);
          assert.equal(reply.structuredContent.findings.synthetic, true);
          assert.match(reply.structuredContent.findings.explanation, /^Synthetic demo/);
          const key = name + ":" + (args.detail ?? "summary");
          assert.equal(reply.content.length, 1);
          assert.equal(reply.content[0].type, "text");
          assert.deepEqual(JSON.parse(reply.content[0].text), reply.structuredContent);
          if (mode === "json") jsonReplies.set(key, comparable(reply.structuredContent));
          else assert.deepEqual(comparable(reply.structuredContent), jsonReplies.get(key));
          const f = reply.structuredContent.findings;
          assert.equal(f.outcome, "observed");
          assert.equal(f.causality, "not_established");
          if (!args.detail) {
            assert.equal(f.detail, "summary");
            assert(f.uncertainty.length && f.nextCheck.length && f.sources.length);
            for (const field of ["evidence", "hypotheses", "timeline", "overlaps", "sensitivity", "review"])
              assert(!Object.hasOwn(f, field));
            summary = reply;
            continue;
          }
          const brief = summary.structuredContent.findings;
          assert.equal(brief.evidenceSha256, createHash("sha256").update(reply.content[0].text).digest("hex"));
          assert(Buffer.byteLength(summary.content[0].text) < Buffer.byteLength(reply.content[0].text));
          for (const field of ["coverage", "outcome", "gaps", "question", "start", "end", "service", "environment", "target"])
            assert.deepEqual(brief[field], f[field]);
          assert.deepEqual(new Set(brief.sources), new Set(f.evidence.map(row => row.source)));
          for (const row of f.evidence) {
            if (captureHashes.has(row.source)) assert.equal(row.sourceSha256, captureHashes.get(row.source));
            else captureHashes.set(row.source, row.sourceSha256);
          }
          assert(f.evidence.every(e => Boolean(e.query)));
          assert(f.hypotheses.length && f.overlaps.length);
          assert(f.timeline.every((e, i) => e.start < e.end && (!i || f.timeline[i-1].start <= e.start)));
          assert(f.hypotheses.every(h => h.basis.every(b => f.evidence.some(e => e.source === b))));
        }
        assert((await client.callTool({ name, arguments: { account: "other" } })).isError);
      }
      assert((await client.callTool({ name: "stripe_order_recovery", arguments: {} })).isError);
      assert.equal(logs, "");
    } finally { await client.close(); }
  }
  await checkPartialEvidence();
  console.log("PASS: 6 investigations, 2 output modes, 24 parity calls and 5 boundary cases, scoped rejection checks.");
} finally {
  await rm(directory, { recursive: true, force: true });
}
