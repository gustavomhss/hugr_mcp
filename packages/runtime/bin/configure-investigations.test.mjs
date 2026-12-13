import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { configure } from "./configure.mjs";
import example from "../examples/investigation.json" with { type: "json" };
import { identifiers as id } from "../providers/investigation-signals.mjs";
import { investigate, investigationPlan } from "../providers/investigations.mjs";
import { createLocalServer } from "../src/server.ts";

const { start } = example, end = start + 240, now = end + 60;
const sentry = ["global", "acme", "123"];
const account = "123456789012";
const latency = [start, end, ...sentry, account, "us-east-1", "Shop", "Latency", ""];

async function setup(t, topic, ...answers) {
  const dir = await mkdtemp(join(tmpdir(), "wizard-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, "case.json");
  let stdout = "", stderr = "";
  const ok = await configure(path, {
    input: Readable.from([["investigate", "api", topic, "shop", "test", ...answers].join("\n") + "\n"]),
    output: { write: s => { stdout += s; } }, diagnostics: { write: s => { stderr += s; } },
  });
  if (!ok) {
    assert.equal(stdout, "");
    await assert.rejects(readFile(path), { code: "ENOENT" });
    return { ok, stderr };
  }
  assert.deepEqual(JSON.parse(stdout).mcpServers.hugr.args.slice(-2), ["--investigate", path]);
  const contents = await readFile(path, "utf8");
  assert.doesNotMatch(contents + stderr + stdout, /private-input|configuration-only/);
  const selection = JSON.parse(contents);
  return { ok, stderr, selection, plan: await investigationPlan(selection) };
}

async function launch(selection, dependencies) {
  const registry = await investigate(selection, dependencies);
  const server = createLocalServer(registry);
  const client = new Client({ name: "wizard-test", version: "1" });
  const [left, right] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(right);
    await client.connect(left);
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map(t => t.name), selection.questions);
    const result = await client.callTool({ name: tools[0].name, arguments: { detail: "evidence" } });
    assert.ok(!result.isError, JSON.stringify(result.content));
    return result.structuredContent.findings;
  } finally {
    await client.close();
    await server.close();
  }
}

const page = rows => Response.json(rows, { headers: { link: '<https://sentry.io/>; rel="next"; results="false"' } });
const iso = at => new Date(at * 1000).toISOString();

test("guided incident uses the PagerDuty launch observation and a separate closed Sentry window", async t => {
  t.mock.method(Date, "now", () => now * 1000);
  const { ok, selection, plan, stderr } = await setup(t, "incident", start, now + 60, ...sentry, "77", "eu", "PINC1", "yes");
  assert.ok(ok, stderr);
  assert.equal(selection.end, now + 60);
  assert.equal(selection.sources[1].options.end, now);
  assert.deepEqual(plan.collection, [id.impacts, id.event]);
  assert.match(stderr, new RegExp("must precede " + selection.end + ".*Sentry issue window ends at " + now));
  for (const [at, impacted, expected] of [
    [now, true, "observed"], [now + 59, false, "not_observed"], [now + 60, true, "inconclusive"],
  ]) {
    const calls = [];
    const findings = await launch(selection, {
      env: { PAGERDUTY_API_TOKEN: "mock", SENTRY_AUTH_TOKEN: "mock" }, clock: () => at * 1000, run: assert.fail,
      async fetchImpl(url, opts) {
        assert.equal(opts.method, "GET");
        calls.push(url.hostname + url.pathname);
        switch (url.pathname) {
          case "/incidents/PINC1":
            return Response.json({ incident: { id: "PINC1", service: { id: "SVC" }, created_at: iso(start) } });
          case "/incidents/PINC1/business_services/impacts":
            return Response.json({ limit: 100, next_cursor: null, more: false,
              services: impacted ? [{ id: "B1", type: "business_service", status: "impacted" }] : [] });
          case "/api/0/organizations/acme/issues/77/":
            return Response.json({ id: "77", project: { id: "123" } });
          case "/api/0/organizations/acme/issues/77/events/":
            assert.equal(url.searchParams.get("end"), iso(now));
            return page([]);
          default: assert.fail();
        }
      },
    });
    assert.deepEqual(calls.sort(), ["api.eu.pagerduty.com/incidents/PINC1", "api.eu.pagerduty.com/incidents/PINC1/business_services/impacts",
      "sentry.io/api/0/organizations/acme/issues/77/", "sentry.io/api/0/organizations/acme/issues/77/events/"]);
    assert.equal(findings.outcome, expected);
    assert.equal(findings.coverage, "partial");
    assert.equal(findings.causality, "not_established");
    const outside = findings.gaps.some(g => g.source === id.impacts && g.reason === "outside_window");
    assert.equal(outside, at === selection.end);
    if (!outside) {
      const reading = findings.evidence.find(r => r.source === id.impacts);
      assert.equal(reading.reason, "current_impacts_only");
      assert.equal(reading.metrics.impacted, Number(impacted));
      assert.deepEqual(findings.timeline.filter(r => r.source === id.impacts),
        [{ source: id.impacts, reason: "current_impacts_only", start: at, end: at + 1 }]);
    }
  }
});

test("guided incident rejects closed windows before scope and accepts an explicit next second", async t => {
  t.mock.method(Date, "now", () => now * 1000);
  for (const cutoff of [now - 1, now]) {
    const result = await setup(t, "incident", start, cutoff, ...sentry, "77", "eu", "PINC1", "yes");
    assert.equal(result.ok, false);
    assert.match(result.stderr, /exclusive end after launch.*local historical records/);
    assert.doesNotMatch(result.stderr, /Sentry region|Authorize these reads/);
  }
  const corrected = await setup(t, "incident", start, now + 1, ...sentry, "private-input", "77",
    "private-input", "eu", "private-input!", "PINC1", "yes");
  assert.ok(corrected.ok, corrected.stderr);
  assert.equal(corrected.selection.end, now + 1);
  assert.match(corrected.stderr, /Invalid Sentry issue ID.*\n.*Invalid PagerDuty region.*\n.*Invalid Incident ID/);
});

test("latency discloses missing sources before scope and retries individual fields without losing prior answers", async t => {
  t.mock.method(Date, "now", () => now * 1000);
  const { ok, selection, plan, stderr } = await setup(t, "latency", start, end, "private-input", "de", "private-input!",
    "acme", "private-input", "0123", "123", "", account, "private-input", "us-east-1", "Shop", "Latency",
    "Stage", "test", "Stage", "", "yes");
  assert.ok(ok, stderr);
  assert.match(stderr, /omits.*Supabase queue.*Cloudflare monitor[\s\S]*latency\+context[\s\S]*Service alias/);
  assert.match(stderr, /Invalid Sentry region[\s\S]*Invalid Sentry organization[\s\S]*Invalid Sentry project ID[\s\S]*Invalid AWS account ID[\s\S]*Invalid AWS region[\s\S]*Invalid Dimension name/);
  assert.equal(stderr.match(/Service alias>/g).length, 1);
  const [spans, metric] = selection.sources;
  assert.equal(spans.connection.region, "de");
  assert.equal(spans.options.projectId, "123");
  assert.deepEqual(metric.connection, { accountId: account, region: "us-east-1" });
  assert.deepEqual(metric.options.metric, { Namespace: "Shop", MetricName: "Latency", Dimensions: [{ Name: "Stage", Value: "test" }] });
  assert.deepEqual(plan.collection, [id.latency, id.metric]);
  assert.deepEqual(plan.questions[0].missing, [id.pool, id.interruptions]);
});

const pool = example.sources.find(s => s.id === id.pool);
const monitor = structuredClone(example.sources.find(s => s.id === id.interruptions));
monitor.options.window.end = end;
monitor.options.observations.coverage[0].end = end;

test("optional latency context produces the two demo overlaps from local observations with no extra provider access", async t => {
  t.mock.method(Date, "now", () => now * 1000);
  const { ok, selection, plan, stderr } = await setup(t, "latency+context", ...latency,
    JSON.stringify(pool), JSON.stringify(monitor), "yes");
  assert.ok(ok, stderr);
  assert.deepEqual(plan.questions[0].missing, []);
  assert.deepEqual(plan.collection, [id.latency, id.metric, id.interruptions]);
  assert.match(stderr, /Inline local observations: .*cloudflare.*supabase/);
  assert.doesNotMatch(stderr, /SUPABASE_ACCESS_TOKEN|CLOUDFLARE_API_TOKEN|Startup reads: .*cloudflare/);
  const calls = [];
  const findings = await launch(selection, {
    env: { AWS_ACCESS_KEY_ID: "mock", AWS_SECRET_ACCESS_KEY: "mock", SENTRY_AUTH_TOKEN: "mock" },
    async fetchImpl(url, opts) {
      assert.equal(opts.method, "GET");
      assert.equal(url.hostname + url.pathname, "sentry.io/api/0/organizations/acme/events/");
      calls.push("sentry");
      const recent = url.searchParams.get("start") === iso(start + 120);
      return page({ meta: {}, data: [{ transaction: "/cart", environment: "test", "span.op": "http.server",
        "transaction.span_id": recent ? "a".repeat(16) : "b".repeat(16), "span.duration": recent ? 900 : 100 }] });
    },
    async run(cmd, [service, operation]) {
      assert.equal(cmd, "aws");
      calls.push(service + "/" + operation);
      if (service === "sts") return { stdout: JSON.stringify({ Account: account }) };
      return { stdout: JSON.stringify({ Label: "Latency", Datapoints: [0, 60, 120, 180].map(offset =>
        ({ Timestamp: iso(start + offset), Unit: "Milliseconds", Average: 100, SampleCount: 1 })) }) };
    },
  });
  assert.deepEqual(calls.sort(), ["cloudwatch/get-metric-statistics", "sentry", "sentry", "sts/get-caller-identity"]);
  assert.equal(findings.outcome, "observed");
  assert.equal(findings.causality, "not_established");
  assert.equal(findings.overlaps.find(r => r.primary === id.latency && r.related === id.pool).totalSeconds, 120);
  assert.equal(findings.overlaps.find(r => r.primary === id.latency && r.related === id.interruptions).totalSeconds, 35);
});

test("local context rejects extra selectors and misaligned observations, allows either source to be skipped and requires approval", async t => {
  t.mock.method(Date, "now", () => now * 1000);
  const { options } = monitor;
  const badPool = [{ ...pool, connection: {} }, { ...pool, data: { ...pool.data, file: "/private-input" } },
    { ...pool, query: { ...pool.query, start: start - 60 } }, { ...pool, query: { ...pool.query, project: "wrong" } }];
  const badMonitor = [{ ...monitor, evidence: { file: "/private-input" } }, { id: id.interruptions, options: {
    ...options, observations: { file: "/private-input" } } }, { ...monitor, options: { ...options, window: { lastSeconds: 60 } } },
    { ...monitor, options: { ...options, observations: { ...options.observations, interruptions: [{ start, end: end + 1 }] } } }];
  const retry = await setup(t, "latency+context", ...latency, ...badPool.map(s => JSON.stringify(s)), "",
    ...badMonitor.map(s => JSON.stringify(s)), JSON.stringify(monitor), "yes");
  assert.ok(retry.ok, retry.stderr);
  assert.equal(retry.stderr.match(/Invalid inline source/g).length, badPool.length + badMonitor.length);
  assert.deepEqual(retry.plan.questions[0].missing, [id.pool]);
  const skipped = await setup(t, "latency+context", ...latency, JSON.stringify(pool), "", "yes");
  assert.ok(skipped.ok, skipped.stderr);
  assert.deepEqual(skipped.plan.questions[0].missing, [id.interruptions]);
  const denied = await setup(t, "latency+context", ...latency, JSON.stringify(pool), JSON.stringify(monitor), "no");
  assert.equal(denied.ok, false);
  assert.match(denied.stderr, /not authorized/);
});
