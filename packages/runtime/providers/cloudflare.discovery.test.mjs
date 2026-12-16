import assert from "node:assert/strict";
import test from "node:test";
import { collectors } from "./cloudflare.mjs";
import { examples } from "./cloudflare.examples.mjs";

const [audit, fleet, posture, dns, alerts, worker] = Object.keys(examples).sort();
const opts = id => structuredClone(examples[id].options);
const page = (result, info = {}) => ({ result, result_info: {
  count: result.length, page: 1, per_page: 50, total_count: result.length, ...info } });
async function collect(id, options, lookup = () => {}) {
  const c = collectors[id], { mock, now, query } = examples[id];
  const input = c.config.parse(options);
  assert.deepEqual({ ...query, ...c.scope(input) }, query);
  const data = await c.collect(input, { now, async get(path, query) {
    const supplied = lookup(path, query);
    return supplied ? { body: { success: true, errors: [], messages: [], ...supplied } } : mock({ path, query });
  } });
  assert.doesNotMatch(JSON.stringify(data), /[a-f0-9]{32}|@|example\.org|192\.0\.2|f174e90a|orders-stage|CACHE|SECRET/);
  const decision = await import("@hugr/cloudflare/decision/" + id.split("/")[1]);
  return { data, answer: decision.answer.parse(decision.analyze(decision.input.parse(query), decision.source.parse(data))) };
}

test("Audit-only mode never invents gaps or support", async () => {
  const { answer } = await collect(audit, { ...opts(audit), history: "unavailable" });
  assert.equal(answer.historyComplete, false);
  assert.equal(answer.events[0].state, "incomplete");
  await assert.rejects(collect(audit, { ...opts(audit), history: null }));
});

test("DEX resolves exact names on paginated raw events and retains the host site", async () => {
  const o = opts(fleet), { id: deviceId, site } = o.devices[0];
  const input = { ...o, devices: { byName: [{ name: "SECRET", site }] } };
  const row = { deviceId, deviceName: "SECRET", colo: "SJC", mode: "proxy", platform: "windows",
    status: "connected", timestamp: "2023-11-14 22:05:00+00", version: "1.0.0" };
  const lookup = first => (path, q) => {
    if (path !== "/client/v4/accounts/" + o.accountId + "/dex/fleet-status/devices") return;
    assert.equal(q.source, "raw");
    return page([q.page === "1" ? first : row], { page: +q.page, per_page: 1, total_count: 2 });
  };
  assert.deepEqual(await collect(fleet, input, lookup(row)), await collect(fleet, o));
  for (const first of [{ ...row, deviceId: deviceId.replace(/.$/, "9") }, { ...row, deviceName: "renamed" },
    { ...row, deviceId: "../" }]) await assert.rejects(collect(fleet, input, lookup(first)));
});

test("Physical roster discovery never samples a partial account or reuses incremental history", async () => {
  const o = opts(posture), id = o.devices[0].deviceId;
  const input = { ...o, devices: "account_physical_devices" };
  o.devices[0].device = "device1";
  const lookup = (rows, info) => path => path.endsWith("/devices/physical-devices")
    ? { result: rows, result_info: { count: rows.length, per_page: 32, cursor: "", total_count: null, ...info } }
    : undefined;
  assert.deepEqual(await collect(posture, input, lookup([{ id }])), await collect(posture, o));
  for (const read of [lookup([{ id }], { cursor: "more" }), lookup([{ id }], { cursor: undefined }), lookup([{ id }, { id }]),
    lookup([{ id: id.replace(/.$/, "9") }]), lookup([]), lookup([{ id }], { total_count: 2 })])
    await assert.rejects(collect(posture, input, read));
  await assert.rejects(collect(posture, { ...input, evaluationHistory: "incremental",
    evaluations: { ...input.evaluations, after: 10 } }, lookup([{ id }])));
});

test("DNS validates account and zone twice and generates equivalent aliases", async () => {
  const o = opts(dns), zone = { id: o.zoneId, account: { id: o.accountId }, name: "example.org" };
  const { name, type, value } = o.desired[0];
  const input = { ...o, zoneId: { name: "EXAMPLE.org." }, desired: { generateAliases: true, rows: [{ name, type, value }] } };
  Object.assign(o.desired[0], { owner: "owner1", target: "target1" });
  const lookup = rows => (path, q) => {
    if (path !== "/client/v4/zones") return;
    assert.equal(q["account.id"], o.accountId);
    assert.equal(q.name, zone.name);
    return page(rows);
  };
  assert.deepEqual(await collect(dns, input, lookup([zone])), await collect(dns, o));
  for (const rows of [[], [zone, zone], [{ ...zone, account: {} }], [{ ...zone, name: "elsewhere" }]])
    await assert.rejects(collect(dns, input, lookup(rows)));
});

test("Receipts join only by supplied history IDs and unresolved evidence stays partial", async () => {
  const o = opts(alerts);
  o.links[0].attempt = o.receipts.rows[0].attempt = "attempt1";
  const input = structuredClone(o);
  input.useHistoryIds = true;
  delete input.links[0].attempt;
  delete input.receipts.rows[0].attempt;
  input.receipts.rows[0].historyId = input.links[0].historyId;
  assert.deepEqual(await collect(alerts, input), await collect(alerts, o));
  input.receipts.rows[0].historyId = input.policyId;
  assert.equal((await collect(alerts, input)).answer.decision, "inconclusive");
  await assert.rejects(collect(alerts, { ...input, useHistoryIds: undefined }));
});

test("Latest Worker version is pinned before independent approval checks", async () => {
  const o = opts(worker), input = { ...o, versionId: "latest" };
  const lookup = items => (path, q) => {
    if (!path.endsWith("/scripts/orders-stage/versions")) return;
    assert.deepEqual(q, { page: "1", per_page: "1" });
    return { result: { items } };
  };
  const row = { id: o.versionId };
  assert.deepEqual(await collect(worker, input, lookup([row])), await collect(worker, o));
  for (const rows of [[], [row, row], [{ id: "../unsafe" }]]) await assert.rejects(collect(worker, input, lookup(rows)));
});

test("Worker latest rejects contradictory pagination before reading the version or its targets", async () => {
  const o = opts(worker);
  const read = (patch, requests = []) => collect(worker, { ...o, versionId: "latest" }, path => {
    requests.push(path);
    if (!path.endsWith("/versions")) return;
    return { result: { items: [{ id: o.versionId }] },
      result_info: { page: 1, count: 1, per_page: 1, total_count: 3, total_pages: 3, ...patch } };
  });
  assert.deepEqual(await read({}), await collect(worker, o));
  for (const patch of [{ total_count: 0, total_pages: 0 }, { total_count: 2 }, { total_pages: 1 },
    { total_count: "3" }, { total_pages: 1.5 }, { cursor: "unexpected" }]) {
    const requests = [];
    await assert.rejects(read(patch, requests), /Invalid or incomplete Cloudflare evidence/);
    assert.equal(requests.length, 1);
  }
});
