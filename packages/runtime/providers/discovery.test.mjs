// Synthetic provider pages. The client never chooses the discovery scope.
import assert from "node:assert/strict";
import test from "node:test";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createLocalServer } from "../src/server.ts";
import { preflight, collectBatch, replayBatch } from "./session.mjs";
import { examples as stripe } from "./stripe.examples.mjs";
import { examples as aws } from "./aws-metrics.examples.mjs";

const lambda = "aws-lambda/concurrency_capacity_planner";
const payments = "stripe/payment_failure_triage";
const gaps = "stripe/entitlement_rollout_verifier";
const { now, query } = stripe[payments];
const connection = { accountId: "123456789012", region: "us-east-1" };
const sources = {
  [lambda]: { id: lambda, connection, options: {
    scopeAlias: "west", regionalTarget: { name: "demo-orders", alias: "orders" },
  } },
  [payments]: { id: payments, options: {
    live: false, customer: "cus_A", windowStart: query.windowStart, windowEnd: query.windowEnd,
  } },
  [gaps]: { id: gaps, options: { ...stripe[gaps].options, customers: "active_for_price" } },
};
const config = id => ({ version: 1, sources: [structuredClone(sources[id])] });
const page = (url, data, has_more = false) => ({ object: "list", url, data, has_more });
const intent = (id, created) => ({ object: "payment_intent", customer: "cus_A", id, livemode: false, created });
const fails = code => error => error.code === code;

function harness(change = () => {}) {
  const calls = [];
  const dependencies = {
    env: {
      AWS_ACCESS_KEY_ID: "synthetic", AWS_SECRET_ACCESS_KEY: "synthetic", STRIPE_SECRET_KEY: "synthetic",
      HUGR_MCP_HISTORY_KEY: randomBytes(32).toString("hex"),
    },
    clock: () => now * 1000,
    async run(program, args) {
      const [service, op] = args;
      assert.equal(program, "aws");
      const input = JSON.parse(args.at(-1));
      calls.push(op);
      const result = service === "sts" ? { Account: connection.accountId }
        : await aws[lambda].mock({ operation: op, input });
      for (const row of result.Functions ?? []) {
        row.FunctionArn = "arn:aws:lambda:us-east-1:123456789012:function:" + row.FunctionName;
      }
      change(op, result, input);
      return { stdout: JSON.stringify(result) };
    },
    async fetchImpl(url, init) {
      assert.equal(init.method, "GET");
      assert.equal(url.origin, "https://api.stripe.com");
      const path = url.pathname, params = Object.fromEntries(url.searchParams);
      calls.push(path);
      let body;
      if (path === "/v1/payment_intents") {
        const cursor = params.starting_after;
        assert.deepEqual(params, {
          customer: "cus_A", "created[gte]": String(query.windowStart), "created[lt]": String(query.windowEnd),
          limit: "15", ...(cursor && { starting_after: "pi_A" }),
        });
        body = cursor ? page(path, [intent("pi_B", query.windowStart)])
          : page(path, [intent("pi_A", now - 70)], true);
      } else if (path === "/v1/charges") {
        if (params.payment_intent === "pi_B") body = page(path, []);
        else {
          body = (await stripe[payments].mock({ path, query: params })).body;
          for (const row of body.data) row.customer = "cus_A";
        }
      } else if (path === "/v1/subscriptions") {
        const cursor = params.starting_after;
        assert.deepEqual(params, { price: "price_A", status: "active", limit: "50", ...(cursor && { starting_after: "sub_A" }) });
        const sample = await stripe[gaps].mock({ path, query: { ...params, customer: "cus_A" } });
        const sub = structuredClone(sample.body.data[0]);
        const copy = (id, customer) => ({
          ...sub, id, customer,
          items: { ...sub.items, url: "/v1/subscription_items?subscription=" + id,
            data: sub.items.data.map((item, i) => ({ ...item, subscription: id, id: "si_" + id + i })) },
        });
        body = cursor ? page(path, [copy("sub_B", "cus_A"), copy("sub_C", "cus_B")])
          : page(path, [sub], true);
      } else if (path === "/v1/entitlements/active_entitlements" && params.customer === "cus_B") {
        body = page(path, [{ object: "entitlements.active_entitlement", id: "ent_B", feature: "feat_A",
          lookup_key: "search", livemode: false }]);
      } else body = (await stripe[gaps].mock({ path, query: params })).body;
      change(path, body, params);
      return Response.json(body);
    },
  };
  return { calls, dependencies };
}

async function invoke(registry, args) {
  const [tool] = registry.values();
  const result = await tool.invoke(args, new AbortController().signal);
  assert(!result.isError);
  return result.structuredContent.findings.answer;
}

test("one regional target reconciles all reservations and locks proposals to its alias", async () => {
  const { dependencies, calls } = harness();
  const { registry } = await collectBatch(config(lambda), dependencies);
  assert.deepEqual(calls, ["get-caller-identity", "get-account-settings", "list-functions", "list-functions",
    "get-function-concurrency", "get-function-concurrency"]);
  const answer = await invoke(registry, aws[lambda].query);
  assert.equal(answer.decision, "below_floor");
  assert.equal(answer.totalReserved, 380);
  assert.equal(answer.margin, -10);
  const changed = config(lambda);
  changed.sources[0].options.regionalTarget.name = "missing";
  const missing = await collectBatch(changed, dependencies);
  assert.equal((await invoke(missing.registry, aws[lambda].query)).reason, "function_missing");
  const mismatch = harness((op, r) => { if (r.AccountUsage) r.AccountUsage.FunctionCount++; });
  const partial = await collectBatch(config(lambda), mismatch.dependencies);
  assert.equal((await invoke(partial.registry, aws[lambda].query)).reason, "inventory_incomplete");
});

test("foreign ARNs, unsafe names, duplicate functions and oversized inventories block reservation reads", async () => {
  for (const alter of [
    r => { r.FunctionArn = r.FunctionArn.replace("us-east-1", "eu-west-1"); },
    r => { r.FunctionArn = r.FunctionArn.replace("123456789012", "123456789013"); },
    r => { r.FunctionName = "demo:2"; },
    (r, rows) => rows.push(r),
    (r, rows) => {
      for (let i = 1; i <= 26; i++) rows.push({ FunctionName: "extra" + i, FunctionArn: r.FunctionArn.replace("demo-orders", "extra" + i) });
    },
  ]) {
    const { calls, dependencies } = harness((op, r, input) => {
      if (r.Functions && !input.Marker) alter(r.Functions[0], r.Functions);
    });
    await assert.rejects(collectBatch(config(lambda), dependencies), fails("invalid_observation"));
    assert(!calls.includes("get-function-concurrency"));
  }
});

test("customer window includes its first second and links later attempts, including an order with none", async () => {
  const { calls, dependencies } = harness();
  const { registry } = await collectBatch(config(payments), dependencies);
  const result = await invoke(registry, query);
  assert.equal(result.coverage, "complete");
  assert.equal(result.recovered, 1);
  assert.deepEqual(result.orders.map(o => o.outcome).sort(), ["noAttempts", "recovered"]);
  assert.deepEqual(calls, ["/v1/payment_intents", "/v1/payment_intents", "/v1/charges", "/v1/charges"]);
});

test("mismatched customer, timestamp, mode or cursor aborts before charge fan-out", async () => {
  for (const altered of [{ customer: "cus_B" }, { created: query.windowEnd }, { created: query.windowStart - 1 },
    { livemode: true }, { id: "pi_A" }]) {
    const { dependencies, calls } = harness((path, body, params) => {
      if (path === "/v1/payment_intents" && params.starting_after) Object.assign(body.data[0], altered);
    });
    await assert.rejects(collectBatch(config(payments), dependencies), fails("invalid_observation"));
    assert(!calls.includes("/v1/charges"));
  }
  const wrong = harness((path, b) => { if (path === "/v1/charges" && b.data.length) b.data[0].customer = "cus_X"; });
  await assert.rejects(collectBatch(config(payments), wrong.dependencies), fails("invalid_observation"));
});

test("price discovery deduplicates customers across pages and preserves all subscription witnesses", async () => {
  const { calls, dependencies } = harness();
  const { registry } = await collectBatch(config(gaps), dependencies);
  const result = await invoke(registry, stripe[gaps].query);
  assert.equal(result.eligible, 2);
  assert.equal(result.confirmedAbsent.length, 1);
  assert.equal(result.recipients.find(r => r.result === "confirmed_absent").subscriptionIds.length, 2);
  assert.equal(calls.filter(path => path.endsWith("active_entitlements")).length, 2);
});

test("untrusted subscription pages cannot widen entitlement lookup scope", async () => {
  for (const altered of [{ status: "trialing" }, { customer: null }, { test_clock: "clock_A" }, { id: "sub_A" }]) {
    const { calls, dependencies } = harness((path, body, params) => {
      if (path === "/v1/subscriptions" && params.starting_after) Object.assign(body.data[0], altered);
    });
    await assert.rejects(collectBatch(config(gaps), dependencies), fails("invalid_observation"));
    assert(!calls.some(p => p.endsWith("active_entitlements")));
  }
});

test("empty selections stay empty and excess rows fail before per-resource reads", async () => {
  for (const id of [payments, gaps]) {
    const isPayment = id === payments;
    const path = isPayment ? "/v1/payment_intents" : "/v1/subscriptions";
    for (const count of [0, isPayment ? 16 : 15]) {
      const { calls, dependencies } = harness((p, b) => {
        if (p !== path) return;
        b.has_more = false;
        b.data = Array.from({ length: count }, (_, i) => isPayment
          ? intent("pi_" + i, now - 1) : { ...b.data[0], id: "sub_" + i, customer: "cus_" + i });
      });
      const result = collectBatch(config(id), dependencies);
      if (count) await assert.rejects(result, fails("invalid_observation"));
      else {
        const answer = await invoke((await result).registry, isPayment ? query : stripe[gaps].query);
        assert.equal(isPayment ? answer.orders.length : answer.eligible, 0);
      }
      assert.equal(calls.at(-1), path);
    }
  }
});

test("scope cannot be implicit or mixed with a manual inventory", async () => {
  for (const [id, patch] of [
    [lambda, { functions: aws[lambda].options.functions }], [gaps, { customers: "all" }],
    [payments, { orders: stripe[payments].options.orders }], [payments, { customer: undefined }],
    [payments, { windowStart: query.windowEnd }], [payments, { windowEnd: query.windowStart - 1 }],
  ]) {
    const raw = config(id);
    Object.assign(raw.sources[0].options, patch);
    const { dependencies, calls } = harness();
    await assert.rejects(preflight(raw, dependencies), fails("invalid_config"));
    assert.deepEqual(calls, []);
  }
  const future = config(payments);
  future.sources[0].options.windowEnd = now + 1;
  const { dependencies, calls } = harness();
  await assert.rejects(collectBatch(future, dependencies), fails("invalid_observation"));
  assert.deepEqual(calls, []);
});

test("MCP cross-provider discovery and offline replay keep target, window and feature locked", async t => {
  const dir = await mkdtemp(join(tmpdir(), "discovery-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const raw = { version: 1, history: { directory: dir, snapshotTtlSeconds: 60 }, sources: Object.values(sources) };
  const { dependencies, calls } = harness();
  assert.equal((await preflight(raw, dependencies)).sources.length, 3);
  assert.equal(calls.length, 0);
  async function verify({ registry }) {
    const client = new Client({ name: "discovery", version: "1" });
    const server = createLocalServer(registry);
    const [left, right] = InMemoryTransport.createLinkedPair();
    try {
      await server.connect(right);
      await client.connect(left);
      const { tools } = await client.listTools();
      assert.equal(tools.length, 3);
      const results = [];
      for (const [name, args, key, value] of [
        ["lambda_reservation_headroom", aws[lambda].query, "functionAlias", "_peer1"],
        ["stripe_order_recovery", query, "windowStart", query.windowStart - 1],
        ["stripe_order_recovery", query, "windowEnd", query.windowEnd - 1],
        ["stripe_entitlement_gaps", stripe[gaps].query, "feature", "other"],
      ]) {
        const schema = tools.find(tool => tool.name === name).inputSchema;
        assert.equal(schema.properties[key].const, args[key]);
        const result = await client.callTool({ name, arguments: args });
        assert(!result.isError);
        results.push(result);
        const invalid = await client.callTool({ name, arguments: { ...args, [key]: value } });
        assert.equal(invalid.isError, true);
      }
      assert.doesNotMatch(JSON.stringify([tools, results]), /123456789012|demo-orders|demo-ship|cus_A|cus_B|pi_A|pi_B|sub_A|sub_B|sub_C/);
      return results;
    } finally {
      await client.close();
      await server.close();
    }
  }
  const original = await verify(await collectBatch(raw, dependencies));
  const before = calls.length;
  const offline = await replayBatch(raw, {
    env: { HUGR_MCP_HISTORY_KEY: dependencies.env.HUGR_MCP_HISTORY_KEY }, clock: dependencies.clock,
  });
  assert.deepEqual(await verify(offline), original);
  assert.equal(calls.length, before);
});
