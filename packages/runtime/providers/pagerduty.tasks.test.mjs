import test from "node:test";
import assert from "node:assert/strict";
import { collectors } from "./pagerduty.mjs";
import { examples } from "./pagerduty.examples.mjs";
import { tasks } from "./pagerduty.tasks.mjs";

const health = "pagerduty/incident_health_snapshot";
const context = "pagerduty/incident_context";
const grouping = "pagerduty/alert_grouping_diagnosis";
const oncall = "pagerduty/oncall_program_health_audit";

async function run(id, edit = () => {}) {
  const { options, query, mock, now } = tasks[id], c = collectors[id];
  const host = c.config.parse(options);
  const data = await c.collect(host, { now, async get(path, params) {
    const body = structuredClone((await mock({ path, query: params })).body);
    edit(body, params);
    return { body };
  } });
  assert.deepEqual({ ...query, ...c.scope(host, now, data) }, query);
  const a = await import("@hugr/" + id.replace("/", "/decision/"));
  const input = a.snapshotFor?.(data)?.input ?? a.input;
  const answer = a.answer.parse(a.analyze(input.parse(query), a.source.parse(data)));
  assert.doesNotMatch(JSON.stringify({ data, answer }), /PSCHED|PINC|PSERVICE|PTEAM|PUSER|PBIZ|PPOL|PA[1-3]/);
  return answer;
}

test("current-only modes cannot claim history, ingest a ledger or silently replace missing options", () => {
  for (const id of [health, context, grouping]) {
    const c = collectors[id], { mode, ...selection } = tasks[id].options;
    assert.throws(() => c.config.parse(selection));
    assert.throws(() => c.config.parse({ ...examples[id].options, mode }));
    for (const field of c.evidenceFields) {
      assert.throws(() => c.config.parse({ ...tasks[id].options, [field]: examples[id].options[field] }));
      const full = { ...examples[id].options };
      delete full[field];
      assert.throws(() => c.config.parse(full));
    }
  }
});

test("no visible impacts is a point observation even if the incident has resolved", async () => {
  const result = await run(health, b => {
    if (b.incident) b.incident.status = "resolved";
    if (b.services) b.services = [];
  });
  assert.deepEqual(result, { coverage: "partial", services: [], currentImpacts: {
    openedAt: 1699996400, observedAt: 1700000000, count: 0, serviceIds: [], recovery: "unknown",
  } });
  await assert.rejects(run(health, b => { if (b.services) b.next_cursor = "more"; }));
  await assert.rejects(run(health, b => { if (b.services) b.services[0].status = "operational"; }));
});

test("business impact counts only impacted rows on a complete, consistent cursor page", async () => {
  const editPage = edit => run(health, b => { if (b.services) edit(b); });
  const result = await editPage(b => { b.services[0].status = "not_impacted"; });
  assert.equal(result.currentImpacts.count, 0);
  assert.equal(result.currentImpacts.recovery, "unknown");
  await assert.rejects(editPage(b => { delete b.limit; }));
  await assert.rejects(editPage(b => { b.services.push({ ...b.services[0], status: "not_impacted" }); }));
  await assert.rejects(editPage(b => { b.limit = 1; b.services.push({ ...b.services[0], id: "PBIZ3" }); }));
});

test("a missing reference cannot prove current alignment and present values never populate opening", async () => {
  const result = await run(context, b => { if (b.incident) delete b.incident.teams; });
  assert.equal(result.current.teamsVsIncident, "unknown");
  assert.equal(result.current.policyVsIncident, "different");
  assert.equal(result.opening, null);
  assert.deepEqual(result.subsequent, []);
  await assert.rejects(run(context, b => { if (b.incident) b.incident.teams.push({ id: "PTEAM" }); }));
  await assert.rejects(run(context, b => { if (b.service) b.service.id = "OTHER"; }));
});

test("observed groups use the exact window and current parent without inferring problem labels", async () => {
  const answer = await run(grouping, (b, q) => {
    if (b.incidents) {
      assert.deepEqual(q["service_ids[]"], ["PSERVICE"]);
      assert.equal(q.since, "2023-11-14T21:13:20.000Z");
      assert.equal(q.until, "2023-11-14T22:13:20.000Z");
    }
    if (b.alerts?.length === 1) b.alerts[0].created_at = "2023-11-14T22:13:20.000Z";
  });
  assert.deepEqual(answer, { status: "partial", before: null, after: null, observed: {
    incidentsSince: 1699996400, alertCount: 2, groupCount: 1, mixing: "unknown",
    groups: [{ group: "group1", alertCount: 2, firstAt: 1699996400, lastAt: 1699996405 }],
  } });
  await assert.rejects(run(grouping, b => { if (b.alerts) b.alerts[0].incident.id = "OTHER"; }));
  await assert.rejects(run(grouping, b => { if (b.alerts) b.alerts[0].service.id = "OTHER"; }));
});

test("rolling schedule scope ends before the partial minute and rejects mixed or invalid windows", async () => {
  const c = collectors[oncall], { options } = tasks[oncall];
  for (const patch of [{ start: 1 }, { end: 2 }, { trailingMinutes: 0 }, { trailingMinutes: 44641 }])
    assert.throws(() => c.config.parse({ ...options, ...patch }));
  await assert.rejects(c.collect(c.config.parse(options), { now: 60, get: assert.fail }), /too small/i);
  const result = await run(oncall, (b, q) => {
    if (b.schedules) assert.deepEqual(q["team_ids[]"], ["PTEAM"]);
    if (b.schedule) assert.deepEqual(q, { since: "2023-11-14T18:13:00.000Z", until: "2023-11-14T22:13:00.000Z", overflow: "false" });
  });
  assert.equal(result.medianMinutes, 30);
  assert.deepEqual(result.members.filter(r => r.above).map(r => r.member), ["member5"]);
});
