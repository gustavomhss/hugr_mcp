import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { collectBatch } from "../session.mjs";
import { collectors } from "./pagerduty.mjs";
import { tasks } from "./pagerduty.examples.mjs";

const sample = (key) => structuredClone(tasks["pagerduty/" + key].options);
const now = 1700000000;
const journal = { account: "acme", stream: "west" };

async function run(key, options, { get, history } = {}) {
  const id = "pagerduty/" + key;
  const entry = collectors[id];
  const io = { now, history };
  if (entry.kind !== "local") {
    io.get = async (path, query = {}) => get?.(path, query) ?? tasks[id].mock({ path, query });
  }
  return entry.answer.parse(await entry.collect(entry.config.parse(options), io));
}

test("deployment streams rank exact instants and only tie equal instants across offsets", async () => {
  const { deployments, ...o } = sample("deployment_rca");
  o.deploymentStreams = ["A", "B"].map(service => ({ service, integration: "DEP" + service, environment: o.environment }));
  const read = (fraction, offset = "21:13:19.900000000Z") => run("deployment_rca", o, {
    get(path) {
      if (!path.endsWith("/change_events")) return;
      const service = path.split("/")[2];
      const rows = service === "A"
        ? [["r100", "21:13:19.100Z"], ["r900", "21:13:19.900Z"], ["tie", offset]]
        : [["dependency", "21:13:19." + fraction + "Z"], ["older", "21:13:19.200Z"]];
      return { body: { change_events: rows.map(([id, time]) => ({
        id, type: "change_event", timestamp: "2023-11-14T" + time,
        services: [{ id: service }], integration: { id: "DEP" + service },
      })) } };
    },
  });
  const result = await read("900000001", "22:13:19.100+01:00");
  assert.deepEqual(result.recency, { latestConfirmedInScope: ["r900"], couldTie: [],
    couldLead: ["dependency"], conclusion: "partial_records" });
  assert.deepEqual(result.candidates.map(r => [r.change, r.at, r.subsecondNanoseconds, r.beforeSeconds]), [
    ["dependency", 1699996399, 900000001, 0], ["r900", 1699996399, 900000000, 0],
    ["older", 1699996399, 200000000, 0], ["r100", 1699996399, 100000000, 0],
    ["tie", 1699996399, 100000000, 0],
  ]);
  assert.deepEqual((await read("900", "22:13:19.9+01:00")).recency, {
    latestConfirmedInScope: ["r900", "tie"], couldTie: ["dependency"], couldLead: [], conclusion: "partial_records",
  });
  await assert.rejects(read("9000000001"));
});

test("only scoped deployment integrations are read, within the incident window", async () => {
  const { deployments, ...o } = sample("deployment_rca");
  o.deploymentStreams = [{ service: "B", integration: "DEP", environment: "production" }];
  let reads = 0;
  const change = {
    type: "change_event", id: "deploy2", timestamp: "2023-11-14T21:03:20Z",
    integration: { id: "DEP", type: "inbound_integration_reference" },
    services: [{ id: "B", type: "service_reference" }], summary: "sensitive",
  };
  const read = (row = change, more = false) => run("deployment_rca", o, {
    get(path, query) {
      reads++;
      if (!path.endsWith("/change_events")) return;
      assert.equal(path, "/services/B/change_events");
      assert.deepEqual(query, {
        "integration_ids[]": "DEP", since: "2023-11-14T20:43:20Z", until: "2023-11-14T21:13:20Z", limit: "48",
      });
      return { body: { change_events: [row], more, limit: 48, offset: 0, total: null } };
    },
  });
  const result = await read();
  assert.equal(reads, 3);
  assert.equal(result.deploymentCoverage, "partial");
  assert.deepEqual(result.candidates, [{ ...deployments.records[1], beforeSeconds: 600, link: "direct_dependency" }]);
  assert(!JSON.stringify(result).includes("sensitive"));
  await assert.rejects(read(change, true));
  await assert.rejects(read({ ...change, integration: { id: "other" } }));
  await assert.rejects(read({ ...change, services: [{ id: "A" }] }));
  reads = 0;
  o.deploymentStreams[0].service = "D";
  await assert.rejects(read());
  assert.equal(reads, 2);
});

test("deployment collection uses bounded provider GETs and respects regional selection", async () => {
  const id = "pagerduty/deployment_rca";
  const { deployments, ...options } = sample("deployment_rca");
  options.deploymentStreams = Array.from({ length: 12 }, (_, i) => ({
    service: "A", integration: "DEP" + i, environment: "production",
  }));
  const reads = [];
  const collect = () => collectBatch({
    version: 1, sources: [{ id, options, connection: { region: "eu" } }],
  }, {
    env: { PAGERDUTY_API_TOKEN: "synthetic" }, clock: () => now * 1000,
    async fetchImpl(url, { method }) {
      assert.equal(method, "GET");
      assert.equal(url.origin, "https://api.eu.pagerduty.com");
      reads.push(url.searchParams.get("integration_ids[]"));
      if (url.pathname === "/services/A/change_events") return Response.json({ change_events: [], more: false });
      return Response.json((await tasks[id].mock({ path: url.pathname })).body);
    },
  });
  assert.equal((await collect()).registry.size, 1);
  assert.deepEqual(reads, [null, null, ...options.deploymentStreams.map((s) => s.integration)]);
  options.deployments = deployments;
  await assert.rejects(collect());
  assert.equal(reads.length, 14);
});

test("creation-time bindings are half-open, reject overlaps and leave missing times unbound", async () => {
  const o = sample("incident_automation_triage");
  const at = now - 3500;
  o.catalog = { service: "A", coverage: "complete", versionAtCreation: [
    { action: "B", version: "v2", from: at - 100, until: at },
    { action: "B", version: "v3", from: at, until: now },
  ] };
  const result = await run("incident_automation_triage", o);
  assert.deepEqual(result.actions.map((r) => r.evidence), ["association_only", "recorded"]);
  // The REST example spells the schema's timing[].timestamp as creation_timestamp.
  const exampleTiming = await run("incident_automation_triage", o, {
    async get(path, query) {
      const response = await tasks["pagerduty/incident_automation_triage"].mock({ path, query });
      for (const row of response.body.invocations ?? []) {
        row.timing = row.timing.map(({ state, timestamp }) =>
          ({ state, creation_timestamp: timestamp.replace(".000Z", ".018949Z") }));
      }
      return response;
    },
  });
  assert.deepEqual(exampleTiming, result);
  const missing = await run("incident_automation_triage", o, {
    get(path) {
      if (path.endsWith("/invocations")) return { body: { invocations: [
        { id: "RUN1", action_id: "B", state: "completed", metadata: { incident: { id: "I1" } } },
      ] } };
    },
  });
  assert.equal(missing.unbound[0].createdAt, null);
  assert(missing.actions.every((r) => r.evidence === "incomplete_history"));
  o.catalog.versionAtCreation[0].until++;
  await assert.rejects(run("incident_automation_triage", o));
});

test("explicit class mapping uses the same custom field page, isolates unknown values and caps all pairs", async () => {
  const { policy } = sample("required_field_audit");
  const o = {
    services: ["A", "B", "C"], classField: "TIER", policy,
    classes: [{ value: "p0", class: "critical" }, { value: "p3", class: "experimental" }],
  };
  let reads = 0;
  function get(path) {
    reads++;
    if (!path.endsWith("/values")) return;
    const value = path.includes("/B/") ? "p3" : "p0";
    return { body: { custom_fields: [{ id: "TIER", type: "field_value", value }] } };
  }
  const result = await run("required_field_audit", o, { get });
  assert.equal(reads, 6);
  assert.deepEqual(result.notApplicable, ["B"]);
  assert.deepEqual(result.backlog.map((r) => r.service), ["A", "C"]);
  assert(!JSON.stringify(result).includes("p0"));
  const absent = await run("required_field_audit", o);
  assert.equal(absent.classificationCoverage, "partial");
  assert.deepEqual(absent.needsClassification.map(r => r.service), ["A", "B", "C"]);
  assert.deepEqual(absent.notApplicable, []);
  assert.deepEqual(absent.backlog, []);
  o.classes.pop();
  const partial = await run("required_field_audit", o, { get });
  assert.equal(partial.classificationCoverage, "partial");
  assert.deepEqual(partial.needsClassification, [{ service: "B", teams: ["OPS"] }]);
  assert.deepEqual(partial.notApplicable, []);
  assert.deepEqual(partial.backlog, result.backlog);
  assert(!JSON.stringify(partial).includes("p3"));
  o.classes.push({ value: "p3", class: "critical" });
  policy.rules = Array.from({ length: 9 }, (_, i) => ({ rule: "r" + i, field: "F" + i, class: "critical" }));
  await assert.rejects(run("required_field_audit", o, { get }));
});

test("offset schedules expand from incident creation and reject duplicate promises", async () => {
  const o = sample("status_post_ready");
  const expected = await run("status_post_ready", o);
  o.schedule = { offsets: [
    { commitment: "first", minutesAfterOpening: 59, channels: ["A", "B", "C"] },
    { commitment: "second", minutesAfterOpening: 74, channels: ["A"] },
  ] };
  assert.deepEqual(await run("status_post_ready", o), expected);
  o.schedule.offsets[1].commitment = "first";
  await assert.rejects(run("status_post_ready", o));
});

function checkpoint() {
  return { previous: null, save(value) { this.previous = { value }; } };
}

test("a shift carries requests forward and preserves partial coverage through later acknowledgments", async () => {
  const history = checkpoint();
  const o = { ...sample("escalation_resolver"), journal };
  o.log.afterCutoff = null;
  o.log.cutoff = now - 100;
  o.log.coverage = "partial";
  await run("escalation_resolver", o, { history });
  o.log = {
    shift: o.shift, afterCutoff: now - 100, cutoff: now, coverage: "complete",
    events: [{ transfer: "handoff2", type: "ack", at: now }],
  };
  const result = await run("escalation_resolver", o, { history });
  assert.deepEqual(result.transfers.map((r) => r.state), ["unknown", "acknowledged"]);
  await assert.rejects(run("escalation_resolver", o, { history }));
  await assert.rejects(run("escalation_resolver", o, { history: checkpoint() }));
});

test("review deltas retain conflicts, reject late rows, gaps and cumulative overflow", async () => {
  const history = checkpoint();
  const { queue } = sample("related_incident_audit");
  const late = queue.decisions.pop();
  const collect = () => run("related_incident_audit", { journal, queue }, { history });
  Object.assign(queue, { cutoff: now - 95, afterCutoff: null });
  assert.equal((await collect()).reviewed.length, 1);
  Object.assign(queue, { cutoff: now, afterCutoff: now - 94, nominations: [], decisions: [late] });
  await assert.rejects(collect());
  queue.afterCutoff--;
  late.at = queue.afterCutoff;
  await assert.rejects(collect());
  late.at++;
  queue.nominations = Array(38).fill({ a: "A", b: "B", group: "g", at: now });
  await assert.rejects(collect());
  queue.nominations = [];
  assert.equal((await collect()).pending[0].reason, "conflict");
});

test("encrypted rehearsal history seeds separately per account and requires increasing observation times", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "pd-rehearsals-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const id = "pagerduty/workflow_finder";
  const { before, after } = sample("workflow_finder");
  const env = { HUGR_MCP_HISTORY_KEY: randomBytes(32).toString("hex") };
  Object.defineProperty(env, "PAGERDUTY_API_TOKEN", { get: () => assert.fail("local history accessed credentials") });
  let time = now;
  const collect = (report, account = journal.account) => collectBatch({
    version: 1, history: { directory },
    sources: [{ id, options: { journal: { ...journal, account }, after: report } }],
  }, { env, clock: () => ++time * 1000 });
  assert.deepEqual((await collect(before)).seeded, [id]);
  assert.deepEqual((await collect(after, "other")).seeded, [id]);
  const { registry } = await collect(after);
  const tool = registry.get("pd_rehearsal_regressions");
  const result = await tool.invoke({}, new AbortController().signal);
  assert.deepEqual(result.structuredContent.findings.answer.regressions, ["A"]);
  await assert.rejects(collect(after));
  await assert.rejects(collect(before));
});

test("opening dependencies separate historical deployments from later links", async () => {
  const options = sample("deployment_rca");
  const openedAt = now - 3600;
  options.deployments.records = ["C", "B"].map(service => ({
    change: "deployment" + service, service, at: openedAt - 300, environment: "production",
  }));
  const collect = () => run("deployment_rca", options, {
    get(path) {
      if (!path.startsWith("/service_dependencies/")) return;
      const ref = id => ({ type: "technical_service_reference", id });
      return { body: { relationships: [{ dependent_service: ref("A"), supporting_service: ref("C") }] } };
    },
  });
  const current = await collect();
  assert.equal(current.dependencyBasis, "current_only");
  assert.deepEqual(current.candidates.map(r => r.service), ["C"]);
  options.openingDependencies = { incident: "I1", service: "A", openedAt, coverage: "complete", targets: ["B"] };
  const historical = await collect();
  assert.equal(historical.dependencyBasis, "opening_complete");
  assert.deepEqual(historical.openingOnly, ["B"]);
  assert.deepEqual(historical.currentOnly, ["C"]);
  assert.deepEqual(historical.candidates.map(r => [r.service, r.beforeSeconds]), [["B", 300]]);
  assert.deepEqual(historical.excluded.map(r => [r.service, r.reason]), [["C", "linked_later"]]);
  options.openingDependencies.coverage = "partial";
  assert.equal((await collect()).excluded[0].reason, "opening_unknown");
  options.openingDependencies.openedAt--;
  await assert.rejects(collect());
  options.openingDependencies.openedAt++;
  options.openingDependencies.service = "Z";
  await assert.rejects(collect());
});

test("ack response times stop at acknowledgment and exclude invalid pairs", async () => {
  const o = sample("escalation_resolver");
  o.log.events = [900, 961].flatMap((elapsed, i) => [
    { transfer: "T" + i, at: o.start, type: "request" },
    { transfer: "T" + i, at: o.start + elapsed, type: "ack" },
  ]);
  const read = () => run("escalation_resolver", o);
  const result = await read();
  assert.deepEqual(result.transfers.map(t => [t.responseSeconds, t.lateSeconds]), [[900, 0], [961, 61]]);
  assert.deepEqual(result.openRequests, []);
  o.log.events[0].at += 901;
  o.log.events.pop();
  const open = await read();
  assert.deepEqual(open.openRequests, ["T1"]);
  assert.deepEqual(open.transfers.map(t => t.state), ["overdue", "invalid_order"]);
  assert(open.transfers.every(t => t.responseSeconds === null && t.lateSeconds === null));
});

test("automation queue and execution durations require a unique consistent terminal sequence", async () => {
  const read = async (times, state = "completed") => {
    const result = await run("incident_automation_triage", sample("incident_automation_triage"), {
      get(path) {
        if (!path.endsWith("/invocations")) return;
        const timing = times.map(([state, seconds]) => ({
          state, timestamp: new Date((now - 3600 + seconds) * 1000).toISOString(),
        }));
        return { body: { invocations: [{ id: "RUN1", action_id: "B", state, timing, metadata: { incident: { id: "I1" } } }] } };
      },
    });
    const row = result.actions[1].records[0];
    return [row.timingStatus, row.queueSeconds, row.executionSeconds];
  };
  const times = [["created", 0], ["queued", 5], ["running", 125], ["completed", 145]];
  assert.deepEqual(await read([...times].reverse()), ["measured", 120, 20]);
  assert.deepEqual(await read(times.filter(([s]) => s !== "running")), ["missing", null, null]);
  assert.deepEqual(await read(times, "error"), ["conflict", null, null]);
  assert.deepEqual(await read([...times, ["queued", 10]]), ["conflict", null, null]);
  assert.deepEqual(await read([...times.slice(0, 3), ["completed", 30]]), ["conflict", null, null]);
});

test("automation compares fractional transitions before deriving whole elapsed seconds", async () => {
  const read = async second => {
    const result = await run("incident_automation_triage", sample("incident_automation_triage"), {
      get(path) {
        if (!path.endsWith("/invocations")) return;
        const times = ["20.000000", "21.000900", second + ".000100", "23.000000"];
        const timing = ["created", "queued", "running", "completed"].map((state, i) => ({
          state, creation_timestamp: "2023-11-14T21:13:" + times[i] + "Z",
        }));
        return { body: { invocations: [{ id: "RUN1", action_id: "B", state: "completed",
          timing, metadata: { incident: { id: "I1" } } }] } };
      },
    });
    const row = result.actions[1].records[0];
    return [row.timingStatus, row.queueSeconds, row.executionSeconds];
  };
  assert.deepEqual(await read("22"), ["measured", 0, 0]);
  assert.deepEqual(await read("21"), ["conflict", null, null]);
});

test("review resolution references all active votes and retains the encrypted journal trail", async () => {
  const history = checkpoint();
  const pair = { a: "A", b: "B" };
  const vote = (id, at, decision = "confirmed") => ({ ...pair, id, decision, at });
  const queue = { afterCutoff: null, cutoff: 10, coverage: "complete",
    nominations: [{ ...pair, group: "g", at: 1 }],
    decisions: [vote("v1", 2), { ...vote("v2", 3, "dismissed"), a: "B", b: "A" }] };
  const collect = () => run("related_incident_audit", { journal, queue }, { history });
  assert.equal((await collect()).pending[0].reason, "conflict");
  async function advance(row) {
    Object.assign(queue, { nominations: [], decisions: [row], afterCutoff: queue.cutoff, cutoff: row.at });
    return collect();
  }
  assert.equal((await advance(vote("v3", 11))).pending[0].reason, "conflict");
  const stale = await advance({ ...vote("r1", 12), supersedes: ["v1", "v2"] });
  assert.equal(stale.pending[0].reason, "conflict");
  assert.deepEqual(stale.resolutions, [{ ...vote("r1", 12), applied: false, replaced: [] }]);
  const resolved = await advance({ ...vote("r2", 13), supersedes: ["v1", "v2", "v3"] });
  assert.deepEqual(resolved.reviewed, [{ ...pair, decision: "confirmed" }]);
  assert.deepEqual(resolved.pending, []);
  assert.equal(resolved.resolutions[1].applied, true);
  assert.deepEqual(resolved.resolutions[1].replaced.map(r => r.id), ["v1", "v2", "v3"]);
  assert.deepEqual(history.previous.value.decisions.map(r => r.id), ["v1", "v2", "v3", "r1", "r2"]);
  assert.equal((await advance(vote("v4", 14, "dismissed"))).pending[0].reason, "conflict");
  await assert.rejects(advance(vote("v1", 15)));
});

test("unmapped service classes preserve missing fields and known exemptions privately", async () => {
  const { policy } = sample("required_field_audit");
  const o = { services: ["A", "B", "C"], classField: "TIER", policy,
    classes: [{ value: "p0", class: "critical" }, { value: "p3", class: "experimental" }] };
  const result = await run("required_field_audit", o, {
    get(path) {
      if (!path.endsWith("/values")) return;
      const value = path.includes("/A/") ? "p0" : path.includes("/B/") ? "secret_value" : "p3";
      return { body: { custom_fields: [{ id: "TIER", value }, { id: "ONCALL", value: null }] } };
    },
  });
  assert.equal(result.classificationCoverage, "partial");
  assert.deepEqual(result.backlog.map(r => [r.service, r.state]), [["A", "missing"]]);
  assert.deepEqual(result.needsClassification, [{ service: "B", teams: ["OPS"] }]);
  assert.deepEqual(result.notApplicable, ["C"]);
  assert.doesNotMatch(JSON.stringify(result), /secret_value|p0|p3/);
});

test("every reachable focus has a deterministic shortest path inside the selection", async () => {
  const options = { services: ["A", "B", "C", "D"], focus: ["D", "B"] };
  const graph = { A: ["C", "B", "X"], B: ["A"], C: ["D"], D: [] };
  const collect = () => run("service_topology_snapshot", options, {
    get(path) {
      const service = path.split("/").at(-1);
      const ref = id => ({ id, type: "technical_service_reference" });
      return { body: { relationships: graph[service].map(id => ({
        dependent_service: ref(service), supporting_service: ref(id),
      })) } };
    },
  });
  const result = await collect();
  assert.deepEqual(result.paths.filter(p => p.service === "A").map(p => [p.focus, p.path]),
    [["B", ["A", "B"]], ["D", ["A", "C", "D"]]]);
  assert.deepEqual(result.paths.find(p => p.service === "B").path, ["B", "A", "C", "D"]);
  assert(!JSON.stringify(result).includes('"X"'));
  graph.A.reverse();
  options.focus.reverse();
  assert.deepEqual(await collect(), result);
  graph.C = ["X"];
  assert(!(await collect()).paths.some(p => p.focus === "D"));
});

test("comparable rehearsal series count alternations and failures across bounded checkpoints", async () => {
  const history = { ...checkpoint(), bootstrap() { throw Error("seed"); } };
  const step = sample("workflow_finder").before.steps[0];
  const report = (at, result, value = 60) => ({ at, workflow: "W", steps: [
    { ...step, result, parameters: [{ key: "seconds", value }] },
  ] });
  const read = after => run("workflow_finder", { journal, after }, { history });
  const rows = [report(1, "pass"), report(2, "fail"), report(3, "fail", 15), report(4, "pass"), report(5, "fail")];
  await assert.rejects(read(rows[0]), /seed/);
  for (const row of rows.slice(1, 4)) await read(row);
  const recent = await read(rows[4]);
  assert.deepEqual(recent.regressions, ["A"]);
  assert.deepEqual(recent.series, [{ step: "A", results: ["pass", "fail", "pass", "fail"], known: 4, failures: 2, alternations: 3 }]);
  const supplied = { earlier: rows.slice(0, 3), before: rows[3], after: rows[4] };
  assert.deepEqual(await run("workflow_finder", supplied), recent);
  await assert.rejects(run("workflow_finder", { ...supplied, earlier: rows.slice(0, 4) }));
  await read(report(6, "unknown"));
  const next = await read(report(7, "pass"));
  assert.equal(next.series[0].known, 5);
  assert.equal(next.series[0].alternations, 3);
  for (let i = 8; i < 20; i++) await read(report(i, "pass"));
  assert.equal(history.previous.value.earlier.length, 6);
  assert.equal((await read(report(20, "fail"))).series[0].results.length, 8);
});

test("overdue time counts overlaps once, excludes invalid records and bounds partial receipts", async () => {
  const o = sample("escalation_resolver");
  const event = (transfer, at, type = "request") => ({ transfer, at: now + at, type });
  o.deadlineMinutes = 1;
  o.log.events = [
    event("one", -180), event("one", -60, "ack"), event("two", -150),
    event("three", -120), event("three", -20, "ack"), event("unknown", -10, "ack"),
    event("bad", -80), event("bad", -90, "ack"), event("two", 1, "ack"),
  ].reverse();
  o.log.coverage = "partial";
  const { overdueWindows } = await run("escalation_resolver", o);
  assert.deepEqual(overdueWindows, {
    confirmed: { seconds: 100, simultaneousSeconds: 0, peak: { start: now - 120, end: now - 60, transfers: [0] } },
    includingUnknown: { seconds: 120, simultaneousSeconds: 70, peak: { start: now - 90, end: now - 60, transfers: [0, 1] } },
    excluded: [3, 4],
  });
  o.log.coverage = "complete";
  assert.deepEqual((await run("escalation_resolver", o)).overdueWindows.confirmed, overdueWindows.includingUnknown);
});

test("conflict review rebuilds references after supersession and distinguishes partial and anonymous votes", async () => {
  const pair = { a: "A", b: "B" }, other = { a: "A", b: "C" };
  const queue = {
    cutoff: now, coverage: "complete",
    nominations: [{ ...pair, group: "g", at: 1 }, { ...other, group: "g", at: 2 }],
    decisions: [
      { ...pair, id: "one", at: 10, decision: "confirmed" },
      { ...pair, id: "two", at: 20, decision: "dismissed" },
      { ...pair, id: "new", at: 30, decision: "confirmed", supersedes: ["one", "two"] },
      { ...pair, id: "again", at: 40, decision: "confirmed" },
      { a: "B", b: "A", id: "opposite", at: 50, decision: "dismissed" },
      { ...pair, id: "stale", at: 60, decision: "confirmed", supersedes: ["one", "two"] },
      { ...other, at: 35, decision: "confirmed" }, { ...other, at: 35, decision: "dismissed" },
    ].reverse(),
  };
  const read = async () => (await run("related_incident_audit", { queue })).conflictReview;
  assert.deepEqual(await read(), [
    { pendingIndex: 1, since: 35, lastVoteAt: 35, activeIds: [], anonymous: 2, canReferenceAll: false },
    { pendingIndex: 0, since: 50, lastVoteAt: 50, activeIds: ["new", "again", "opposite"], anonymous: 0, canReferenceAll: true },
  ]);
  queue.coverage = "partial";
  assert.deepEqual((await read())[0], {
    pendingIndex: 0, since: 20, lastVoteAt: 50, activeIds: ["one", "two", "again", "opposite"], anonymous: 0, canReferenceAll: false,
  });
});

test("completed records must be created strictly after an error on the same version", async () => {
  const o = sample("incident_automation_triage");
  o.catalog.definitions = [
    { action: "A", version: "v1", invocationIds: ["failed", "overlap", "tie", "later", "missing", "bad"] },
    { action: "A", version: "v2", invocationIds: ["other"] },
  ];
  const time = (state, offset) => ({ state, timestamp: new Date(now * 1000 - 10000 + offset).toISOString() });
  const row = (id, offset, state = "completed", timing = []) => ({
    id, action_id: "A", metadata: { incident: { id: "I1" } }, state,
    timing: offset === null ? [] : [time("created", offset), ...timing],
  });
  const invocations = [
    row("failed", 0, "error", [time("error", 500)]), row("overlap", 499), row("tie", 500),
    row("later", 501), row("bad", 600, "completed", [time("completed", 599)]), row("missing", null),
    row("other", 900), row("unbound", 700), row("before", 100),
  ];
  const get = path => path.includes("invocations") ? { body: { invocations } } : undefined;
  const read = async () => (await run("incident_automation_triage", o, { get })).followUp;
  // All creation times floor to the same second in the published table.
  // Its ID order is bad, failed, later, overlap, tie, then missing.
  assert.deepEqual(await read(), [{
    actionIndex: 0, recordIndex: 1, later: [2], uncertainOrder: [0, 4, 5], verifyVersion: [1],
  }]);
  invocations[3].timing[0].timestamp = time("created", 500).timestamp.replace(".500Z", ".500001Z");
  assert.deepEqual((await read())[0].later, [2]);
  invocations[0] = row("failed", 0, "aborted");
  invocations.reverse();
  assert.deepEqual(await read(), [{
    actionIndex: 0, recordIndex: 1, later: [], uncertainOrder: [0, 2, 3, 4, 5], verifyVersion: [0, 1],
  }]);
});

function serviceRecords(teams, unknown = []) {
  return path => {
    const id = path.split("/")[2];
    if (path.endsWith("/values")) return { body: { custom_fields: unknown.includes(id) ? [] :
      [{ id: "ONCALL", value: null }, { id: "OTHER", value: "" }] } };
    return { body: { service: { id, teams: teams[id]?.map(id => ({ id })) ?? null } } };
  };
}

test("minimum team cover avoids a greedy dead end and separates ties, verification and unassigned work", async () => {
  const { policy } = sample("required_field_audit");
  const teams = {
    s1: ["A", "B"], s2: ["A", "B"], s3: ["A", "C"], s4: ["A", "C"],
    s5: ["B"], s6: ["C"], s7: ["D", "E"], s8: [], s9: null,
  };
  const services = Object.keys(teams).reverse().map(service => ({ service, class: "critical" }));
  const get = serviceRecords(teams, ["s7", "s9"]);
  const result = await run("required_field_audit", { policy, services }, { get });
  assert.deepEqual(result.byTeam.map(r => r.team), [null, "A", "B", "C", "D", "E"]);
  assert.deepEqual(result.reviewCover, {
    missing: { teamIndexes: [2, 3], requiredInEveryMinimum: [2, 3], unassignedItems: [7] },
    includingUnknown: { teamIndexes: [2, 3, 4], requiredInEveryMinimum: [2, 3], unassignedItems: [7, 8] },
  });
});

test("large fixed reports retain original evidence within the observation budget", async () => {
  const rows = (n, f) => Array.from({ length: n }, (_, i) => f(i));
  const alias = i => String(i).padStart(32, "x");
  const id = i => String(i).padStart(40, "s");
  const shift = sample("escalation_resolver");
  shift.log.events = rows(48, i => ({ transfer: alias(i), at: now - 1200, type: "request" }));
  const delays = await run("escalation_resolver", shift);
  assert.equal(delays.overdueWindows.confirmed.peak.transfers.length, 48);

  const nominations = rows(40, i => ({ a: id(i), b: id(i + 50), at: now - 10, group: alias(i) }));
  const decisions = rows(60, i => {
    const { a, b } = nominations[i % 30];
    return { a, b, id: alias(i), at: now, decision: i < 30 ? "confirmed" : "dismissed" };
  });
  const conflicts = await run("related_incident_audit", { queue: { cutoff: now, coverage: "complete", nominations, decisions } });
  assert.equal(conflicts.conflictReview.length, 30);

  const services = rows(12, i => ({ service: id(i), class: "critical" }));
  const policy = { version: "v", rules: ["ONCALL", "OTHER"].map(field => ({ field, class: "critical", rule: field })) };
  const teams = Object.fromEntries(services.map(({ service }, i) => [service, rows(8, j => id(i * 8 + j))]));
  const fields = await run("required_field_audit", { policy, services }, { get: serviceRecords(teams) });
  assert.equal(fields.backlog.length, 24);
  assert.equal(fields.byTeam.length, 96);
  assert.deepEqual(fields.reviewCover.missing.requiredInEveryMinimum, []);
  assert.equal(fields.reviewCover.missing.teamIndexes.length, 12);

  const actions = sample("incident_automation_triage");
  actions.catalog.definitions = rows(24, i => ({ action: id(i), version: alias(i), invocationIds: i ? [] : rows(25, id) }));
  const invocations = rows(25, i => ({ id: id(i), action_id: id(0), state: i < 13 ? "error" : "completed",
    metadata: { incident: { id: "I1" } } }));
  const records = await run("incident_automation_triage", actions, {
    get: path => path.includes("invocations") ? { body: { invocations } } : undefined,
  });
  assert.equal(records.followUp.length, 13);
  for (const report of [delays, conflicts, fields, records]) {
    const size = Buffer.byteLength(JSON.stringify(report));
    assert(size < 19500, String(size));
  }
});

test("near the envelope limit the original queue and backlog remain intact", async () => {
  const rows = (n, f) => Array.from({ length: n }, (_, i) => f(i));
  const alias = i => String(i).padStart(32, "x");
  const id = i => String(i).padStart(40, "s");
  const nominations = rows(40, i => ({ a: id(i), b: id(i + 50), at: now - 10, group: alias(i) }));
  const decisions = rows(60, i => {
    const { a, b } = nominations[i % 6];
    return { a, b, id: alias(i), at: now, decision: i < 6 ? "confirmed" : "dismissed",
      ...(i >= 12 && { supersedes: ["stale", "foreign"] }) };
  });
  const conflicts = await run("related_incident_audit", { queue: { cutoff: now, coverage: "complete", nominations, decisions } });
  assert.equal(conflicts.conflictReview, undefined);
  assert.equal(conflicts.pending.length, 40);
  assert.equal(conflicts.resolutions.length, 48);
  const services = rows(12, i => ({ service: id(i), class: "c".repeat(10) }));
  const policy = { version: alias(0), rules: rows(2, i => ({ field: id(i), class: "c".repeat(10), rule: alias(i) })) };
  const teams = Object.fromEntries(services.map(({ service }, i) => [service, rows(8, j => id(i * 8 + j))]));
  const fields = await run("required_field_audit", { policy, services }, { get: serviceRecords(teams) });
  assert.equal(fields.reviewCover, undefined);
  assert.equal(fields.backlog.length, 24);
  assert.equal(fields.byTeam.length, 96);
  for (const report of [conflicts, fields]) assert(Buffer.byteLength(JSON.stringify(report)) < 19700);
});
