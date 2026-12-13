import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { z } from "zod";
import { bindTask } from "./tasks/bind.mjs";
import { tasks } from "./tasks/supabase.examples.mjs";
import { tasks as metrics } from "./tasks/aws-metrics.examples.mjs";
import { collectDecisions, preflight, providerSchemas } from "./session.mjs";
import { examples } from "./supabase.examples.mjs";

const id = "supabase/edge_deploy_readiness";
const { options, now } = tasks[id];
const selection = { version: 1, sources: [{ id, options }] };
const signal = new AbortController().signal;

test("a fixed answer must fit the protocol and preserve all supplied fields", () => {
  const definition = { name: "example", kind: "local", answer: z.object({ result: z.string() }) };
  const bind = answer => bindTask(id, definition, {
    query: {}, kind: "local", answer, sourceSha256: "a".repeat(64),
  });
  for (const value of [{}, { result: 3 }, { result: "value", secret: "stripped" }, { result: "x".repeat(20000) }]) {
    assert.throws(() => bind(value), e => e.code === "invalid_observation");
  }
});

test("local evidence uses no provider credential, cannot select a connection or override the scope", async () => {
  let reads = 0;
  function deny() { reads++; throw Error("unexpected provider read"); }
  const deps = { env: {}, fetchImpl: deny, run: deny, clock: () => now * 1000 };
  await assert.rejects(preflight({ version: 1, sources: [{ id, options, connection: { region: "us" } }] }, deps),
    e => e.code === "invalid_config");
  const [tool] = (await collectDecisions(selection, deps)).values();
  const result = await tool.invoke({}, signal);
  assert.equal(result.structuredContent.findings.answer.repeatability, "different");
  assert.equal(result.structuredContent.findings.kind, "local");
  assert.equal((await tool.invoke({ options }, signal)).isError, true);
  assert.equal(reads, 0);
});

test("a single selection can combine a fixed question and an existing parameterized decision", async () => {
  const other = "supabase/pitr_restore_readiness";
  const sample = examples[other];
  const registry = await collectDecisions({
    ...selection, bindScope: true, sources: [...selection.sources, { id: other, options: sample.options }],
  }, {
    env: { SUPABASE_ACCESS_TOKEN: "synthetic" }, clock: () => sample.now * 1000,
    async fetchImpl(url) {
      const reply = await sample.mock({ path: url.pathname, query: Object.fromEntries(url.searchParams) });
      return Response.json(reply.body, { headers: reply.headers });
    },
  });
  assert.equal(registry.size, 2);
  const { incidentAt, toleranceSeconds } = sample.query;
  const reply = await registry.get("supabase_recovery_point").invoke({ incidentAt, toleranceSeconds }, signal);
  assert.equal(reply.structuredContent.findings.answer.distanceSeconds, 20);
  assert.equal((await registry.get("supabase_compare_edge_builds").invoke({}, signal))
    .structuredContent.findings.answer.repeatability, "different");
});

test("the original 38-source batch limit still applies to the expanded inventory", async () => {
  const sources = providerSchemas().slice(0, 39).map(s => ({ id: s.id, options: {} }));
  assert.equal(sources.length, 39);
  await assert.rejects(preflight({ version: 1, sources }), e => e.code === "invalid_config" && !e.id);
});

test("the real stdio launcher answers an independent build comparison without credentials", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "fixed-task-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const file = join(cwd, "selection.json");
  await writeFile(file, JSON.stringify(selection), { mode: 0o600 });
  const client = new Client({ name: "fixed-question", version: "1" });
  const launcher = fileURLToPath(new URL("../bin/local-decisions.mjs", import.meta.url));
  try {
    await client.connect(new StdioClientTransport({ command: process.execPath, cwd,
      args: [launcher, "--providers", file], env: {} }));
    const name = "supabase_compare_edge_builds";
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map(t => t.name), [name]);
    const reply = await client.callTool({ name, arguments: {} });
    assert.equal(reply.structuredContent.findings.answer.files[0].result, "changed");
    assert.equal(reply.structuredContent.findings.answer.repeatability, "different");
    assert(!JSON.stringify(reply).includes(options.first.artifactSha256));
    assert.equal((await client.callTool({ name, arguments: { file } })).isError, true);
  } finally {
    await client.close();
  }
});

test("a CloudWatch export keeps account identity checks without opening AWS credentials", async () => {
  const id = "aws-cloudwatch/get_metric_statistics";
  const { options, now } = metrics[id];
  const connection = { accountId: "123456789012", region: "us-east-1" };
  const { metric, period, start } = options;
  const row = { ...connection, metric, period, at: start, unit: "Milliseconds", average: 90, samples: 2 };
  const source = { id, connection, options: { ...options, source: "export", rows: [
    row, { ...row, accountId: "111111111111", at: start + period, average: 1 },
  ] } };
  let reads = 0;
  const deps = { env: {}, clock: () => now * 1000, run() { reads++; throw Error(); } };
  const [tool] = (await collectDecisions({ version: 1, sources: [source] }, deps)).values();
  const { findings } = (await tool.invoke({}, signal)).structuredContent;
  assert.match(tool.descriptor.description, /^Local snapshot/);
  assert.equal(findings.kind, "local");
  assert.equal(findings.answer.weightedMs, 90);
  assert.equal(findings.answer.rejected[0].reason, "scope");
  await assert.rejects(preflight({ version: 1, sources: [{ id, connection, options }] }, deps),
    e => e.code === "not_configured");
  assert.equal(reads, 0);
});
