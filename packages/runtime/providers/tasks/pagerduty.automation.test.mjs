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

test("explicit class mapping uses the same custom field page, rejects unknown values and caps all pairs", async () => {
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
  await assert.rejects(run("required_field_audit", o));
  o.classes.pop();
  await assert.rejects(run("required_field_audit", o, { get }));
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
