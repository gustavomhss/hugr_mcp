import test from "node:test";
import assert from "node:assert/strict";
import { collectors } from "./vercel.mjs";
import { examples } from "./vercel.examples.mjs";
import { tasks } from "./vercel.tasks.mjs";

const env = "vercel/broken_env_recovery_check", retries = "vercel/deployment_failure_triage";
const canary = "vercel/canary_health_snapshot", drain = "vercel/log_drain_health_check";
const sandbox = "vercel/sandbox_incident_inspector", sso = "vercel/sso_lockout_diagnosis";

async function run(id, change = () => {}, options = tasks[id].options) {
  const task = tasks[id], c = collectors[id], o = c.config.parse(options);
  const data = await c.collect(o, {
    now: task.now,
    async get(path, query) {
      assert.equal(query.teamId, "team_demo");
      if (id === sandbox) assert.equal(path, "/v2/sandboxes/sessions/sbx_demo/cmd");
      if (id === canary) assert.ok(["/v1/projects/prj_demo/rolling-release", "/v2/deployments/dpl_second/check-runs"].includes(path));
      const r = await task.mock({ path, query });
      change(r.body);
      return r;
    },
  });
  const scope = c.scope(o, task.now, data);
  assert.doesNotMatch(JSON.stringify({ data, scope }), /PRIVATE|team_demo|prj_demo|dpl_|uid_example|evt_demo|sbx_|cmd_|API_HOST/);
  const tool = await import("@hugr/" + id.replace("/", "/decision/"));
  const input = tool.snapshotFor?.(data)?.input ?? tool.input;
  return tool.answer.parse(tool.analyze(input.parse({ ...task.query, ...scope }), tool.source.parse(data)));
}

test("shortcuts reject mixed sources and unsupported history", () => {
  for (const [id, { options }] of Object.entries(tasks)) {
    const schema = collectors[id].config;
    assert.equal(schema.safeParse({ ...examples[id].options, ...options }).success, false);
    assert.equal(schema.safeParse({ ...options, historyWindows: 2 }).success, false);
  }
});

test("build requirements are explicit and aliases follow option order", async () => {
  const o = tasks[env].options;
  for (const requiredAtBoth of [[], ["API_HOST", "API_HOST"], ["API_HOST=PRIVATE"]]) {
    assert.equal(collectors[env].config.safeParse({ ...o, requiredAtBoth }).success, false);
  }
  const result = await run(env, undefined, { ...o, requiredAtBoth: ["PRIVATE", "API_HOST"] });
  assert.deepEqual(result.rows.map(r => [r.key, r.transition]), [["key1", "persistent"], ["key2", "new"]]);
  await assert.rejects(run(env, b => { b.projectId = "prj_other"; }), /out of scope/);
});

test("lookback includes the outcome boundary and never turns missing retry times into recovery", async () => {
  const o = tasks[retries].options;
  assert.equal((await run(retries, undefined, { ...o, lookbackSeconds: 501 })).observedFailures, 1);
  assert.equal((await run(retries, undefined, { ...o, lookbackSeconds: 500 })).observedFailures, 0);
  const partial = await run(retries, b => { if (b.deployments) delete b.deployments[0].ready; });
  assert.equal(partial.groups[0].status, "unknown");
  assert.equal(partial.history, "partial");
  await assert.rejects(run(retries, undefined, { ...o, lookbackSeconds: 1700000001 }), /out of scope/);
});

test("canary check coverage and deployment identity are independent of traffic", async () => {
  const result = await run(canary, b => { if (b.runs) b.runs = []; });
  assert.equal(result.canaryChecks.complete, false);
  assert.equal(result.differencePoints, null);
  await assert.rejects(run(canary, b => { if (b.runs) b.runs[0].deploymentId = "dpl_other"; }), /out of scope/);
  await assert.rejects(run(canary, b => { if (b.rollingRelease) b.rollingRelease.activeStage.index++; }), /out of scope/);
  await assert.rejects(run(canary, b => { if (b.runs) b.pagination = {}; }), /out of scope/);
});

test("a healthy drain does not certify any event", async () => {
  const result = await run(drain, b => { b.deliveryStats.state = "healthy"; });
  assert.equal(result.probe, "positive");
  assert.equal(result.decision, "inconclusive");
  assert.equal((await run(drain, b => { delete b.deliveryStats; })).probe, "unknown");
  await assert.rejects(run(drain, b => { b.projectIds.push("prj_other"); }), /out of scope/);
});

test("session command list discards arguments, rejects inconsistent evidence and never guesses running state", async () => {
  const result = await run(sandbox, b => { b.commands[0].args = ["PRIVATE"]; b.commands[1].exitCode = 0; });
  assert.deepEqual(result.attempts.map(r => r.status), ["unknown_state", "finished"]);
  assert.deepEqual(result.aboveLimit, []);
  assert.deepEqual((await run(sandbox, b => { b.commands = []; })).attempts, []);
  for (const change of [
    b => { b.commands[0].sessionId = "sbx_other"; },
    b => { b.commands[0].startedAt = 1700000001000; },
    b => { b.commands[0].id = b.commands[1].id; },
    b => { delete b.commands[0].exitCode; },
    b => { b.pagination = {}; },
  ]) await assert.rejects(run(sandbox, change), /out of scope/);
});

test("SSO with no independent history never infers membership or a missing attempt", async () => {
  const result = await run(sso, b => { b.events.push({ ...b.events[0], id: "evt_second" }); });
  assert.equal(result.attempt, "ambiguous");
  assert.equal(result.membershipAtAttempt, "unknown");
  assert.equal((await run(sso, b => { b.events = []; })).attempt, "unknown");
  await assert.rejects(run(sso, b => { b.events[0].principalId = "uid_other"; }), /out of scope/);
});
