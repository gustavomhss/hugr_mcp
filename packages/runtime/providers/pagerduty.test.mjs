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

test("an incident straddling a revision is classified once from both periods' valid reviews", async () => {
  const { versions, reviews } = examples[grouping].options;
  const collect = patch => run(grouping, { cohortComplete: true, ...patch }, b => {
    if (b.incidents) b.incidents.length = 1;
    if (b.alerts) b.alerts[1].created_at = new Date(versions[1].start * 1000).toISOString();
  });
  const result = await collect({});
  assert.equal(result.status, "compared");
  for (const period of [result.before, result.after]) {
    assert.equal(period.alertCount, 1);
    assert.equal(period.groupCount, 0);
    assert.deepEqual(period.homogeneous, []);
  }
  assert.deepEqual(result.crossPeriod, { groupCount: 1, mixed: ["group1"], homogeneous: [], unresolved: [] });
  const same = { alertId: "PA2", problem: "db" };
  assert.deepEqual((await collect({ reviews: [reviews[0], same] })).crossPeriod.homogeneous, ["group1"]);
  const conflict = await collect({ reviews: [...reviews, same] });
  assert.equal(conflict.status, "partial");
  assert.deepEqual(conflict.crossPeriod.unresolved, ["group1"]);
  assert.deepEqual(conflict.after.conflictingReviews, ["alert2"]);
  assert.deepEqual((await collect({ reviews: [reviews[0]] })).crossPeriod.unresolved, ["group1"]);
});

test("recovery at the cutoff survives a later observed impact without inventing relapse time", async () => {
  const { now, options } = examples[health];
  const cutoff = now - 600;
  const intervals = options.intervals.slice(0, 2).map(r => ({ ...r, end: Math.min(r.end, cutoff) }));
  // The example opens one hour before collection. Move opening and intervals five minutes forward.
  for (const r of intervals) { r.start += 300; r.end += 300; }
  const observe = (status, historyComplete = true) => run(health, { cutoff: now - 300, intervals, historyComplete }, b => {
    if (b.incident) b.incident.created_at = new Date(intervals[0].start * 1000).toISOString();
    if (b.services) b.services = status ? [{ id: "PBIZ1", type: "business_service", status }] : [];
  });
  const result = await observe("impacted");
  assert.equal(result.cutoff, now - 300);
  const [row] = result.services;
  assert.equal(row.decision, "stable");
  assert.equal(row.continuousSeconds, 2400);
  assert.deepEqual(row.relapseTimes, []);
  assert.deepEqual(row.impactIntervals, [{ start: now - 3300, end: now - 2700 }]);
  assert.deepEqual(row.currentImpact, { observedAt: now, status: "impacted", diverges: true, relapseAt: null });
  assert.equal((await observe("not_impacted")).services[0].currentImpact.diverges, false);
  assert.equal((await observe("impacted", false)).services[0].currentImpact.diverges, null);
  assert.deepEqual((await observe(null)).services[0].currentImpact,
    { observedAt: now, status: "unobserved", diverges: null, relapseAt: null });
});

test("impact intervals merge adjacent observations and exclude conflicts, unknown spans and gaps", async () => {
  const { now } = examples[health];
  const row = (start, end, state = "impacted") => ({ serviceId: "PBIZ1", start: now + start, end: now + end, state });
  const result = await run(health, { intervals: [
    row(-100, -60), row(-60, -20), row(-50, -40, "operational"), row(-40, -30, "unknown"), row(-10, 0),
  ] });
  assert.deepEqual(result.services[0].impactIntervals, [
    { start: now - 100, end: now - 50 }, { start: now - 30, end: now - 20 }, { start: now - 10, end: now },
  ]);
});

test("policy and team divergence durations count gaps and capture boundaries separately", async () => {
  const a = await import("@hugr/pagerduty/decision/incident_context");
  const incident = { incidentId: "I", openedAt: 0, serviceId: "S", policy: "P", teams: ["T"] };
  const versions = [
    { serviceId: "S", versionId: "v1", start: 0, end: 1200, policy: "X", teams: ["T"] },
    { serviceId: "S", versionId: "v2", start: 1800, end: null, policy: "P", teams: null },
  ];
  const read = () => a.answer.parse(a.analyze({ incidentId: "I" }, a.source.parse({
    account: "a", incident, capturedAt: 3600, historyComplete: false, versions,
  })));
  assert.deepEqual(read().summary, {
    policy: { differentSeconds: 1200, unknownSeconds: 600, atCapture: "match" },
    teams: { differentSeconds: 0, unknownSeconds: 2400, atCapture: "unknown" },
  });
  versions[1].end = 3600;
  assert.deepEqual(read().summary.policy, { differentSeconds: 1200, unknownSeconds: 600, atCapture: "unknown" });
  versions.push({ ...versions[0], versionId: "v3", start: 600, end: 1200 });
  assert.equal(read().summary.policy.unknownSeconds, 1200);
  const current = { policy: "X", teams: ["T"] };
  const point = a.source.parse({ mode: "current_context", incidentId: "I", openedAt: 0, capturedAt: 3600,
    incident: current, service: { ...current, policy: "P" } });
  assert.deepEqual(a.analyze({ incidentId: "I" }, point).summary.policy,
    { differentSeconds: 0, unknownSeconds: 3600, atCapture: "different" });
});

test("complete on-call shares survive a zero median while partial and empty totals stay unknown", async () => {
  const a = await import("@hugr/pagerduty/decision/oncall_program_health_audit");
  const window = { team: "s", start: 0, end: 600 };
  const members = [..."abcde"].map(member => ({ member, shiftsComplete: true }));
  const shifts = [
    { shift: "x", member: "d", start: 0, end: 60 },
    { shift: "y", member: "e", start: 0, end: 540 },
    { shift: "z", member: "e", start: 10, end: 300 },
  ];
  const read = patch => a.answer.parse(a.analyze({ ...window, multiplier: 2 }, a.source.parse({
    ...window, members, shifts, substitutions: [], rosterComplete: true, substitutionsComplete: true, ...patch,
  })));
  const result = read();
  assert.equal(result.status, "zero_median");
  assert.deepEqual(result.members.map(r => r.sharePercent), [0, 0, 0, 10, 90]);
  assert(result.members.every(r => r.above === null));
  for (const patch of [{ shifts: [] }, { rosterComplete: false }, { substitutionsComplete: false }]) {
    assert(read(patch).members.every(r => r.sharePercent === null));
  }
  members[0].shiftsComplete = false;
  assert(read().members.every(r => r.sharePercent === null));
});
