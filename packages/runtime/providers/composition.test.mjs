import assert from "node:assert/strict";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createLocalServer } from "../src/server.ts";
import { collectDecisions } from "./session.mjs";
import { tasks } from "./tasks/index.mjs";
import { examples } from "./supabase.examples.mjs";
import { bindTask, collectTask } from "./tasks/bind.mjs";
import { compositionCatalog, compositionRegistry, fixedCompositionRegistry } from "./composition/index.mjs";

const fixtures = {};
for (const group of ["vercel", "supabase", "stripe", "pagerduty", "sentry", "cloudflare", "aws-metrics", "aws-records"])
  Object.assign(fixtures, (await import("./tasks/" + group + ".examples.mjs")).tasks);

const catalog = compositionCatalog();
const signal = new AbortController().signal;
const build = catalog.find((item) => item.id === "build_growth");
const planFor = (id) => structuredClone(catalog.find((item) => item.id === id).plan);
async function sampleRegistry(item, change = () => {}) {
  const registry = new Map();
  for (const { id } of item.plan.steps) {
    const entry = tasks.get(id);
    const { now, options, mock } = fixtures[id];
    const io = {
      now, region: "us-east-1", accountId: "123456789012",
      aws: (service, operation, input) => mock({ service, operation, input }),
      get: (path, query = {}) => mock({ path, query }),
    };
    const data = await collectTask({ id, entry, kind: entry.kind, options: entry.config.parse(structuredClone(options)), connection: {} }, io);
    change(data.answer, id);
    const tool = bindTask(id, entry, data);
    registry.set(entry.name, { ...tool, snapshot: { startedAt: now, validUntil: Infinity } });
  }
  return registry;
}
async function call(registry, name, args) {
  const result = await registry.get("smart_query_" + name).invoke(args, signal);
  assert.equal(result.isError, undefined, JSON.stringify(result.content));
  assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
  return result.structuredContent.findings;
}

test("24 distinct, executable agent plans", () => {
  assert.equal(catalog.length, 24);
  assert.equal(new Set(catalog.map((item) => item.id)).size, 24);
  assert.equal(new Set(catalog.map((item) => item.plan.steps.map((s) => s.id).sort().join(","))).size, 24);
});

for (const item of catalog) test("compose " + item.id + " over typed provider fixtures", async () => {
  const selection = await sampleRegistry(item);
  const registry = compositionRegistry(selection);
  const request = { template: item.id };
  const { available, example } = await call(registry, "catalog", request);
  assert.deepEqual(available.map((e) => e.template), [item.id]);
  assert.deepEqual(example, item.plan);
  const report = await call(registry, "validate", request);
  assert.deepEqual(report.sources, item.plan.steps.map((s) => s.id), JSON.stringify(report));
  const result = await call(registry, "run", request);
  assert.equal(result.planSha256, report.planSha256);
  assert.equal(result.question, item.question);
  assert.equal(result.evidence.length, 2);
  assert.deepEqual(await call(registry, "run", { plan: example }), result);
  assert.deepEqual(await call(fixedCompositionRegistry(selection, request), "saved", {}), result);
  assert.equal(result.outcome, ["queue_delivery", "seasonal_errors"].includes(item.id) ? "not_observed" : "observed");
});

test("the official MCP client can edit a discovered plan or use the fixed one-tool form", async () => {
  const selection = await collectDecisions({ version: 1, sources: build.plan.steps.map(({ id }) => ({ id, options: fixtures[id].options })) });
  const registry = compositionRegistry(selection);
  const client = new Client({ name: "agent", version: "1" });
  const server = createLocalServer(registry);
  const [left, right] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(right);
    await client.connect(left);
    const { tools } = await client.listTools();
    assert.equal(tools.length, 5);
    const invoke = async (name, args) => (await client.callTool({ name: "smart_query_" + name, arguments: args })).structuredContent.findings;
    const { example } = await invoke("catalog", {});
    const result = await invoke("run", { template: build.id });
    assert.equal(result.outcome, "observed");
    assert.equal(result.evidence[0].checks[2].actual, 30);
    assert.equal(result.evidence[1].checks[0].matches, 1);
    assert.equal(result.evidence[1].checks[0].actual, 50);
    example.steps[1].checks[0].value = 50;
    const report = await invoke("validate", { plan: example });
    assert.equal(report.valid, true);
    const run = await invoke("run", { plan: example });
    assert.equal(run.outcome, "not_observed");
    assert.equal(run.planSha256, report.planSha256);
    assert.notEqual(run.planSha256, result.planSha256);
    const saved = fixedCompositionRegistry(selection, { plan: example });
    assert.deepEqual([...saved.keys()], ["smart_query_saved"]);
    example.steps[1].checks[0].value = 0;
    assert.deepEqual(await call(saved, "saved", {}), run);
    assert.equal((await saved.get("smart_query_saved").invoke({ plan: example }, signal)).isError, true);
  } finally {
    await client.close();
    await server.close();
  }
});

test("guards, missing rows, partial evidence and mismatched identity prevent definitive answers", async () => {
  for (const edit of [
    (a) => { if ("complete" in a) a.complete = false; },
    (a) => { if ("cache" in a) a.project = "other"; },
    (a) => { if ("cache" in a) a.rows[0].deltaSeconds = null; },
    (a) => { if ("cache" in a) a.rows = []; },
  ]) {
    const registry = compositionRegistry(await sampleRegistry(build, edit));
    const result = await call(registry, "run", { template: "build_growth" });
    assert.equal(result.outcome, "inconclusive");
  }
});

test("reject out-of-scope sources, arguments, invalid fields, operators, units and duplicate steps before invocation", async () => {
  const selection = await sampleRegistry(build);
  let calls = 0;
  for (const tool of selection.values()) tool.invoke = async () => { calls++; throw Error("no read"); };
  const registry = compositionRegistry(selection);
  for (const [edit, reason] of [
    [(p) => { p.steps[0].id = "stripe/payment_failure_triage"; }, "source_not_selected"],
    [(p) => { p.steps[0].args = { connection: "PRIVATE" }; }, "invalid_arguments"],
    [(p) => { p.steps[0].checks[0].field = "constructor.name"; }, "invalid_field"],
    [(p) => { p.steps[0].checks[0].value = "true"; }, "invalid_check"],
    [(p) => { p.steps[0].checks[2] = { field: "knownGrowth", op: "gt", than: "netBytes" }; }, "invalid_check"],
    [(p) => { p.steps[0].checks = [p.steps[0].checks[0]]; }, "missing_predicate"],
    [(p) => { p.steps[1] = p.steps[0]; }, "duplicate_source"],
    [(p) => { p.align = ["rows"]; }, "invalid_alignment"],
  ]) {
    const plan = planFor(build.id);
    edit(plan);
    assert.equal((await call(registry, "validate", { plan })).reason, reason);
    const failed = await registry.get("smart_query_run").invoke({ plan }, signal);
    assert.equal(failed.isError, true);
    assert.doesNotMatch(JSON.stringify(failed), /PRIVATE/);
    assert.throws(() => fixedCompositionRegistry(selection, { plan }), /invalid_config/);
  }
  for (const args of [{}, { template: build.id, plan: build.plan }, { template: "missing" },
    { plan: { ...build.plan, script: "PRIVATE" } }, { plan: { ...build.plan, steps: Array(5).fill(build.plan.steps[0]) } }]) {
    const failed = await registry.get("smart_query_run").invoke(args, signal);
    assert.equal(failed.isError, true);
    assert.doesNotMatch(JSON.stringify(failed), /PRIVATE/);
  }
  assert.equal(calls, 0);
});

test("source failures and expired snapshots do not publish partial findings", async () => {
  for (const change of [
    (t) => { t.snapshot.validUntil = 1; },
    (t) => { t.invoke = async () => { throw Error("PRIVATE"); }; },
    (t) => { t.invoke = async () => ({ isError: true }); },
  ]) {
    const selection = await sampleRegistry(build);
    change([...selection.values()][1]);
    const tool = compositionRegistry(selection).get("smart_query_run");
    const failed = await tool.invoke({ template: build.id }, signal);
    assert.equal(failed.isError, true);
    assert.equal(failed.structuredContent, undefined);
    assert.doesNotMatch(JSON.stringify(failed), /PRIVATE/);
  }
});

test("a model can mix parameterized and fixed diagnostics without overriding a host argument", async () => {
  const id = "supabase/pitr_restore_readiness";
  const { options, query, now, mock } = examples[id];
  const buildId = "supabase/edge_deploy_readiness";
  for (const bindScope of [false, true]) {
    let reads = 0;
    const selection = await collectDecisions({
      version: 1, bindScope, sources: [{ id, options }, { id: buildId, options: fixtures[buildId].options }],
    }, {
      env: { SUPABASE_ACCESS_TOKEN: "synthetic" }, clock: () => now * 1000,
      async fetchImpl(url) {
        reads++;
        const reply = await mock({ path: url.pathname });
        return Response.json(reply.body, { headers: reply.headers });
      },
    });
    const registry = compositionRegistry(selection);
    const args = { ...query };
    if (bindScope) delete args.project;
    const plan = { version: 1, match: "all", steps: [
      { id, args, checks: [{ field: "distanceSeconds", op: "lt", value: 30 }] },
      { id: buildId, checks: [{ field: "repeatability", op: "eq", value: "different" }] },
    ] };
    assert.equal((await call(registry, "validate", { plan })).valid, true);
    assert.equal((await call(registry, "run", { plan })).outcome, "observed");
    args.project = "other";
    assert.equal((await call(registry, "validate", { plan })).reason, "invalid_arguments");
    assert.equal((await registry.get("smart_query_run").invoke({ plan }, signal)).isError, true);
    assert.equal(reads, 1);
  }
});
