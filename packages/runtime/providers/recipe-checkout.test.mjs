import assert from "node:assert/strict";
import test from "node:test";
import { join } from "node:path";
import { readFile } from "node:fs/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createLocalServer } from "../src/server.ts";
import { planRecipe, snapshot, readDocument } from "./recipes.mjs";
import { projectCheckout } from "./recipe-checkout.mjs";
import { roles, signals, evaluateCoincidence } from "./coincidence.mjs";
import {
  checkout,
  recipeFor,
  readRecipe,
  simulate,
  exampleFromHash,
  exampleHash,
} from "../studio/model.mjs";
import { examples, sampleHost, makeSamples } from "../studio/samples.mjs";
const r = await readDocument(join(examples, "checkout-overlap.json")),
  h = await readDocument(join(examples, "checkout.host.json"));
const samples = await makeSamples();
const choicesFor = (n) =>
  Object.fromEntries(
    roles.map((k, i) => [k, signals[k].providers[(n >> i) & 1]]),
  );
const report = async (recipe, host) => {
  const tool = await snapshot(recipe, host, examples);
  const result = await tool.invoke({}, new AbortController().signal);
  assert.equal(result.isError, undefined);
  return result.structuredContent.findings;
};
test("All checkout source combinations preserve the recipe and match the Studio", async () => {
  assert.deepEqual(r, recipeFor(checkout));
  assert.deepEqual(exampleFromHash(exampleHash(checkout)), checkout);
  const ref = await report(r, h);
  assert.equal(ref.status, "coincided");
  assert.deepEqual(
    ref.checks.map((x) => [x.before, x.after]),
    [
      [120000, 84000],
      [0, 1],
      [180, 720],
      [1, 4],
    ],
  );
  assert.equal(ref.checks[1].firstAt, h.after[0] + 8);
  for (let mask = 0; mask < 16; mask++) {
    const config = { ...checkout, choices: choicesFor(mask), scenario: 0 };
    const host = await sampleHost(config);
    const actual = await report(r, host);
    assert.equal(actual.recipeSha256, ref.recipeSha256);
    assert.deepEqual(
      actual.checks.map((c) => c.provider),
      Object.values(config.choices),
    );
    const { recipe, result } = simulate(config, samples);
    assert.deepEqual(recipe, r);
    for (const [k, v] of Object.entries(result)) assert.deepEqual(actual[k], v);
    for (const [scenario, status] of [
      [1, "not_coincident"],
      [2, "inconclusive"],
      [3, "not_coincident"],
    ]) {
      const decision = simulate({ ...config, scenario }, samples).result;
      assert.equal(decision.status, status);
    }
  }
});
test("All seven selectable condition sets round-trip and omit unselected files", async () => {
  for (let mask = 1; mask < 8; mask++) {
    const selected = roles.filter((k, i) => i === 0 || mask & (1 << (i - 1)));
    const config = {
      ...checkout,
      selected,
      choices: choicesFor(15),
      scenario: 0,
      id: "my_checkout",
    };
    const raw = recipeFor(config);
    const encoded = JSON.stringify(raw);
    assert.deepEqual(recipeFor(readRecipe(encoded)), raw);
    assert.doesNotMatch(
      encoded,
      /stripe|github|cloudwatch|file|live|scope|ledger|order-A/,
    );
    const host = await sampleHost(config);
    assert.equal(planRecipe(raw, host).summary.reads, selected.length);
    const result = await report(raw, host);
    assert.deepEqual(
      result.checks.map((c) => c.key),
      selected,
    );
    assert.deepEqual(result.checks, simulate(config, samples).result.checks);
  }
  assert.throws(() =>
    readRecipe(JSON.stringify({ ...r, file: "orders.json" })),
  );
  assert.throws(() => recipeFor({ ...checkout, selected: ["revenue"] }));
});
test("Preflight checks contracts, role coverage, order links and windows before any reads", () => {
  for (const mutate of [
    (q, s) => (s.sameCheckoutAttested = false),
    (q, s) => s.before[1]--,
    (q, s) => s.after[1]++,
    (q, s) => (s.asOf = s.after[1] - 1),
    (q, s) => (s.sources.latency.provider = "stripe"),
    (q, s) => (s.ledger.postings[1].order = s.ledger.postings[0].order),
    (q, s) => (s.ledger.postings[0].postedMinor = 99999999),
    (q, s) => (s.ledger.postings[0].at = s.before[0] - 1),
    (q) => (q.inputs.latency.test = "occurred"),
    (q) => delete q.inputs.failures,
    (q) => (q.inputs.deploy.capability = q.inputs.latency.capability),
    (q) => (q.inputs.latency.file = "untrusted"),
  ]) {
    const query = structuredClone(r),
      host = structuredClone(h);
    mutate(query, host);
    assert.throws(() => planRecipe(query, host));
  }
});
const plan = planRecipe(r, h);
async function mutate(key, change) {
  const data = JSON.parse(
    await readFile(join(examples, h.sources[key].file), "utf8"),
  );
  change(data, data.rows);
  return projectCheckout(plan, key, Buffer.from(JSON.stringify(data)));
}
test("Single request p95, terminal outcomes and payment evidence fail closed", async () => {
  await assert.rejects(
    mutate("latency", (x) => (x.route = "other")),
    /scope_mismatch/,
  );
  await assert.rejects(
    mutate("latency", (_, rows) => (rows[0].transaction = "other")),
    /scope_mismatch/,
  );
  await assert.rejects(
    mutate("failures", (_, rows) => (rows[0].live_mode = true)),
    /scope_mismatch/,
  );
  await assert.rejects(
    mutate("failures", (_, rows) => rows.push(rows[0])),
    /conflicting_evidence/,
  );
  await assert.rejects(
    mutate("deploy", (_, rows) => (rows[0].ready = h.after[1] * 1000)),
    /window_mismatch/,
  );
  assert.equal(
    (await mutate("deploy", (_, rows) => (rows[0].ready = h.after[0] * 1000)))
      .firstAt,
    h.after[0],
  );
  for (const [key, change, reason] of [
    ["latency", (_, rows) => rows.pop(), "small_sample"],
    ["latency", (x) => (x.coverage = "partial"), "coverage"],
    ["failures", (_, rows) => (rows[0].status = "pending"), "unresolved"],
    [
      "revenue",
      (_, rows) => (rows[0].amount_captured = 1),
      "unverified_orders",
    ],
    ["deploy", (x) => (x.coverage = "partial"), "coverage"],
  ]) {
    const input = await mutate(key, change);
    assert.equal(input.gap, reason);
    assert.equal(input.after, null);
    const observations = Object.fromEntries(
      roles.map((k) => [
        k,
        samples.checkout[0].reports[k][h.sources[k].provider],
      ]),
    );
    observations[key] = input;
    assert.equal(
      evaluateCoincidence(r, observations, h.before, h.after).status,
      "inconclusive",
    );
  }
});
test("Two failures in 40 attempts are no worse than one in 20", async () => {
  const observations = Object.fromEntries(
    roles.map((k) => [
      k,
      samples.checkout[0].reports[k][h.sources[k].provider],
    ]),
  );
  observations.failures = await mutate("failures", (_, rows) => {
    for (let i = 20; i < 40; i++) rows[i].status = rows[i - 20].status;
    rows.push(...rows.slice(20).map((x) => ({ ...x, id: x.id + "x" })));
  });
  assert.equal(observations.failures.after, 2);
  assert.equal(
    evaluateCoincidence(r, observations, h.before, h.after).status,
    "not_coincident",
  );
});
test("The scoped MCP observation cannot accept a wider selector or disclose raw keys", async () => {
  const tool = await snapshot(r, h, examples);
  const server = createLocalServer(new Map([[tool.descriptor.name, tool]]));
  const client = new Client({ name: "checkout-test", version: "1.0.0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(a);
    await client.connect(b);
    assert.deepEqual(
      (await client.listTools()).tools.map((x) => x.name),
      ["sq_checkout_overlap"],
    );
    const call = (args) =>
      client.callTool({ name: "sq_checkout_overlap", arguments: args });
    const answer = (await call({})).structuredContent;
    assert.equal(answer.findings.status, "coincided");
    assert.doesNotMatch(
      JSON.stringify(answer),
      /ch_A|bill_A|order-A|attempt20|ledger|\.json/,
    );
    assert.equal((await call({ route: "other" })).isError, true);
  } finally {
    await client.close();
    await server.close();
  }
});
