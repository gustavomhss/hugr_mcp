import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createLocalServer } from "../src/server.ts";
import { analysisCatalog, analysisExample, analysisPlan, analysisReport, analysisSchema,
  analysisTool, readAnalysisFile } from "./composition/analysis.mjs";
import { collectRollout, rolloutPlan } from "./composition/analysis-collection.mjs";
import { canonical } from "./history.mjs";
import { tasks as awsExamples } from "./tasks/aws-metrics.examples.mjs";

const hash = obj => createHash("sha256").update(JSON.stringify(canonical(obj))).digest("hex");
const ids = ["delivery_recovery", "rollout_exposure", "settlement_reconciliation"];
test("the three approved analyses have portable role contracts and replayable evidence", async () => {
  assert.deepEqual(analysisCatalog().map(a => a.id), ids);
  for (const id of ids) {
    const raw = analysisExample(id);
    const { sources, ...plan } = raw;
    const host = { version: 1, sources };
    assert.deepEqual(analysisPlan(plan, host), analysisPlan(raw));
    const { snapshotSha256 } = analysisPlan(raw);
    const tool = await analysisTool(raw, { pin: snapshotSha256 });
    const report = await analysisReport(tool);
    assert.deepEqual(await analysisReport(await analysisTool(plan, { selection: host })), report);
    assert.equal(report.trace.planSha256, hash(plan));
    const { trace: { resultSha256, ...trace }, ...value } = report;
    assert.equal(resultSha256, hash({ ...value, trace }));
    assert.equal(trace.snapshotSha256, hash({ planSha256: hash(plan), evidence: trace.sources }));
    assert.equal(trace.sources.length, Object.keys(sources).length);
    for (const { role, sourceSha256 } of trace.sources) {
      assert.equal(sourceSha256, hash(sources[plan.bindings[role]]));
    }
    const schema = analysisSchema(id);
    const output = tool.descriptor.outputSchema;
    assert.deepEqual(schema.findings, { $schema: output.$schema, ...output.properties.findings });
    assert(schema.checkFields.length > 0);
    assert.equal(report.outcome, "observed");
    assert.equal(trace.providerReads, 0);
    assert.equal(trace.mode, "host");
    await assert.rejects(analysisTool(raw, { selection: host }));
    await assert.rejects(analysisTool(raw, { pin: "0".repeat(64) }), /profile_changed/);
    // Mutating the caller's data after preparing the tool cannot change a served snapshot.
    delete raw.sources[Object.keys(raw.sources)[0]];
    assert.deepEqual(await analysisReport(tool), report);
    assert.throws(() => analysisPlan(raw));
  }
});

test("one MCP tool per snapshot, no client controlled scope, exact fallback and output schema", async () => {
  for (const id of ids) {
    const tool = await analysisTool(analysisExample(id));
    const name = "sq_" + id;
    const server = createLocalServer(new Map([[name, tool]]));
    const client = new Client({ name: "analysis-consumer", version: "1" });
    const [left, right] = InMemoryTransport.createLinkedPair();
    try {
      await server.connect(right);
      await client.connect(left);
      const { tools } = await client.listTools();
      assert.deepEqual(tools.map(t => t.name), [name]);
      const reply = await client.callTool({ name, arguments: {} });
      assert.deepEqual(reply.structuredContent.findings, await analysisReport(tool));
      assert.deepEqual(JSON.parse(reply.content[0].text), reply.structuredContent);
      assert(!/123456789012|invoiceA|chargeA|us-east-1|postA/.test(reply.content[0].text));
      assert.equal((await client.callTool({ name, arguments: { sources: {} } })).isError, true);
    } finally {
      await client.close();
      await server.close();
    }
  }
});

test("a host can apply thresholds to computed facts without rewriting the underlying outcome", async () => {
  const raw = analysisExample("settlement_reconciliation");
  const original = analysisPlan(raw);
  raw.checks = [
    { field: "metrics.differences.capture.absoluteMinor", op: "gt", value: 20 },
    { field: "metrics.differences.capture.mismatches", op: "eq", value: 2 },
  ];
  const checked = await analysisReport(await analysisTool(raw));
  assert.notEqual(checked.trace.planSha256, original.planSha256);
  assert.equal(checked.result.outcome, "observed");
  assert.equal(checked.outcome, "not_observed");
  assert.deepEqual(checked.checks.map(c => c.actual), [20, 2]);
  raw.sources.balance.coverage = "partial";
  const unknown = await analysisReport(await analysisTool(raw));
  assert.equal(unknown.outcome, "inconclusive");
  assert(unknown.checks.every(c => c.outcome === "inconclusive" && c.actual === null));
  assert.equal(unknown.trace.planSha256, checked.trace.planSha256);
  assert.notEqual(unknown.trace.snapshotSha256, checked.trace.snapshotSha256);
  for (const field of ["currency", "metrics.unknown", "anomalies.0", "constructor"]) {
    raw.checks[0].field = field;
    assert.throws(() => analysisPlan(raw));
  }
});

test("reject duplicate keys, extra inputs, invalid aliases and ambiguous role bindings", async () => {
  const dir = await mkdtemp(join(tmpdir(), "analysis-"));
  try {
    const file = join(dir, "query.json");
    await writeFile(file, '{"analysis":"x","analysis":"y"}');
    await assert.rejects(readAnalysisFile(file));
    await writeFile(file, " ".repeat(32768) + "{}");
    await assert.rejects(readAnalysisFile(file, true));
    await writeFile(file, " ".repeat(1024*1024) + "{}");
    await assert.rejects(readAnalysisFile(file));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  for (const edit of [
    r => r.bindings.consumer = r.bindings.delivery,
    r => r.bindings.delivery = "constructor",
    r => r.sources.extra = {},
    r => r.bindings.extra = "worker",
    r => r.analysis = "other",
    r => r.version = 2,
  ]) {
    const raw = analysisExample("delivery_recovery");
    edit(raw);
    assert.throws(() => analysisPlan(raw));
  }
});

function cloudwatch() {
  const connection = { accountId: "123456789012", region: "us-east-1" };
  const sources = ["aws-cloudwatch/get_metric_data", "aws-cloudwatch/get_metric_statistics"]
    .map(id => ({ id, connection: { ...connection }, options: structuredClone(awsExamples[id].options) }));
  return { version: 1, population: "private-test", sources };
}

test("CloudWatch startup uses only host-scoped native diagnostics once, with actual request counts", async () => {
  const raw = cloudwatch();
  const calls = [];
  const deps = {
    clock: () => 1700000000000,
    env: { AWS_ACCESS_KEY_ID: "synthetic", AWS_SECRET_ACCESS_KEY: "synthetic" },
    async run(command, args) {
      const [service, operation] = args;
      calls.push(operation);
      const row = raw.sources.find(s => s.id.endsWith(operation.replaceAll("-","_")));
      const value = service === "sts" ? { Account: "123456789012" } : await awsExamples[row.id].mock();
      return { stdout: JSON.stringify(value) };
    },
  };
  assert.equal(rolloutPlan(raw).maxProviderReads, 11);
  const tool = await collectRollout(raw, deps);
  const report = await analysisReport(tool);
  assert.equal(report.trace.mode, "cloudwatch");
  assert.equal(report.trace.providerReads, 4);
  assert(report.trace.sources.every(row => row.startedAt === 1700000000 && row.diagnosticSha256.length === 64));
  assert.deepEqual(report.result.metrics.missingB, { lower: 0, upper: 0 });
  assert.equal(report.outcome, "not_observed");
  assert.deepEqual(await analysisReport(tool), report);
  assert.deepEqual(calls.sort(), ["get-caller-identity","get-caller-identity","get-metric-data","get-metric-statistics"]);
  assert(!JSON.stringify(report).includes(raw.population));
  for (const edit of [
    r => r.sources[1].connection.region = "us-west-2",
    r => r.sources[1].options.metric.Namespace = "Other",
    r => r.sources[0] = r.sources[1],
    r => r.sources[0].id = "aws-rds/db_event_log",
    r => r.sources[1].evidence = {},
    r => r.sources.push(r.sources[0]),
  ]) {
    const bad = structuredClone(raw);
    edit(bad);
    await assert.rejects(collectRollout(bad, deps));
    assert.equal(calls.length, 4);
  }
  await assert.rejects(collectRollout(raw, { ...deps, run: async () => ({ stdout: '{"Account":"000000000000"}' }) }),
    { code: "scope_mismatch" });
});

test("a confirmed HTTP regression cannot certify an unrelated consumer threshold with partial coverage", async () => {
  const data = analysisExample("delivery_recovery");
  data.sources.worker.complete = false;
  data.checks = [{ field: "metrics.recent.acknowledgedByDeadline", op: "eq", value: 1 }];
  const report = await analysisReport(await analysisTool(data));
  assert.equal(report.result.outcome, "observed");
  assert.equal(report.outcome, "inconclusive");
  assert.equal(report.checks[0].outcome, "inconclusive");
});
