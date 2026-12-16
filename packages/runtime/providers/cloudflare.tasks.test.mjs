import assert from "node:assert/strict";
import test from "node:test";
import { tasks } from "./cloudflare.tasks.mjs";
import { collectors } from "./cloudflare.mjs";

const [audit, fleet, posture, dns, alerts, worker] = Object.keys(tasks).sort();
const options = id => structuredClone(tasks[id].options);
const invalid = (id, patch) => assert.equal(collectors[id].config.safeParse({ ...options(id), ...patch }).success, false);

async function run(id, change = () => {}, edit = () => {}) {
  const { now, query, mock } = tasks[id], collector = collectors[id];
  const raw = options(id);
  change(raw);
  const o = collector.config.parse(raw);
  const data = await collector.collect(o, { now, async get(path, query) {
    const response = await mock({ path, query });
    edit(response.body, path, query);
    return response;
  } });
  assert.deepEqual({ ...query, ...collector.scope(o, now, data) }, query);
  assert.doesNotMatch(JSON.stringify(data), /[a-f0-9]{32}|@|example\.org|192\.0\.2|f174e90a|orders-stage|CACHE/);
  const d = await import("@hugr/cloudflare/decision/" + id.split("/")[1]);
  return d.answer.parse(d.analyze(d.input.parse(query), d.source.parse(data)));
}

test("Relative audit binds the startup window and excludes its end without inventing membership", async () => {
  invalid(audit, { lastSeconds: 0 });
  invalid(audit, { lastSeconds: 86401 });
  invalid(audit, { end: 1700000000 });
  invalid(audit, { history: { start: 1699999400, end: 1700000000, coverage: "complete", links: [] } });
  const a = await run(audit, undefined, (b, path, q) => {
    assert.deepEqual(q, { since: "2023-11-14T22:03:19.000Z", before: "2023-11-14T22:13:20.000Z", limit: "50" });
    b.result[1].action = { time: q.before };
  });
  assert.deepEqual(a.events.map(e => e.state), ["incomplete"]);
  assert.equal(a.historyComplete, false);
});

test("Relative DEX uses closed buckets only and missing observations stay uncertain", async () => {
  invalid(fleet, { minutesApart: 1441 });
  invalid(fleet, { minutesApart: 0 });
  invalid(fleet, { start: 1699999500 });
  const a = await run(fleet, undefined, (b, path, q) => {
    if (!b.result.over_time) return;
    assert.deepEqual(q, { from: "2023-11-14T22:05:00.000Z", to: "2023-11-14T22:08:00.000Z", interval: "minute" });
    b.result.over_time.status.pop();
  });
  assert.equal(a.sites[0].last, "missing");
  assert.equal(a.sites[0].connectedBefore, 1);
  assert.equal(a.sites[0].connectedAfter, null);
  assert.equal(a.sites[0].connectedChange, null);
  assert.equal(a.sites[0].leftSample, null);
  assert.equal(a.sites[0].minutes.netDisconnected, null);
  assert.equal(a.sites[0].minutes.missingMinutes, 2);
  assert.equal(a.decision, "inconclusive");
});

test("A shared evaluation version must be independently specified and scoped to the selected rule", async () => {
  const { evaluations } = options(posture);
  invalid(posture, { evaluations: { ...evaluations, ruleId: evaluations.rows[0].deviceId } });
  evaluations.rows[0].version = "other";
  invalid(posture, { evaluations });
  const a = await run(posture, o => { o.evaluations.coverage = "partial"; });
  assert.equal(a.devices[0].status, "partial_history");
  assert.equal(a.decision, "inconclusive");
});

test("Relative DNS owners expand beneath the verified zone, including its apex", async () => {
  const { relative } = options(dns).desired;
  for (const name of ["www.other.org.", "../wrong", ""]) {
    invalid(dns, { desired: { relative: [{ ...relative[0], name }] } });
  }
  const a = await run(dns, o => { o.desired.relative[0].name = "@"; }, (b, path, q) => {
    if (!path.endsWith("/dns_records")) return;
    assert.equal(q["name.exact"], "example.org");
    b.result[0].name = "example.org";
  });
  assert.equal(a.decision, "difference");
  await assert.rejects(run(dns, undefined, (b, path) => {
    if (path.endsWith("/dns_records")) b.result[0].name = "www.other.org";
  }));
});

test("Unavailable receipts preserve attempts only for exact, unique send IDs", async () => {
  const { triggers } = options(alerts);
  triggers.rows[0].historyIds.push(triggers.rows[0].historyIds[0]);
  invalid(alerts, { triggers });
  invalid(alerts, { links: [] });
  const a = await run(alerts, o => { o.triggers.rows[0].historyIds = [o.policyId]; });
  assert.equal(a.traces[0].stage, "triggered");
  assert.deepEqual(a.issues, ["partial_attempts", "partial_receipts"]);
  assert.equal(a.confirmedDestinations, 0);
});

test("Worker identity checks cannot authorize a version and still reject mismatched resources", async () => {
  for (const approvalsComplete of [false, true]) invalid(worker, { approvalsComplete });
  const a = await run(worker);
  assert.equal(a.decision, "inconclusive");
  assert.ok(a.bindings.every(b => b.expected === null && b.mapping === "unknown" && b.identity === "verified"));
  await assert.rejects(run(worker, undefined, (b, path) => {
    if (path.includes("/d1/")) b.result.uuid = "other";
  }));
});
