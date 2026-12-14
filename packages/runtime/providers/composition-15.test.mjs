import assert from "node:assert/strict";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createLocalServer } from "../src/server.ts";
import { collectionRequirements, compositionRegistry, executeOnDemand } from "./composition/index.mjs";
import { evaluateSet } from "./composition/sets.mjs";
import { fixtureRegistry } from "../../../benchmarks/smart-queries/fixtures.mjs";

const a = "stripe/dispute_portfolio_review", b = "stripe/fraud_coverage_gap_analysis";
const left = { id: a, rows: "decisions", key: "dispute" };
const right = { id: b, rows: "disputes", key: "dispute", where: [{ field: "before", op: "gt", value: 0 }] };
const observed = { id: a, check: 0 }, absent = { id: b, check: 1 };
function make() {
  return { version: 2, match: "any", steps: [
    { id: a, checks: [{ field: "lostMinor", op: "gt", value: 0 }] },
    { id: b, checks: [{ field: "withPrior", op: "gt", value: 0 }, { field: "withPrior", op: "gt", value: 10 }] },
  ], align: ["currency", "live", { kind: "time", fields: [{ id: a, field: "since" }, { id: b, field: "since" }] }],
  sets: ["join", "difference", "intersection"].map(operation =>
    ({ name: operation, operation, left, right, op: "eq", value: 1 })),
  hypotheses: [
    { name: "warned", support: [{ set: "join" }], against: [absent] },
    { name: "high_volume", support: [observed, absent] },
    { name: "alternative", support: [observed], against: [{ set: "intersection" }] },
    { name: "opposed", support: [absent], against: [observed] },
    { name: "tie", support: [observed] },
  ] };
}

test("official MCP path joins dispute references, retains both complements and reports competing evidence", async () => {
  const plan = make();
  const registry = await fixtureRegistry({ plan });
  const server = createLocalServer(compositionRegistry(registry));
  const client = new Client({ name: "set-analysis", version: "1" });
  const [one, two] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(two);
    await client.connect(one);
    await client.listTools();
    const run = async name => {
      const reply = await client.callTool({ name, arguments: { plan } });
      assert.equal(reply.isError, undefined, JSON.stringify(reply.content));
      return reply.structuredContent.findings;
    };
    assert.equal((await run("smart_query_validate")).valid, true);
    const result = await run("smart_query_run");
    assert.equal(result.outcome, "observed");
    assert.deepEqual(result.sets.map(row => row.actual), [1, 1, 1]);
    assert.deepEqual(result.sets[0].pairs, [{ left: 0, right: 0 }]);
    assert.equal(result.sets[0].leftOnly, 1);
    assert.equal(result.sets[0].rightOnly, 0);
    assert.doesNotMatch(JSON.stringify(result.sets), /r117ac94564041e66/);
    assert.deepEqual(result.hypotheses.map(({ status, rank }) => [status, rank]), [
      ["supported", 1], ["supported", 3], ["mixed", null], ["opposed", null], ["supported", 1],
    ]);
    assert.equal(result.hypotheses[2].evidence[1].outcome, "observed");
    plan.sets = [
      { name: "distinct", operation: "dedup", left, op: "eq", value: 2 },
      { name: "groups", operation: "group_by", left: { ...left, key: "result" }, op: "eq", value: 2 },
    ];
    delete plan.hypotheses;
    const grouped = await run("smart_query_run");
    assert.deepEqual(grouped.sets.map(row => row.actual), [2, 2]);
    assert.deepEqual(grouped.sets[1].groups, [{ firstRow: 0, count: 1 }, { firstRow: 1, count: 1 }]);
  } finally {
    await client.close();
    await server.close();
  }
});

test("conditional collection follows the declared negative branch and withholds ranks on missing evidence", async () => {
  const plan = make();
  plan.steps[0].when = { ...absent, outcome: "not_observed" };
  const tools = [...(await fixtureRegistry({ plan })).values()];
  const reads = [];
  const run = () => executeOnDemand({ plan }, async id => {
    reads.push(id);
    return tools.find(tool => tool.id === id);
  }, new AbortController().signal);
  assert.deepEqual(collectionRequirements({ plan }).order, [b, a]);
  assert.equal((await run()).outcome, "observed");
  assert.deepEqual(reads, [b, a]);
  reads.length = 0;
  plan.steps[0].when.outcome = "observed";
  const result = await run();
  assert.deepEqual(reads, [b]);
  assert.equal(result.outcome, "inconclusive");
  assert.deepEqual(result.blocked, [{ id: a, by: [b] }]);
  assert(result.sets.every(rule => rule.actual === null));
  assert(result.hypotheses.every(row => row.rank === null && row.status === "inconclusive"));
});

test("invalid set references, dependency cycles, duplicate signals and overlapping evidence fail before collection", () => {
  for (const change of [
    p => { p.align = []; },
    p => { p.sets[0].left.rows = "lostMinor"; },
    p => { p.sets[0].right.key = "before"; },
    p => { p.sets[0].right.where[0].value = "5"; },
    p => { delete p.sets[0].right; },
    p => { p.sets[0].operation = "dedup"; },
    p => { p.sets[0].name = p.sets[1].name; },
    p => { p.hypotheses[0].support = [{ set: "other" }]; },
    p => { p.hypotheses[1].support = [observed, observed]; },
    p => { p.hypotheses[2].against = [observed]; },
    p => { p.hypotheses[1].name = p.hypotheses[0].name; },
    p => { p.steps[0].when = { ...absent, outcome: "observed" }; p.steps[1].dependsOn = [a]; },
    p => { p.steps[0].when = { id: b, check: 3, outcome: "observed" }; },
    p => { p.steps[1].checks[1].guard = true; },
    p => { p.version = 1; },
  ]) {
    const plan = structuredClone(make());
    change(plan);
    assert.throws(() => collectionRequirements({ plan }), /invalid_config/);
  }
});

test("set summaries suppress raw keys and reject duplicate joins, bad units, omitted rows and unknown keys", () => {
  const rule = make().sets[0];
  const evaluate = (extra, override = {}, op = rule) => evaluateSet(op, new Map([
    [a, { answer: { decisions: [{ dispute: "alias" }], currency: "usd", ...extra } }],
    [b, { answer: { disputes: [{ dispute: "alias", before: 1 }], currency: "usd", ...override } }],
  ]), true);
  for (const extra of [
    { decisions: [{ dispute: "alias" }, { dispute: "alias" }] }, { currency: "eur" },
    { decisions: [{ dispute: "alias", currency: "eur" }] },
    { complete: false }, { coverage: "partial" }, { rowSummary: { omittedRows: 1 } },
    { decisions: [{ dispute: "unknown" }] }, { decisions: [] }, { decisions: [{ dispute: null }] },
  ]) {
    assert.equal(evaluate(extra).outcome, "inconclusive");
    assert.equal(evaluate(extra).actual, null);
  }
  assert.equal(evaluate({}, { disputes: [{ dispute: "alias" }] }).reason, "unknown_filter");
  const rows = Array.from({ length: 20 }, (_, i) => ({ dispute: "alias" + Math.floor(i / 2) }));
  const result = evaluate({ decisions: rows }, {}, { ...rule, operation: "group_by", right: undefined });
  assert.equal(result.groups.length, 8);
  assert.equal(result.actual, 10);
  assert.equal(result.omitted, 2);
  assert.equal(result.groups[0].count, 2);
  assert(!JSON.stringify(result).includes("alias"));
});
