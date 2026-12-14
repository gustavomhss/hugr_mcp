import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createLocalServer } from "../src/server.ts";
import { collectDecisions } from "./session.mjs";
import {
  allCompositions, collectionRequirements, compositionRegistry, executeOnDemand, fixedCompositionRegistry, savedQueryDescription,
} from "./composition/index.mjs";
import { evaluateAggregate, evaluateAlignment } from "./composition/v2.mjs";

const fixture = JSON.parse(await readFile(new URL("../examples/build-growth.json", import.meta.url)));
const signal = new AbortController().signal;
const [{ id: artifacts }, { id: builds }] = fixture.sources;
const legacy = allCompositions().find(item => item.id === "build_growth").plan;
function query(stage = "compile") {
  const plan = structuredClone(legacy);
  plan.version = 2;
  plan.steps[1].checks = [{
    rows: "rows", aggregate: "count", op: "gt", value: 0,
    where: [{ field: "stage", op: "eq", value: stage }, { field: "deltaSeconds", op: "gt", value: 0 }],
  }];
  return { plan };
}

async function run(selection, request) {
  const tool = fixedCompositionRegistry(selection, request).get("smart_query_saved");
  const reply = await tool.invoke({}, signal);
  assert.equal(reply.isError, undefined, JSON.stringify(reply.content));
  return reply.structuredContent.findings;
}

test("saved discovery identifies same-snapshot coverage without publishing plan values or hiding details", async () => {
  const selection = await collectDecisions(fixture);
  const request = query("private-filter");
  request.plan.steps[1].checks[0].where[1].value = 7654321;
  const saved = fixedCompositionRegistry(selection, request);
  const fixed = saved.get("smart_query_saved");
  assert.deepEqual([...saved.keys()], ["smart_query_saved"]);
  const description = fixed.descriptor.description;
  assert.equal(description, savedQueryDescription(request));
  assert.match(description, /stage, deltaSeconds/);
  assert.match(description, /Alignment on project/);
  assert.doesNotMatch(description, /private-filter|7654321/);
  const descriptions = registry => new Map([...registry].map(([name, t]) => [name, t.descriptor.description]));
  const original = descriptions(selection);
  const mixed = fixedCompositionRegistry(selection, request, { withDetails: true });
  assert.equal(mixed.size, selection.size + 1);
  async function inspect(registry, covered, expected = original) {
    const server = createLocalServer(registry);
    const client = new Client({ name: "coverage", version: "1" });
    const [left, right] = InMemoryTransport.createLinkedPair();
    try {
      await server.connect(right);
      await client.connect(left);
      const { tools } = await client.listTools();
      assert.deepEqual(tools.map(t => t.name), [...registry.keys()].sort());
      for (const [name, text] of expected) {
        assert(description.includes(name));
        const detail = tools.find(t => t.name === name);
        if (covered) {
          assert.match(detail.description, /smart_query_saved alone first/);
          assert(detail.description.endsWith(text));
        } else assert.equal(detail.description, text);
        const reply = await client.callTool({ name, arguments: {} });
        assert(reply.structuredContent.findings.answer);
      }
    } finally {
      await client.close();
      await server.close();
    }
  }
  await inspect(mixed, true);
  await inspect(selection, false);
  const other = await collectDecisions(fixture);
  await inspect(new Map([...other, ...saved]), false, descriptions(other));
});

test("MCP distinguishes an install step from a compile regression on a different row", async () => {
  const selection = await collectDecisions(fixture);
  const server = createLocalServer(compositionRegistry(selection));
  const client = new Client({ name: "correlation", version: "1" });
  const [left, right] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(right);
    await client.connect(left);
    await client.listTools();
    const call = async (method, args) => {
      const reply = await client.callTool({ name: "smart_query_" + method, arguments: args });
      assert.equal(reply.isError, undefined, JSON.stringify(reply.content));
      return reply.structuredContent.findings;
    };
    const plan = structuredClone(legacy);
    plan.steps[1].checks.push({ field: "rows[].stage", op: "eq", value: "install" });
    assert.equal((await call("run", { plan })).outcome, "observed");
    plan.version = 2;
    assert.equal((await call("validate", { plan })).reason, "ambiguous_rows");
    for (const [stage, outcome, count] of [["install", "not_observed", 0], ["compile", "observed", 1]]) {
      const request = query(stage);
      const evaluation = await call("run", request);
      assert.equal(evaluation.outcome, outcome);
      assert.equal(evaluation.evidence[1].checks[0].actual, count);
      assert.equal(evaluation.planSha256, collectionRequirements(request).planSha256);
      assert.deepEqual(evaluation, await run(selection, request));
    }
  } finally {
    await client.close();
    await server.close();
  }
});

test("aggregate checks expose measurements after filtering the rows", async () => {
  const request = query();
  request.plan.steps[1].checks = ["avg", "sum", "min", "max"].map(aggregate => ({
    rows: "rows", where: [{ field: "samples", op: "gt", value: 0 }],
    aggregate, field: "deltaSeconds", op: "lt", value: 51,
  }));
  const { evidence, outcome } = await run(await collectDecisions(fixture), request);
  assert.equal(outcome, "observed");
  assert.deepEqual(evidence[1].checks.map(check => check.actual), [25, 50, 0, 50]);
  const rule = request.plan.steps[1].checks[1];
  const row = { samples: 3, deltaSeconds: 5 };
  for (const data of [
    { rows: [] }, { rows: [row], complete: false }, { rows: [row], coverage: "partial" },
    { rows: [row], rowSummary: { omittedRows: 1 } }, { rows: [row, { samples: 1 }] },
    { rows: [row, { ...row, samples: null }] },
    { rows: [row, { ...row, deltaSeconds: Number.MAX_SAFE_INTEGER }] },
  ]) {
    const result = evaluateAggregate(data, rule);
    assert.equal(result.actual, null);
    assert.equal(result.outcome, "inconclusive");
  }
  assert.equal(evaluateAggregate({ rows: [row, { samples: 0 }] }, rule).actual, 5);
});

test("row alignment needs exactly one selected record per source", async () => {
  const request = query();
  const { plan } = request;
  plan.steps[0].checks = [{ rows: "rows", where: [{ field: "delta", op: "gt", value: 0 }],
    aggregate: "count", op: "gt", value: 0 }];
  plan.align = [{ kind: "identity", fields: [
    { id: artifacts, check: 0, field: "label" }, { id: builds, check: 0, field: "stage" },
  ] }];
  const adjusted = structuredClone(fixture);
  for (const key of ["baseline", "revised"]) adjusted.sources[0].options[key].rows[0].label = "compile";
  const same = await collectDecisions(adjusted);
  assert.equal((await run(same, request)).outcome, "observed");
  assert.equal((await run(await collectDecisions(fixture), request)).outcome, "inconclusive");
  plan.steps[0].checks[0].where = [];
  const ambiguous = await run(same, request);
  assert.equal(ambiguous.aligned[0].matched, false);
  assert.equal(ambiguous.outcome, "inconclusive");
});

test("time comparisons require exact typed values, identity rejects unknown placeholders", () => {
  const fields = [{ id: artifacts, field: "left" }, { id: builds, field: "right" }];
  const match = (kind, left, right) => evaluateAlignment({ kind, fields }, new Map([
    [artifacts, { answer: { left } }], [builds, { answer: { right } }],
  ])).matched;
  assert.ok(match("time", 1234, 1234));
  const iso = "2026-01-01T00:00:00Z";
  assert.ok(match("time", iso, iso));
  assert.equal(match("time", 1234, 1235), false);
  assert.equal(match("time", iso, 1234), false);
  assert.equal(match("time", "today", "today"), false);
  assert.equal(match("identity", "unknown", "unknown"), false);
  assert.equal(match("identity", null, null), false);
});

test("dependency order controls actual reads and never fabricates blocked evidence", async () => {
  const selection = await collectDecisions(fixture);
  const tools = new Map([...selection.values()].map(t => [t.id, t]));
  const calls = [];
  const load = async (id, token) => {
    assert.equal(token, signal);
    calls.push(id);
    return tools.get(id);
  };
  const request = query();
  request.plan.steps[0].dependsOn = [builds];
  assert.deepEqual(collectionRequirements(request).order, [builds, artifacts]);
  const result = await executeOnDemand(request, load, signal);
  assert.deepEqual(calls, [builds, artifacts]);
  assert.equal(result.outcome, "observed");
  assert.deepEqual(result, await run(selection, request));
  calls.length = 0;
  request.plan.steps[1].checks[0].where[0].value = "install";
  const blocked = await executeOnDemand(request, load, signal);
  assert.deepEqual(calls, [builds]);
  assert.equal(blocked.outcome, "inconclusive");
  assert.deepEqual(blocked.blocked, [{ id: artifacts, by: [builds] }]);
  assert.deepEqual(blocked.evidence.map(e => e.id), [builds]);
});

test("invalid graph, shape or contract fails before on-demand collection", async () => {
  let calls = 0;
  for (const edit of [
    ([a, b]) => { a.dependsOn = [b.id]; b.dependsOn = [a.id]; },
    ([a]) => { a.dependsOn = [a.id]; },
    ([a, b]) => { a.dependsOn = [b.id, b.id]; },
    ([a]) => { a.dependsOn = ["vercel/absent"]; },
    ([a]) => { a.args = { project: "other" }; },
    ([, b]) => { b.checks[0].where[0].field = "missing"; },
    ([, b]) => { b.checks[0].where[0].value = 5; },
    ([, b]) => { b.checks[0].aggregate = "sum"; b.checks[0].field = "stage"; },
    ([, b]) => { b.checks[0].aggregate = "sum"; },
    ([, b]) => { b.checks[0].field = "stage"; },
    ([, b]) => { b.checks[0].expression = "stage"; },
    ([a, b], plan) => { plan.align = [{ kind: "identity", fields: [
      { id: a.id, field: "project", check: 0 }, { id: b.id, field: "stage", check: 0 },
    ] }]; },
  ]) {
    const request = query();
    edit(request.plan.steps, request.plan);
    await assert.rejects(executeOnDemand(request, async () => { calls++; }, signal), /invalid_config/);
  }
  assert.equal(calls, 0);
  const six = allCompositions().find(item => item.plan.steps.length === 6);
  assert.equal(collectionRequirements({ template: six.id }).order.length, 6);
});

test("resolved tools must match the requested ID, snapshot lifetime and actual descriptor", async () => {
  const selection = await collectDecisions(fixture);
  const first = [...selection.values()].find(t => t.id === artifacts);
  await assert.rejects(executeOnDemand(query(), async () => ({ ...first, id: builds }), signal), /invalid_config/);
  await assert.rejects(executeOnDemand(query(), async () => ({
    ...first, snapshot: { ...first.snapshot, validUntil: 0 },
  }), signal), /snapshot_expired/);
  const descriptor = structuredClone(first.descriptor);
  descriptor.inputSchema = { type: "object", properties: { project: { type: "string" } }, required: ["project"] };
  let invoked = false;
  await assert.rejects(executeOnDemand(query(), async () => ({
    ...first, descriptor, invoke: () => { invoked = true; },
  }), signal), /invalid_config/);
  assert.equal(invoked, false);
});
