import test from "node:test";
import assert from "node:assert/strict";
import { collectors } from "./pagerduty.mjs";
import { examples } from "./pagerduty.examples.mjs";

const health = "pagerduty/incident_health_snapshot";
const context = "pagerduty/incident_context";
const grouping = "pagerduty/alert_grouping_diagnosis";
const oncall = "pagerduty/oncall_program_health_audit";

async function run(id, patch = {}, edit = () => {}) {
  const e = examples[id], c = collectors[id];
  const options = c.config.parse({ ...e.options, ...patch });
  const data = await c.collect(options, {
    now: e.now,
    async get(path, query) {
      const { body } = await e.mock({ path, query });
      const copy = structuredClone(body);
      edit(copy, query, path);
      return { body: copy, headers: new Headers() };
    },
  });
  const a = await import("@hugr/" + id.replace("/", "/decision/"));
  const answer = a.answer.parse(a.analyze(a.input.parse(e.query), a.source.parse(data)));
  assert.doesNotMatch(JSON.stringify({ data, answer }), /PUSER|PSERVICE|PBIZ|PINC|PPOL|PA[1-3]|PTEAM|example.org/);
  for (const [key, value] of Object.entries(c.scope(options))) assert.equal(value, e.query[key]);
  return answer;
}

test("joins former and current impacted business services without inventing status durations", async () => {
  const result = await run(health);
  assert.deepEqual(result.services.map(r => r.decision), ["stable", "impacted"]);
  const missing = await run(health, { intervals: [], historyComplete: false });
  assert.equal(missing.coverage, "partial");
  assert.equal(missing.services[1].decision, "inconclusive");
});

test("impact cursor, missing service history identity and inconsistent incident are rejected", async () => {
  await assert.rejects(run(health, {}, b => { if (b.services) b.next_cursor = "pending"; }));
  await assert.rejects(run(health, { historicalServiceIds: [] }));
  await assert.rejects(run(health, {}, b => { if (b.incident) b.incident.id = "OTHER"; }));
});

test("checks current configuration and keeps opening snapshot independent", async () => {
  const result = await run(context, {}, b => { if (b.incident) b.incident.escalation_policy = { id: "PPOL2" }; });
  assert.equal(result.opening.policyVsIncident, "match");
  assert.equal(result.subsequent[0].policyVsPrevious, "different");
  const missing = await run(context, { current: null, previous: [] });
  assert.equal(missing.coverage, "partial");
  assert.equal(missing.opening.state, "gap");
  await assert.rejects(run(context, {}, b => { if (b.service) b.service.escalation_policy.id = "OTHER"; }));
  await assert.rejects(run(context, {}, b => { if (b.incident) b.incident.service.id = "OTHER"; }));
});

test("joins independent reviews over contiguous pages and preserves unknown cohort", async () => {
  const result = await run(grouping, {}, (b, q) => {
    if (!b.incidents) return;
    assert.deepEqual(q["service_ids[]"], ["PSERVICE"]);
    b.incidents = [b.incidents[Number(q.offset)]];
    b.limit = 1;
    b.total = 2;
    b.offset = Number(q.offset);
    b.more = b.offset === 0;
  });
  assert.equal(result.status, "partial");
  assert.deepEqual(result.before.mixed, ["group1"]);
  assert.deepEqual(result.after.unresolved, ["group2"]);
  assert.equal((await run(grouping, { cohortComplete: true })).status, "compared");
  assert.equal((await run(grouping, { cohortComplete: true }, b => { if (b.incidents) b.incidents = []; })).status, "empty");
});

test("rejects malformed paging, duplicates and unrelated alerts", async () => {
  for (const change of [
    b => { delete b.more; }, b => { b.offset = 3; }, b => { b.more = true; },
    b => { b.total = 20; }, b => { b.alerts.push(b.alerts[0]); },
    b => { b.alerts[0].incident.id = "OTHER"; }, b => { b.alerts[0].service.id = "OTHER"; },
    b => { b.alerts[0].created_at = "2023-02-30T00:00:00Z"; },
  ]) await assert.rejects(run(grouping, {}, b => { if (b.alerts) change(b); }));
});

test("uses anonymous current roster and final rendered shifts", async () => {
  const result = await run(oncall, {}, (b, q) => {
    if (b.members) b.members[0].user.summary = "private@example.org";
    if (b.schedule) assert.equal(Date.parse(q.until) - Date.parse(q.since), 240 * 60000);
  });
  assert.equal(result.status, "compared");
  assert.equal(result.medianMinutes, 30);
  assert.equal(result.members[4].above, true);
});

test("rejects untrusted paths, wrong team, non-roster assignees and fractional minutes", async () => {
  await assert.rejects(run(oncall, { teamId: "../teams" }));
  await assert.rejects(run(oncall, { scheduleIds: ["A","A"] }));
  await assert.rejects(run(oncall, {}, b => { if (b.schedule) b.schedule.teams = []; }));
  await assert.rejects(run(oncall, {}, b => { if (b.members) b.members.pop(); }));
  await assert.rejects(run(oncall, {}, b => {
    if (b.schedule) b.schedule.final_schedule.rendered_schedule_entries[0].start = "2023-11-14T18:13:01Z";
  }));
});

test("propagates provider errors without returning earlier observations", async () => {
  for (const failure of ["rate_limited", "timeout", "denied"]) {
    await assert.rejects(run(grouping, {}, b => { if (b.alerts) throw Error(failure); }), { message: failure });
  }
});
