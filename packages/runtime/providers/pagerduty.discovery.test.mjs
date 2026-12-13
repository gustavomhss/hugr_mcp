import test from "node:test";
import assert from "node:assert/strict";
import { collectors } from "./pagerduty.mjs";
import { examples } from "./pagerduty.examples.mjs";
import { histories } from "./pagerduty.history.examples.mjs";

const health = "pagerduty/incident_health_snapshot";
const context = "pagerduty/incident_context";
const grouping = "pagerduty/alert_grouping_diagnosis";
const oncall = "pagerduty/oncall_program_health_audit";
const discovery = {
  [health]: { serviceId: { fromIncident: true } },
  [context]: { serviceId: { fromIncident: true } },
  [grouping]: { serviceId: { fromIncident: "PINC1" } },
  [oncall]: { scheduleIds: "for_team" },
};

async function run(id, { example = examples[id], patch = discovery[id], edit, calls = [], history } = {}) {
  const collector = collectors[id];
  const options = collector.config.parse({ ...example.options, ...patch });
  assert.deepEqual(collector.scope(options), collector.scope(example.options));
  const source = await collector.collect(options, {
    now: example.now, history,
    async get(path, query) {
      calls.push({ path, query });
      let body;
      if (path === "/schedules") {
        body = { schedules: [{ id: "PSCHED" }], limit: 25, offset: 0, more: false };
      } else {
        const fixture = id === grouping && path === "/incidents/PINC1" ? examples[health] : example;
        const result = await fixture.mock({ path: path === "/schedules/PSECOND" ? "/schedules/PSCHED" : path, query });
        body = structuredClone(result.body);
        if (path === "/schedules/PSECOND") body.schedule.id = "PSECOND";
      }
      edit?.(body, query, path);
      return { body };
    },
  });
  const analyzer = await import("@hugr/" + id.replace("/", "/decision/"));
  const answer = analyzer.answer.parse(analyzer.analyze(analyzer.input.parse(example.query), analyzer.source.parse(source)));
  assert.doesNotMatch(JSON.stringify({ source, answer }), /PSCHED|PSECOND|PINC|PSERVICE|PTEAM|PUSER|PBIZ|PPOL/);
  return { source, answer };
}

for (const id of Object.keys(discovery)) {
  test(id + " discovers the same selection and preserves explicit requests", async () => {
    const explicit = [], calls = [];
    const expected = await run(id, { patch: {}, calls: explicit });
    assert.deepEqual(await run(id, { calls }), expected);
    if (id === grouping) assert.deepEqual(calls.shift(), { path: "/incidents/PINC1", query: undefined });
    if (id === oncall) assert.deepEqual(calls.splice(1, 1), [
      { path: "/schedules", query: { "team_ids[]": ["PTEAM"], offset: "0", limit: "25" } },
    ]);
    assert.deepEqual(calls, explicit);
    assert.throws(() => collectors[id].config.parse({ ...examples[id].options,
      [id === oncall ? "scheduleIds" : "serviceId"]: { fromIncident: true, other: "POTHER" } }));
  });
}

test("incident selectors reject wrong identities or invalid service paths before follow-up", async () => {
  for (const id of [grouping, health, context]) {
    for (const mutate of [
      r => { r.id = "OTHER"; }, r => { r.service.id = "../other"; }, r => { delete r.service; },
    ]) {
      const calls = [];
      await assert.rejects(run(id, { calls, edit: b => mutate(b.incident) }));
      assert.equal(calls.length, 1);
    }
  }
  await assert.rejects(run(grouping, { edit: b => { if (b.incidents) b.incidents[0].service.id = "OTHER"; } }));
  await assert.rejects(run(context, { edit: b => { if (b.service) b.service.id = "OTHER"; } }));
});

test("remembered impacts and policy records cannot follow an incident to a different service", async () => {
  for (const id of [health, context]) {
    const { first, second } = histories[id];
    const key = collectors[id].historyKey;
    assert.notDeepEqual(key(first.options), key({ ...first.options, ...discovery[id] }));
    let previous;
    await run(id, { example: first, history: { save(value) { previous = { at: first.now, value }; } } });
    assert.equal(previous.value.serviceId, "PSERVICE");
    const history = { previous, save() {} };
    const warm = await run(id, { example: second, history });
    assert.equal(warm.answer.coverage, "partial");
    const calls = [];
    await assert.rejects(run(id, { example: second, history, calls,
      edit: b => { b.incident.service.id = "OTHER"; } }));
    assert.equal(calls.length, 1);
  }
});

test("team schedule pages preserve the filter and sort before rendering", async () => {
  const calls = [];
  const found = await run(oncall, { calls, edit(b, query) {
    if (!b.schedules) return;
    assert.deepEqual(query["team_ids[]"], ["PTEAM"]);
    const offset = Number(query.offset);
    Object.assign(b, { offset, limit: 1, total: 2, more: !offset,
      schedules: [{ id: offset ? "PSCHED" : "PSECOND", teams: [{ id: "PTEAM" }] }] });
  } });
  assert.deepEqual(calls.map(c => c.path), [
    "/teams/PTEAM/members", "/schedules", "/schedules", "/schedules/PSCHED", "/schedules/PSECOND",
  ]);
  assert.deepEqual(found, await run(oncall, { patch: { scheduleIds: ["PSCHED", "PSECOND"] } }));
});

test("team discovery rejects empty, ambiguous, truncated, oversized and foreign schedules", async () => {
  for (const change of [
    b => { b.schedules = []; }, b => { b.schedules.push(b.schedules[0]); },
    b => { b.more = true; }, b => { delete b.more; }, b => { b.total = 2; }, b => { b.offset = 1; },
    b => { b.schedules = Array.from({ length: 13 }, (_, i) => ({ id: "P" + i })); },
    b => { b.schedules[0].id = "../other"; }, b => { b.schedules[0].teams = [{ id: "OTHER" }]; },
  ]) {
    const calls = [];
    await assert.rejects(run(oncall, { calls, edit: b => { if (b.schedules) change(b); } }));
    assert.equal(calls.length, 2);
  }
  await assert.rejects(run(oncall, { edit: b => { if (b.schedule) b.schedule.teams = []; } }));
  await assert.rejects(run(oncall, { edit: b => { if (b.schedule) b.schedule.id = "OTHER"; } }));
});
