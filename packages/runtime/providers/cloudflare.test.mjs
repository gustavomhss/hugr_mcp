import { test } from "node:test";
import assert from "node:assert/strict";
import { examples } from "./cloudflare.examples.mjs";
import { collectors } from "./cloudflare.mjs";

const audit = "account_security_investigation", fleet = "connectivity_investigation";
const posture = "device_posture_triage", dns = "dns_incident_triage";
const alerts = "sre_alert_investigation", worker = "worker_dependency_diagnosis";

async function collect(name, edit = () => {}, configure = () => {}) {
  const id = "cloudflare/" + name;
  const { mock, now, options, query } = examples[id];
  const c = collectors[id], raw = structuredClone(options);
  configure(raw);
  const host = c.config.parse(raw);
  assert.deepEqual({ ...query, ...c.scope(host, now) }, query);
  const data = await c.collect(host, { now, async get(path, query) {
    const response = await mock({ path, query });
    edit(response.body, path, query);
    return response;
  } });
  const decision = await import("@hugr/cloudflare/decision/" + name);
  assert.doesNotMatch(JSON.stringify(data), /[a-f0-9]{32}|@|example\.org|192\.0\.2|f174e90a|orders-stage|CACHE|SECRET/);
  return decision.answer.parse(decision.analyze(decision.input.parse(query), decision.source.parse(data)));
}

test("Audit maps a member through actor history and checks account identity", async () => {
  assert.equal((await collect(audit)).events[0].state, "supported");
  assert.equal((await collect(audit, b => { b.result[0].actor.context = "api_token"; })).events[0].state, "unknown_actor");
  await assert.rejects(collect(audit, b => { b.result[0].account.id = "e".repeat(32); }));
});

test("Audit accepts the schema count and numeric example only for the exact page length", async () => {
  for (const count of ["1", 1])
    assert.equal((await collect(audit, b => { b.result_info.count = count; })).events.length, 1);
  for (const count of ["01", "1.0", " 1", "2", 2, true, null, undefined])
    await assert.rejects(collect(audit, b => { b.result_info.count = count; }));
});

test("Audit follows cursors and rejects cycles", async () => {
  const data = await collect(audit, (b, path, query) => {
    if (!query.cursor) b.result_info.cursor = "next";
    else b.result[0].id = "b".repeat(32);
  });
  assert.equal(data.events.length, 2);
  await assert.rejects(collect(audit, b => { b.result_info = { count: 0, cursor: "repeat" }; b.result = []; }));
});

test("Fleet compares only the requested status buckets and scopes WARP events", async () => {
  const data = await collect(fleet);
  assert.equal(data.decision, "one_site_observed");
  assert.deepEqual(data.sites[0].eventIds, ["change1"]);
  const unknown = await collect(fleet, b => b.result.over_time?.status.pop());
  assert.equal(unknown.decision, "inconclusive");
  await assert.rejects(collect(fleet, b => { if (b.result_info) b.result[0].account_tag = "b".repeat(32); }));
});

test("Posture requires verified rule and physical device identity for evaluation history", async () => {
  assert.equal((await collect(posture)).decision, "regressions_observed");
  for (const segment of ["physical-devices", "posture"]) {
    await assert.rejects(collect(posture, (b, path) => { if (path.includes(segment)) b.result.id = "other"; }));
  }
  const incomplete = await collect(posture, undefined, o => { o.evaluations.coverage = "partial"; });
  assert.equal(incomplete.devices[0].status, "partial_history");
});

test("DNS compares planned owner and type with alias-only targets", async () => {
  const data = await collect(dns, (b, path, query) => {
    if (b.result_info) assert.equal(query["name.exact"], "www.example.org");
  });
  assert.equal(data.decision, "difference");
  assert.deepEqual(data.sets[0].missing, ["new"]);
  assert.deepEqual(data.sets[0].extra, ["_extra2"]);
  const matched = await collect(dns, b => {
    if (b.result_info) Object.assign(b.result[0], { content: "2001:db8::1", type: "AAAA" });
  }, o => Object.assign(o.desired[0], { type: "AAAA", value: "2001:db8:0:0:0:0:0:1" }));
  assert.equal(matched.decision, "matches");
  await assert.rejects(collect(dns, b => { if (!b.result_info) b.result.account.id = "wrong"; }));
  await assert.rejects(collect(dns, b => { if (b.result_info) b.result[0].name = "other.example.org"; }));
});

test("Alert receipts link only to the configured sent record and destination", async () => {
  const data = await collect(alerts);
  assert.equal(data.decision, "all_confirmed");
  assert.equal(data.traces[0].confirmations[0].latencySeconds, 115);
  const incomplete = await collect(alerts, b => { b.result[0].mechanism = "other@example.org"; });
  assert.equal(incomplete.decision, "inconclusive");
  assert.equal(incomplete.confirmedDestinations, 0);
  const noReceipt = await collect(alerts, undefined, o => { o.receipts.rows = []; });
  assert.equal(noReceipt.decision, "unconfirmed");
});

test("Worker ignores unrelated bindings and validates both backing resource types", async () => {
  const data = await collect(worker, b => b.result.resources?.bindings.push({ type: "plain_text", text: "SECRET" }));
  assert.equal(data.decision, "verified");
  assert.equal(data.bindings.length, 2);
  for (const segment of ["/versions/", "/d1/", "/kv/"]) {
    await assert.rejects(collect(worker, (b, path) => { if (path.includes(segment)) b.result = {}; }));
  }
  await assert.rejects(collect(worker, undefined, o => { o.script = "../x"; }));
});

test("All list projections reject missing or inconsistent pagination metadata", async () => {
  for (const name of [dns, alerts, fleet, audit]) {
    await assert.rejects(collect(name, b => { delete b.result_info; }));
    await assert.rejects(collect(name, b => { if (b.result_info) b.result_info.count = 0; }));
  }
});

test("Fail closed for provider failures and unauthorized account path inputs", async () => {
  for (const name of [dns, alerts, fleet, audit, posture, worker]) {
    await assert.rejects(collect(name, b => { b.success = false; }));
    await assert.rejects(collect(name, undefined, o => { o.accountId = "../elsewhere"; }));
    await assert.rejects(collect(name, () => { throw Error("timeout"); }), /timeout/);
  }
});

test("WARP configuration changes bind both sides to the selected account", async () => {
  const change = (patch = {}) => b => {
    if (!b.result_info) return;
    const { account_tag, device_id, timestamp } = b.result[0];
    b.result[0] = { device_id, timestamp, from: { account_tag }, to: { account_tag }, ...patch };
  };
  assert.deepEqual((await collect(fleet, change())).sites[0].eventIds, ["change1"]);
  for (const patch of [{ from: {} }, { to: { account_tag: "e".repeat(32) } }, { toggle: "on" }])
    await assert.rejects(collect(fleet, change(patch)));
});

test("Notification history joins exact compact schema IDs and hyphenated example IDs", async () => {
  const { policyId, links } = examples["cloudflare/" + alerts].options;
  const uuid = value => value.replace(/^(.{8})(.{4})(.{4})(.{4})(.+)$/, "$1-$2-$3-$4-$5");
  assert.match(policyId, /^[a-f0-9]{32}$/);
  assert.match(links[0].historyId, /^[a-f0-9]{32}$/);
  const response = b => Object.assign(b.result[0], { id: uuid(links[0].historyId), policy_id: uuid(policyId) });
  const data = await collect(alerts, response, o => {
    o.policyId = uuid(policyId);
    o.links[0].historyId = uuid(links[0].historyId);
  });
  assert.equal(data.decision, "all_confirmed");
  assert.equal((await collect(alerts, response)).decision, "inconclusive");
});
