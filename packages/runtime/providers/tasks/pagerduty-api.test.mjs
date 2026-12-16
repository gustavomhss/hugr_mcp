import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";
import { checkRequest } from "../../test/reviewed-operations.mjs";
import { collectBatch, preflight, replayBatch } from "../session.mjs";
import { collectors } from "./pagerduty.mjs";
import { tasks } from "./pagerduty.examples.mjs";

const now = 1700000000;
const iso = t => new Date(1000 * t).toISOString().replace(".000Z", "Z");
const env = { PAGERDUTY_API_TOKEN: "synthetic_private" };
const selection = (key, options) => ({ version: 1, sources: [
  { id: "pagerduty/" + key, connection: { region: "eu" }, options },
] });
const rehearsal = selection("workflow_finder", { rehearsalStream: {
  service: "SERVICE", integration: "INTEGRATION", workflow: "weekly", lookbackMinutes: 60,
  stepNames: ["run", "verify"], parameterKeys: ["seconds"],
} });
const shift = selection("escalation_resolver", {
  shift: "west", start: now - 3600, end: now - 600, deadlineMinutes: 15, coverage: "complete",
  assignmentHandoffs: [{ incident: "INC1", assignee: "USER1", transfer: "first" }],
});
const pair = selection("related_incident_audit", { relatedIncident: "A" });
const ref = (type, id) => ({ id, type: type + "_reference", summary: "synthetic_private" });
const step = (step, result, value) => ({
  step, result, criterion: "elapsed", version: "v1", parameters: [{ key: "seconds", value }],
});
const change = (at, result, value = 60) => ({
  id: "E" + at, type: "change_event", timestamp: iso(at), summary: "synthetic_private",
  services: [ref("service", "SERVICE")], integration: ref("inbound_integration", "INTEGRATION"),
  custom_details: { workflow: "weekly", steps: [step("run", result, 10), step("verify", result, value)] },
});
const changes = () => ({ change_events: [change(now - 1, "fail", "60"), change(now - 120, "fail"), change(now - 60, "pass")] });
const logs = () => ({
  offset: 0, total: 2, more: false, limit: 100, log_entries: [
    { id: "L1", type: "acknowledge_log_entry", incident: ref("incident", "INC1"),
      created_at: iso(now - 100), agent: ref("user", "USER1") },
    { id: "L2", type: "assign_log_entry", incident: ref("incident", "INC1"),
      created_at: iso(now - 1200), assignees: [ref("user", "USER1")] },
  ],
});
const relations = () => ({
  related_incidents: [{
    incident: { id: "B", created_at: iso(now - 500), title: "synthetic_private" },
    relationships: [{ type: "service_dependency" }, { type: "machine_learning_inferred",
      metadata: { user_feedback: { positive_feedback_count: 100 } } }],
  }],
});

async function result(batch) {
  const [tool] = batch.registry.values(), signal = new AbortController().signal;
  assert.equal((await tool.invoke({ incident: "other" }, signal)).isError, true);
  const response = await tool.invoke({}, signal);
  assert.ok(Buffer.byteLength(JSON.stringify(response.structuredContent)) <= 20000);
  assert.doesNotMatch(JSON.stringify(response), /synthetic_private|USER1|INC1|INTEGRATION|SERVICE/);
  return response.structuredContent.findings;
}

async function run(config, body, { at = now, key, query } = {}) {
  const calls = [];
  const batch = await collectBatch(config, {
    clock: () => at * 1000, env: { ...env, HUGR_MCP_HISTORY_KEY: key },
    async fetchImpl(url, init) {
      checkRequest(config.sources[0].id, url, init);
      calls.push([url.origin, url.pathname, Object.fromEntries(url.searchParams)]);
      return Response.json(body);
    },
  });
  const paths = {
    "pagerduty/escalation_resolver": "/incidents/INC1/log_entries",
    "pagerduty/workflow_finder": "/services/SERVICE/change_events",
    "pagerduty/related_incident_audit": "/incidents/A/related_incidents",
  };
  assert.deepEqual(calls, [["https://api.eu.pagerduty.com", paths[config.sources[0].id], query ?? {}]]);
  return result(batch);
}
async function rejects(config, fixture, edits) {
  for (const edit of edits) {
    const body = fixture();
    edit(body);
    await assert.rejects(run(config, body), { code: "invalid_observation" }, String(edit));
  }
}

test("PagerDuty explicit modes keep local replay offline and reject mixed sources before reads", async () => {
  for (const config of [rehearsal, shift, pair]) {
    const { id, options } = config.sources[0], local = tasks[id].options;
    const entry = collectors[id];
    assert.equal(entry.kindFor(entry.config.parse(local)), "local");
    const offline = await collectBatch({ version: 1, sources: [{ id, options: local }] },
      { env: {}, clock: () => now * 1000 });
    assert.equal((await result(offline)).kind, "local");
    await assert.rejects(preflight(config, { env: {} }), { code: "not_configured" });
    const mixed = structuredClone(config);
    mixed.sources[0].options = { ...options, journal: { account: "test", stream: "x" }, ...local };
    await assert.rejects(preflight(mixed, { env }), { code: "invalid_config" });
    for (const [status, code] of [[403, "access_denied"], [429, "rate_limited"]]) {
      await assert.rejects(collectBatch(config, { env, clock: () => now * 1000,
        fetchImpl: async () => new Response("synthetic_private", { status }) }), { code });
    }
  }
});

test("rehearsal order and typed criteria come from approved change reports", async () => {
  const { kind, answer } = await run(rehearsal, changes(), { query: {
    "integration_ids[]": "INTEGRATION", since: iso(now - 3600), until: iso(now), limit: "9", offset: "0", total: "true",
  } });
  assert.equal(kind, "hybrid");
  assert.deepEqual(answer.regressions, ["run"]);
  assert.deepEqual(answer.series[0].results, ["fail", "pass", "fail"]);
  assert.equal(answer.failureEpisodes[0].failedBeforePass, true);
  assert.equal(answer.comparison[1].state, "criterion_changed");
  assert.deepEqual(answer.comparison[1].changedParameters, ["seconds"]);
  await rejects(rehearsal, changes, [
    b => b.change_events = [], b => b.more = true, b => b.total = 4, b => b.offset = 1,
    b => b.change_events[0].services[0].id = "other", b => b.change_events[0].integration.id = "other",
    b => b.change_events[0].custom_details.workflow = "other", b => b.change_events[0].timestamp = iso(now + 1),
    b => b.change_events[0].timestamp = iso(now - 3601), b => b.change_events[0].timestamp = iso(now - 60),
    b => b.change_events[0].id = b.change_events[1].id, b => b.change_events[0].custom_details.steps = [],
    b => b.change_events[0].custom_details.steps[0].step = "unapproved",
    b => b.change_events[0].custom_details.steps[0].parameters[0].key = "unapproved",
    b => delete b.change_events[0].custom_details.steps[0].parameters,
    b => b.change_events = Array.from({ length: 9 }, (_, i) => change(now - i, "unknown")),
  ]);
});

test("single assignee acknowledgments allow late receipts and preserve missing coverage", async () => {
  const query = { since: iso(now - 3600), until: iso(now), offset: "0", limit: "100", total: "true", is_overview: "false" };
  const { kind, answer } = await run(shift, logs(), { query });
  assert.equal(kind, "hybrid");
  assert.deepEqual(answer.transfers, [{ transfer: "first", requestedAt: now - 1200, acknowledgedAt: now - 100,
    state: "acknowledged", ageSeconds: 1200, responseSeconds: 1100, lateSeconds: 200 }]);
  const missing = logs();
  missing.log_entries.shift();
  missing.total = 1;
  assert.deepEqual((await run(shift, missing, { query })).answer.openRequests, ["first"]);
  const partial = structuredClone(shift);
  partial.sources[0].options.coverage = "partial";
  const pending = (await run(partial, missing, { query })).answer;
  assert.equal(pending.transfers[0].state, "unknown");
  assert.equal(pending.overdueWindows.confirmed.seconds, 0);
  assert.equal(pending.overdueWindows.includingUnknown.seconds, 300);
  await rejects(shift, logs, [
    b => b.total++, b => b.offset++, b => delete b.more, b => b.more = true, b => b.log_entries[0].incident.id = "other",
    b => b.log_entries[0].id = "L2", b => b.log_entries[0].agent.id = "other", b => b.log_entries[1].assignees = [],
    b => b.log_entries[1].assignees.push(ref("user", "other")), b => b.log_entries[1].created_at = iso(now - 600),
    b => b.log_entries[0].created_at = iso(now - 1300), b => b.log_entries[0].created_at = iso(now - 1200),
    b => b.log_entries[0].created_at = iso(now + 1), b => b.log_entries[1].created_at = iso(now - 3601),
    b => b.log_entries[0].type = "delegate_log_entry",
    b => { b.total++; b.log_entries.push({ ...b.log_entries[1], id: "L3" }); },
  ]);
});

test("related reasons nominate at observation, independent votes remain unconfirmed", async () => {
  const { kind, answer } = await run(pair, relations());
  assert.equal(kind, "direct");
  assert.equal(answer.coverage, "partial");
  assert.deepEqual(answer.pending, [{ a: "A", b: "B", groups: ["machine_learning_inferred", "service_dependency"],
    since: now, ageSeconds: 0, reason: "incomplete_history", decisions: [] }]);
  const combined = structuredClone(pair);
  const queue = combined.sources[0].options.queue = {
    coverage: "complete", cutoff: now - 1, nominations: [{ a: "B", b: "A", at: now - 80, group: "ops" }],
    decisions: [{ a: "A", b: "B", at: now - 50, decision: "confirmed" }],
  };
  const merged = await run(combined, relations());
  assert.equal(merged.kind, "hybrid");
  assert.deepEqual(merged.answer.reviewed, []);
  assert.deepEqual(merged.answer.pending[0].decisions, ["confirmed"]);
  assert.equal(merged.answer.pending[0].ageSeconds, 80);
  queue.nominations[0].at = now - 501;
  await assert.rejects(run(combined, relations()), { code: "invalid_observation" });
  queue.nominations[0].a = "A";
  await assert.rejects(run(combined, relations()), { code: "invalid_config" });
  await rejects(pair, relations, [
    b => b.next_cursor = "next", b => b.more = true, b => b.related_incidents[0].incident.id = "A",
    b => b.related_incidents[0].incident.created_at = iso(now + 1), b => b.related_incidents.push(b.related_incidents[0]),
    b => b.related_incidents[0].relationships = [], b => b.related_incidents[0].relationships[0].type = "unknown",
    b => b.related_incidents = Array.from({ length: 21 }, (_, i) =>
      ({ ...b.related_incidents[0], incident: { id: "B" + i, created_at: iso(now - 1) } })),
  ]);
});

test("related history retains first nominations through a missing window and expires separately from replay", async t => {
  const root = await mkdtemp(join(tmpdir(), "pd-related-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const config = structuredClone(pair), key = randomBytes(32).toString("hex");
  config.sources[0].options.journal = { account: "shop", stream: "support" };
  await assert.rejects(preflight(config, { env }), { code: "history_required" });
  config.history = { directory: join(root, "private"), snapshotTtlSeconds: 10, maxAgeSeconds: 30 };
  await run(config, relations(), { key });
  const absent = await run(config, { related_incidents: [] }, { key, at: now + 5 });
  assert.equal(absent.answer.pending[0].ageSeconds, 5);
  const reader = at => replayBatch(config, { env: { HUGR_MCP_HISTORY_KEY: key }, clock: () => (now + at) * 1000 });
  assert.deepEqual(await result(await reader(6)), absent);
  await assert.rejects(reader(15), { code: "snapshot_expired" });
  assert.equal((await run(config, relations(), { key, at: now + 20 })).answer.pending[0].ageSeconds, 20);
  assert.equal((await run(config, relations(), { key, at: now + 51 })).answer.pending[0].ageSeconds, 0);
});

test("one oversized rehearsal comparison blocks the entire observation before publication", async () => {
  const config = structuredClone(rehearsal);
  const scope = config.sources[0].options.rehearsalStream;
  const names = (n, prefix) => Array.from({ length: n }, (_, i) => (prefix + i).padEnd(32, "x"));
  scope.stepNames = names(32, "step");
  scope.parameterKeys = names(10, "key");
  const change_events = [change(now - 1, "pass"), change(now, "fail")];
  for (const [i, event] of change_events.entries()) {
    const keys = scope.parameterKeys.slice(5 * i, 5 * i + 5);
    event.custom_details.steps = scope.stepNames.map(name => ({
      ...step(name, i ? "fail" : "pass", 0), parameters: keys.map(key => ({ key, value: true })),
    }));
  }
  const entry = collectors["pagerduty/workflow_finder"];
  const answer = await entry.collect(entry.config.parse(config.sources[0].options),
    { now, get: async () => ({ body: { change_events } }) });
  assert.ok(Buffer.byteLength(JSON.stringify(entry.answer.parse(answer))) > 20000);
  await assert.rejects(run(config, { change_events }), { code: "invalid_observation" });
});
