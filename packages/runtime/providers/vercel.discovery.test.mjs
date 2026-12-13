import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { collectors } from "./vercel.mjs";
import { examples } from "./vercel.examples.mjs";

const env = "vercel/broken_env_recovery_check", retries = "vercel/deployment_failure_triage";
const canary = "vercel/canary_health_snapshot", drain = "vercel/log_drain_health_check";
const sandbox = "vercel/sandbox_incident_inspector", sso = "vercel/sso_lockout_diagnosis";
function discovery(id) {
  const o = structuredClone(examples[id].options);
  if (id === env) {
    delete o.baselineId;
    o.baselineHost = "first.vercel.app";
  } else if (id === retries) {
    delete o.projectId;
    o.projectName = "store-prod";
  } else if (id === canary) {
    o.discoverPair = true;
    o.trafficByDeployment = ["stable", "canary"].map(role => ({ deploymentId: o[role + "Id"], ...o[role] }));
    for (const k of ["canaryId", "stableId", "canary", "stable"]) delete o[k];
  } else if (id === drain) {
    delete o.drainId;
    o.drainName = "Log destination";
  } else if (id === sandbox) {
    o.discoverCommands = true;
    o.observations = o.commands;
    delete o.commands;
  } else {
    delete o.userId;
    o.username = "selected-member";
  }
  return o;
}

async function run(id, change = () => {}, options = discovery(id), previous = null) {
  const e = examples[id], c = collectors[id], o = c.config.parse(options);
  let saved;
  const data = await c.collect(o, {
    now: e.now,
    history: { previous, save(value) { saved = { value, at: e.now }; } },
    async get(path, query) {
      if (path === "/v3/teams/team_demo/members") assert.deepEqual(query, { search: "selected-member", limit: "20" });
      else assert.equal(query.teamId, "team_demo");
      let body;
      if (path === "/v13/deployments/first.vercel.app") {
        body = { ...(await e.mock({ path: "/v13/deployments/dpl_first" })).body, url: "first.vercel.app" };
      } else if (path === "/v9/projects/store-prod") {
        body = { name: "store-prod", accountId: "team_demo", id: "prj_demo", alias: [],
          defaultResourceConfig: { functionDefaultRegions: ["iad1"] }, resourceConfig: { functionDefaultRegions: ["iad1"] },
          deploymentExpiration: {}, directoryListing: false, nodeVersion: "22.x" };
      } else if (path === "/v1/drains") {
        assert.deepEqual(query, { teamId: "team_demo", projectId: "prj_demo" });
        const { deliveryStats, ...summary } = (await e.mock()).body;
        body = { drains: [summary] };
      } else if (path === "/v2/sandboxes/sessions/sbx_demo/cmd") {
        body = { commands: [(await e.mock()).body.command] };
      } else if (path === "/v3/teams/team_demo/members") {
        body = { members: [{ username: o.username, uid: "uid_example", confirmed: true,
          role: "MEMBER", createdAt: (e.now - 500) * 1000, membershipSource: "direct", email: "user@example.com" }],
          pagination: { count: 1, next: null, prev: null, hasNext: false } };
      } else {
        if (id === retries && path === "/v7/deployments") assert.equal(query.projectId, "prj_demo");
        if (id === sso && !o.username) assert.equal(query.principalId, "uid_example");
        body = (await e.mock({ path, query })).body;
        if (id === drain) body.name = "Log destination";
      }
      body.secret = "NEVER_EXPORT";
      change(body, path);
      return { body };
    },
  });
  const scope = c.scope(o, e.now);
  assert.doesNotMatch(JSON.stringify({ data, saved, scope }), /NEVER_EXPORT|team_demo|prj_demo|dpl_|uid_example|evt_demo|sbx_|cmd_demo|drn_demo|first\.vercel|selected-member|Log destination|store-prod/);
  return { data, scope, saved };
}

for (const [id, c] of Object.entries(collectors)) {
  test(id + " shortcut preserves explicit data and fixed arguments", async () => {
    z.toJSONSchema(c.config, { io: "input" });
    assert.deepEqual(await run(id), await run(id, undefined, examples[id].options));
    assert.equal(c.config.safeParse({ ...examples[id].options, ...discovery(id) }).success, false);
  });
}
test("deployment hostname and project name cannot redirect scope", async () => {
  await assert.rejects(run(env, b => { b.url = "another.vercel.app"; }));
  await assert.rejects(run(env, b => { b.id = "dpl_second"; }));
  await assert.rejects(run(env, undefined, { ...discovery(env), baselineHost: "first.app/other" }));
  await assert.rejects(run(retries, b => { b.accountId = "team_other"; }));
  await assert.rejects(run(retries, b => { b.name = "other"; }));
});
test("canary resolves exact measured pair and pins roles across history", async () => {
  await assert.rejects(run(canary, b => { if (b.rollingRelease) b.rollingRelease.currentDeployment.id = "dpl_other"; }));
  const o = { ...discovery(canary), historyWindows: 2 };
  const { saved } = await run(canary, undefined, o);
  await assert.rejects(run(canary, b => {
    if (b.rollingRelease) b.rollingRelease.currentDeployment.id = "dpl_other";
  }, { ...o, trafficByDeployment: [{ ...o.trafficByDeployment[0], deploymentId: "dpl_other" }, o.trafficByDeployment[1]] }, saved));
});
test("drain name must be unique and verified again in detail", async () => {
  await assert.rejects(run(drain, b => { if (b.drains) b.drains.push({ ...b.drains[0], id: "drn_other" }); }));
  await assert.rejects(run(drain, b => { b.name = "other"; }));
  await assert.rejects(run(drain, b => { b.pagination = {}; }));
});
test("session list must match supervisor IDs exactly and may generate alias", async () => {
  await assert.rejects(run(sandbox, b => { b.commands[0].id = "cmd_other"; }));
  await assert.rejects(run(sandbox, b => { b.commands[0].sessionId = "sbx_other"; }));
  await assert.rejects(run(sandbox, b => { b.commands = Array(33).fill(b.commands[0]); }));
  const o = discovery(sandbox);
  delete o.observations[0].attempt;
  const { data } = await run(sandbox, undefined, o);
  assert.match(data.commands.rows[0].attempt, /^a_[a-f0-9]{24}$/);
  assert.equal(data.commands.rows[0].attempt, data.starts.rows[0].attempt);
});
test("member search rejects fuzzy and incomplete matches", async () => {
  await assert.rejects(run(sso, b => { if (b.members) b.members[0].username += "x"; }));
  await assert.rejects(run(sso, b => { if (b.members) b.pagination.hasNext = true; }));
  await assert.rejects(run(sso, b => { if (b.members) b.members[0].uid = "uid_other"; }), /evidence incomplete/);
  const o = { ...discovery(sso), historyWindows: 2 };
  const { saved } = await run(sso, undefined, o);
  await assert.rejects(run(sso, b => {
    if (b.members) b.members[0].uid = "uid_other";
    if (b.events) b.events[0].principalId = b.events[0].userId = "uid_other";
  }, o, saved), /stamp/);
});
