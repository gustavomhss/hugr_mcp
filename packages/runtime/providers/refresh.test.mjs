import assert from "node:assert/strict";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createLocalServer } from "../src/server.ts";
import { refundTask } from "../test/refund-task.mjs";
import { collectDecisions, interactiveSelection } from "./session.mjs";
import { refreshingRegistry } from "./refresh.mjs";

const source = { id: "stripe/ops_charge_refund_resolver", options: refundTask.options };
const config = { version: 1, bindScope: true, sources: [source] };
const signal = new AbortController().signal;
const code = result => JSON.parse(result.content[0].text).error;

test("refresh needs an explicit TTL and bound scope and excludes saved history", () => {
  const parse = values => interactiveSelection({ ...config, ...values });
  assert.equal(parse({}).refreshSeconds, undefined);
  for (const refreshSeconds of [30, 86400]) assert.deepEqual(parse({ refreshSeconds }).config, config);
  for (const refreshSeconds of [29, 86401, "30", 31.5, null]) {
    assert.throws(() => parse({ refreshSeconds }), /invalid_config/);
  }
  assert.throws(() => parse({ refreshSeconds: 30, bindScope: false }), /invalid_config/);
  assert.throws(() => parse({ refreshSeconds: 30, history: { directory: "/tmp/private", snapshotTtlSeconds: 60 } }),
    /invalid_config/);
});

test("MCP refreshes a host-bound refund once on demand and keeps discovery stable", async t => {
  let now = refundTask.now, calls = 0;
  const clock = () => now * 1000;
  const reload = () => collectDecisions(config, {
    clock, env: { STRIPE_SECRET_KEY: "synthetic" },
    async fetchImpl(url) {
      calls++;
      const { body } = await refundTask.mock({ path: url.pathname, query: Object.fromEntries(url.searchParams) });
      return Response.json(body);
    },
  });
  const registry = refreshingRegistry(await reload(), reload, 30, clock);
  const server = createLocalServer(registry);
  const client = new Client({ name: "test", version: "1" });
  const [left, right] = InMemoryTransport.createLinkedPair();
  t.after(async () => { await client.close(); await server.close(); });
  await server.connect(right);
  await client.connect(left);
  const listed = await client.listTools();
  const [{ name, description }] = listed.tools;
  assert.match(description, /Refresh on demand after 30 seconds/);
  assert.doesNotMatch(JSON.stringify(listed), /Restart|1700000000|startedAt|validUntil|synthetic/);
  const call = (args = {}) => client.callTool({ name, arguments: args });
  now += 29;
  assert.equal((await call()).structuredContent.findings.query.asOf, refundTask.now);
  now++;
  assert.equal(code(await call({ asOf: now })), "invalid_arguments");
  assert.equal(calls, 3);
  const pair = await Promise.all([call(), call()]);
  for (const result of pair) assert.deepEqual(result.structuredContent.findings.query, { ...refundTask.query, asOf: now });
  assert.equal(calls, 6);
  assert.deepEqual(await client.listTools(), listed);
});

function tool(name, startedAt, validUntil = Infinity) {
  return {
    id: "sample/" + name, snapshot: { startedAt, validUntil, scope: { project: name }, description: "Test" },
    descriptor: { name, inputSchema: { type: "object", properties: {} } },
    async invoke() { return { name, startedAt }; },
  };
}
const batch = (...entries) => new Map(entries.map(entry => [entry.descriptor.name, entry]));

test("one shared refresh survives individual cancellation and rejects scope or contract drift", async () => {
  let now = 0, reloads = 0, release;
  const initial = batch(...["a", "b", "c", "d", "e"].map(name => tool(name, now)));
  const registry = refreshingRegistry(initial, async () => {
    reloads++;
    await new Promise(resolve => { release = resolve; });
    const changed = tool("a", now), renamed = tool("c", now), other = tool("d", now);
    changed.snapshot.scope.project = "outside";
    renamed.id = "other/c";
    other.descriptor.inputSchema.properties.extra = { type: "string" };
    return batch(changed, tool("b", now), renamed, other, tool("unknown", now));
  }, 30, () => now * 1000);
  now += 30;
  const controller = new AbortController();
  const first = registry.get("b").invoke({}, controller.signal);
  controller.abort();
  const waiting = [...registry.values()].map(entry => entry.invoke({}, signal));
  release();
  assert.equal(code(await first), "cancelled");
  const [a, b, c, d, e] = await Promise.all(waiting);
  assert.equal(reloads, 1);
  assert.deepEqual(b, { name: "b", startedAt: now });
  for (const failed of [a, c, d, e]) assert.equal(code(failed), "snapshot_refresh_failed");
  assert.equal(registry.has("unknown"), false);
});

test("honors evidence expiry and limits failed attempts without serving stale or leaking errors", async () => {
  let now = 0, reloads = 0;
  const initial = batch(tool("a", now, 10));
  const registry = refreshingRegistry(initial, async () => {
    if (++reloads === 1) throw Error("sensitive upstream detail");
    return batch(tool("a", now));
  }, 60, () => now * 1000);
  const call = () => registry.get("a").invoke({}, signal);
  now = 9;
  assert.equal((await call()).startedAt, 0);
  for (now of [10, 11, 39]) {
    const result = await call();
    assert.equal(code(result), "snapshot_refresh_failed");
    assert.doesNotMatch(JSON.stringify(result), /sensitive/);
  }
  assert.equal(reloads, 1);
  now = 40;
  assert.equal((await call()).startedAt, 40);
  assert.equal(reloads, 2);
});
