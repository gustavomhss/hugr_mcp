import assert from "node:assert/strict";
import test from "node:test";
import { Bootstrap } from "../history.mjs";
import { collectors } from "./vercel.mjs";
import { tasks } from "./vercel.examples.mjs";

function setup(suffix) {
  const id = "vercel/" + suffix;
  const entry = collectors[id], { options, now, mock } = tasks[id];
  const parse = raw => entry.config.parse(raw);
  async function run(raw, extra = {}) {
    const io = { now, get: (path, query) => mock({ path, query }), ...extra };
    const answer = await entry.collect(parse(raw), io);
    assert.deepEqual(answer, entry.answer.parse(answer));
    return answer;
  }
  return { o: structuredClone(options), now, parse, run, entry };
}

for (const id of ["artifact_storage_audit", "edge_config_investigation", "firewall_incident_state", "route_exposure_audit"]) {
  test(id + " compares the previous observation only within a validated stream", async () => {
    const { o, now, run, parse, entry } = setup(id);
    const { baseline, ...current } = o;
    const track = { series: "storeA", environment: "production" };
    const first = { ...current, track, revised: baseline }, next = { ...current, track };
    if (baseline.release) { first.capturedAt = now - 20; next.capturedAt = now; }
    const key = x => entry.historyKey(parse(x));
    assert.equal(key(o), null);
    assert.deepEqual(key(first), key(next));
    assert.notDeepEqual(key(first), key({ ...next, track: { ...track, environment: "staging" } }));
    if (next.manifest) assert.notDeepEqual(key(first), key({ ...next, approved: [{ ...o.approved[0], destination: "new" }] }));
    if (baseline.convention) assert.notDeepEqual(key(first), key({ ...next, revised: { ...o.revised, convention: "new" } }));
    const history = { save(value) { this.previous = { at: now - 1, value }; }, bootstrap() { throw new Bootstrap(); } };
    assert.throws(() => parse({ ...first, baseline }));
    await assert.rejects(run(first));
    await assert.rejects(run(first, { history, now: now - 1 }), Bootstrap);
    await assert.rejects(run(first, { history }));
    assert.deepEqual(await run(next, { history }), await run(o));
    assert.deepEqual(history.previous.value.revised, o.revised);
  });
}

test("Stable webpack asset names produce private keys, byte growth and extension groups", async () => {
  const { o, run, parse } = setup("artifact_storage_audit");
  const manifest = (release, size) => ({ project: o.project, release, complete: true, stableNames: true,
    assets: [{ name: "PRIVATE/main.js", size }] });
  const data = { project: o.project, baseline: manifest("first", 10), revised: manifest("next", 21) };
  const result = await run(data);
  assert.equal(result.netBytes, 11);
  assert.deepEqual(result.byLabel, [{ label: "js", knownDelta: 11, knownGrowth: 11, knownShrinkage: 0 }]);
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE/);
  data.revised.stableNames = false;
  assert.throws(() => parse(data));
});

test("Completed CI job steps yield the same median without sending job text", async () => {
  const { o, now, run, parse } = setup("build_cache_health");
  const date = s => new Date(s * 1000).toISOString();
  const jobs = o.records.map((b, i) => {
    const timing = { status: "completed", conclusion: "success", started_at: date(now - 500 + i * 100),
      completed_at: date(now - 500 + i * 100 + b.stages[1].seconds) };
    return { ...timing, id: i + 1, head_sha: "a".repeat(40), steps: [{ ...timing, name: "PRIVATE: compile" }] };
  });
  const data = { project: o.project, command: "build", profile: "linux", environment: "production", jobId: 4, jobs };
  const result = await run(data);
  assert.equal(result.rows[0].deltaSeconds, 50);
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE|aaaaaaa/);
  jobs[3].steps[0].completed_at = date(now);
  assert.throws(() => parse(data));
  jobs[3].steps[0].completed_at = jobs[3].completed_at;
  jobs[3].steps[0].conclusion = "skipped";
  assert.throws(() => parse(data));
});

test("Complete approved group states derive exact role changes and require matching scope", async () => {
  const { o, run, parse } = setup("access_group_restructure_audit");
  const { plan, ...scope } = o;
  const state = role => ({ complete: true, members: [], projects: [{ id: "prj_a", role }] });
  const data = { ...scope, approvedGroups: { ...scope, before: state("PROJECT_VIEWER"), after: state("ADMIN") } };
  const transitions = await run(o);
  assert.deepEqual(await run(data), { ...transitions, stateDifferences: [
    { group: "source", type: "projects", subject: transitions.rows[1].subject, expected: null, observed: "PROJECT_VIEWER" },
    { group: "source", type: "projects", subject: transitions.rows[2].subject, expected: null, observed: "PROJECT_VIEWER" },
    { group: "destination", type: "projects", subject: transitions.rows[1].subject, expected: null, observed: "ADMIN" },
  ] });
  assert.throws(() => parse({ ...data, plan }));
  data.approvedGroups.teamId = "team_other";
  assert.throws(() => parse(data));
});

test("Provider selection of the active canary still rejects the approved stable deployment", async () => {
  const { o, run } = setup("canary_rollback_context");
  const data = { ...o, canaryId: "active" };
  assert.deepEqual(await run(data), await run(o));
  data.approved = { ...o.approved, deploymentId: o.canaryId };
  await assert.rejects(run(data));
});

test("Only an explicit project-wide policy can use the deployment's revision without a pin", async () => {
  const { o, run, parse } = setup("check_gated_promotion");
  const { revision, ...data } = structuredClone(o);
  assert.throws(() => parse(data));
  data.policy.revision = "all";
  assert.deepEqual(await run(data), await run(o));
  await assert.rejects(run(data, { get: async () => ({ body: { ownerId: o.teamId, projectId: o.projectId,
    id: o.deploymentId, target: "production" } }) }));
});

test("Only complete approved manifests support flag additions and removals", async () => {
  const { o, run, parse } = setup("feature_flag_deployment_state");
  const state = defaultValue => ({ complete: true, defaults: [{ slug: "old_ui", defaultValue }] });
  const data = structuredClone(o);
  data.plan.changes = { before: state(true), after: state(false) };
  const transitions = await run(o);
  assert.deepEqual(await run(data), { ...transitions, stateDifferences: [
    { flag: transitions.rows[0].flag, expectedBefore: "absent", expectedAfter: "absent",
      before: "absent", after: "on", state: "new" },
  ] });
  data.plan.changes.after.defaults.push({ slug: "extra_ui", defaultValue: true });
  assert.deepEqual((await run(data)).unexpected, []);
  data.plan.changes.before.complete = false;
  assert.throws(() => parse(data));
});

test("Approval durations expire exactly at the cutoff and cannot override a date", async () => {
  const { o, run, parse } = setup("firewall_bypass_audit");
  const a = o.approvals[0];
  a.validSeconds = o.capture.at - a.approvedAt;
  assert.throws(() => parse(o));
  delete a.expiresAt;
  assert.equal((await run(o)).rows[0].approval, "expired");
  a.validSeconds++;
  assert.equal((await run(o)).rows[0].approval, "current");
});

test("Certificate bindings join the shared inventory and require all selected IDs", async () => {
  const { o, run, parse } = setup("ssl_cert_health");
  const { teamId, at, services: [{ service, boundId, certificates }] } = o.inventory;
  const data = { teamId, shiftSeconds: o.by - at, inventory: { teamId, at, certificates,
    bindings: [{ service, boundId, registered: certificates.map(c => c.id) }] } };
  assert.deepEqual(await run(data), await run(o));
  data.inventory.bindings[0].registered.push("absent");
  assert.throws(() => parse(data));
});

test("Shared webhook profiles never turn an unconfirmed omission into an absence", async () => {
  const { o, run, parse } = setup("webhook_registration_check");
  const [{ expected, ...hook }] = o.destinations;
  const data = { ...o, destinations: { profiles: [{ profile: "ci", expected }], hooks: [{ ...hook, profile: "ci" }] } };
  assert.deepEqual(await run(data), await run(o));
  delete data.destinations.hooks[0].confirmedAbsent;
  assert.deepEqual((await run(data)).rows[0].pending, ["deployment.error"]);
  data.destinations.hooks[0].profile = "missing";
  assert.throws(() => parse(data));
});

test("Separate local sessions compare encrypted checkpoints without a Vercel credential", async () => {
  const { collectBatch } = await import("../session.mjs");
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = await mkdtemp(join(tmpdir(), "vercel-checkpoints-"));
  const ids = Object.keys(collectors).filter(id => collectors[id].historyKey);
  const now = tasks[ids[0]].now;
  async function collect(first) {
    const sources = ids.map(id => {
      const { baseline, ...o } = tasks[id].options;
      const track = { environment: "production", series: "alpha" };
      const revised = first ? baseline : o.revised;
      if (id.endsWith("artifact_storage_audit")) return { id, options: { project: o.project, track, stableNames: true,
        capturedAt: first ? now - 10 : now, complete: true, release: revised.release,
        assets: [{ name: "dist/app.js", size: first ? 10 : 20 }] } };
      return { id, options: { ...o, revised, track, ...(revised.release && { capturedAt: first ? now - 10 : now }) } };
    });
    const env = { HUGR_MCP_HISTORY_KEY: "a".repeat(64), get VERCEL_TOKEN() { assert.fail("local credential access"); } };
    return collectBatch({ version: 1, history: { directory }, sources }, { env, clock: () => (first ? now - 1 : now) * 1000 });
  }
  try {
    assert.deepEqual((await collect(true)).seeded, ids.sort());
    const result = await collect(false);
    assert.equal(result.registry.size, 4);
    assert.deepEqual(result.seeded, []);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test("Unchanged approvals affect the private evidence digest and oversized differences fail atomically", async () => {
  const { collectTask, bindTask } = await import("./bind.mjs");
  const id = "vercel/feature_flag_deployment_state";
  const { o, entry, now, parse } = setup("feature_flag_deployment_state");
  const { mock } = tasks[id];
  const definitions = prefix => Array.from({ length: 48 }, (_, i) => ({ slug: prefix + i, defaultValue: true }));
  async function collect(slug, wide = false) {
    const state = { complete: true, defaults: wide ? definitions(slug) : [{ slug, defaultValue: true }] };
    o.plan.changes = { before: state, after: state };
    return collectTask({ id, entry, kind: entry.kind, connection: {}, options: parse(o) }, {
      now, get: async (path, query) => {
        const response = await mock({ path, query });
        if (wide && response.body.flags) {
          response.body.flags = definitions(response.body.status.deploymentId);
          response.body.status.flagCount = 48;
        }
        return response;
      },
    });
  }
  const data = await collect("PRIVATE");
  assert.notEqual(data.sourceSha256, (await collect("other")).sourceSha256);
  assert.doesNotMatch(JSON.stringify(data), /PRIVATE/);
  bindTask(id, entry, JSON.parse(JSON.stringify(data)));
  const oversized = await collect("PRIVATE", true);
  assert.ok(Buffer.byteLength(JSON.stringify(oversized)) > 20000);
  assert.throws(() => bindTask(id, entry, oversized), { code: "invalid_observation" });
});

test("Large local Vercel histories fit the original observation envelope with all decision fields", async () => {
  const { collectTask, bindTask } = await import("./bind.mjs");
  const label = (prefix, i) => (prefix + i).padEnd(32, "x");
  const batch = fn => Array.from({ length: 24 }, (_, i) => fn(i));
  async function bind(key, build) {
    const id = "vercel/" + key;
    const { entry, now, parse, o } = setup(key);
    build(o, now);
    const data = await collectTask({ id, entry, kind: entry.kind, connection: {}, options: parse(o) }, { now });
    bindTask(id, entry, data);
    return data.answer;
  }
  const edge = await bind("edge_config_investigation", o => {
    const keys = prefix => batch(i => ({ key: label(prefix, i), fingerprint: String(i).padStart(64, "0") }));
    o.baseline.rows = keys("before");
    o.revised.rows = keys("after");
    o.plan = { project: o.project, convention: "teamV1", before: "v1", after: "v2",
      changes: batch(i => ({ key: label("plan", i), operation: "changed" })) };
  });
  assert.equal(edge.assessment.length, 72);
  assert.equal(edge.contentBalance.candidates.length, 24);
  const exceptions = await bind("firewall_bypass_audit", (o, now) => {
    o.capture.exceptions = batch(i => ({ exception: label("item", i), reference: "unknown", revision: label("rev", i) }));
    o.approvals = Array.from({ length: 128 }, (_, i) => ({ project: o.project, exception: label("item", i % 24),
      owner: label("owner", i), revision: label("rev", i % 24), approvedAt: now - i, expiresAt: now + 1 }));
  });
  assert.equal(exceptions.approvalHistory.length, 24);
  assert.equal(exceptions.review.length, 24);
  const policy = await bind("firewall_incident_state", (o, now) => {
    const controls = value => batch(i => ({ control: label("required", i), project: o.project, value }));
    o.policies = batch(i => ({ revision: label("rev", i), project: o.project, start: now - 23 + i,
      end: now - 22 + i, controls: controls(i % 2 === 0) }));
    o.baseline.at = now - 23;
    o.baseline.controls = o.revised.controls = batch(i => ({ control: label("other", i), project: o.project, value: true }));
  });
  assert.equal(policy.rows.length, 48);
  assert.equal(policy.policyTimeline.minimumChanges, 24 * 23);
  assert.equal(policy.policyTimeline.examples.length, 8);
  const routes = await bind("route_exposure_audit", o => {
    const rows = prefix => batch(i => ({ ...o.approved[0], route: label(prefix, i) }));
    o.baseline.rows = rows("before");
    o.revised.rows = rows("after");
    o.approved = rows("approved");
  });
  assert.equal(routes.reportFit.records.length, 24);
  assert.equal(routes.outsideManifest.length, 48);
});
