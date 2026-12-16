import test from "node:test";
import assert from "node:assert/strict";
import { collectors } from "./vercel.mjs";
import { examples } from "./vercel.examples.mjs";

const env = "vercel/broken_env_recovery_check";
const retries = "vercel/deployment_failure_triage";
const canary = "vercel/canary_health_snapshot";
const drain = "vercel/log_drain_health_check";
const sandbox = "vercel/sandbox_incident_inspector";
const sso = "vercel/sso_lockout_diagnosis";

async function analyze(id, change = () => {}, options = examples[id].options) {
  const e = examples[id], c = collectors[id];
  const input = c.config.parse(options);
  for (const [key, value] of Object.entries(c.scope(input, e.now))) assert.equal(e.query[key], value);
  const data = await c.collect(input, {
    now: e.now,
    async get(path, query) {
      assert.equal(query.teamId, "team_demo");
      const response = await e.mock({ path, query });
      response.body.secret = "DO_NOT_EXPORT";
      change(response.body, path, query);
      return response;
    },
  });
  assert.doesNotMatch(JSON.stringify(data), /DO_NOT_EXPORT|team_demo|prj_demo|dpl_|uid_example|evt_demo|sbx_|cmd_demo|API_HOST/);
  const tool = await import("@hugr/" + id.replace("/", "/decision/"));
  return tool.answer.parse(tool.analyze(tool.input.parse(e.query), tool.source.parse(data)));
}

test("build key changes use build.env exclusively", async () => {
  const result = await analyze(env, b => { b.env = ["API_HOST"]; });
  assert.equal(result.decision, "build_deviations");
  assert.equal(result.rows[0].transition, "new");
  await assert.rejects(analyze(env, b => { b.build.env = ["API_HOST=private"]; }));
  await assert.rejects(analyze(env, b => { b.buildSkipped = true; }));
  await assert.rejects(analyze(env, b => { b.ownerId = "team_else"; }));
});
test("deployment uses build error time and loses certainty without it", async () => {
  const result = await analyze(retries);
  assert.equal(result.groups[0].latestAt, examples[retries].now - 501);
  assert.equal(result.persistentProduction.length, 1);
  const missing = await analyze(retries, b => { delete b.buildErrorAt; });
  assert.equal(missing.history, "partial");
  assert.deepEqual(missing.persistentProduction, []);
});
test("deleted attempts and a Git source without a SHA cannot prove retained history", async () => {
  for (const edit of [d => { d.readyState = "DELETED"; }, d => { delete d.gitSource.sha; }]) {
    const answer = await analyze(retries, b => { if (b.deployments) edit(b.deployments[0]); });
    assert.equal(answer.history, "partial");
    assert.deepEqual(answer.persistentProduction, []);
  }
});
test("deployment cursors are bounded and retries join by SHA", async () => {
  const cursor = (examples[retries].now - 450) * 1000;
  const result = await analyze(retries, (b, path, query) => {
    if (!b.deployments) return;
    if (query.until) assert.equal(query.until, String(cursor));
    else {
      b.pagination.next = cursor;
      Object.assign(b.deployments[0], { id: "dpl_retry", uid: "dpl_retry", url: "retry.example.com",
        readyState: "READY", created: cursor + 1000, createdAt: cursor + 1000, ready: cursor + 5000 });
    }
  });
  assert.equal(result.groups[0].status, "recovered");
  await assert.rejects(analyze(retries, b => { if (b.pagination) b.pagination.next = cursor; }));
  await assert.rejects(analyze(retries, b => { delete b.pagination; }));
  await assert.rejects(analyze(retries, b => { if (b.deployments) b.deployments[0].projectId = "prj_other"; }));
});
test("rolling release must match current pair, stage and check scope", async () => {
  const result = await analyze(canary);
  assert.equal(result.comparison, "canary_higher");
  assert.equal(result.canaryChecks.passed, 1);
  await assert.rejects(analyze(canary, b => { if (b.rollingRelease) b.rollingRelease.activeStage.index++; }));
  await assert.rejects(analyze(canary, b => { if (b.runs) b.runs[0].deploymentId = "dpl_first"; }));
});
test("canary runs must have distinct run IDs and repeated check IDs count once as unresolved", async () => {
  const count = async patch => (await analyze(canary, b => {
    if (b.runs) b.runs.push({ ...b.runs[0], id: "retry", conclusion: "failed", ...patch });
  })).canaryChecks;
  assert.deepEqual(await count({}), { passed: 0, failed: 0, unresolved: 1, complete: false });
  assert.deepEqual(await count({ checkId: "other" }), { passed: 1, failed: 1, unresolved: 0, complete: true });
  await assert.rejects(count({ id: "run_demo" }), /out of scope/);
  await assert.rejects(count({ checkId: undefined }), /out of scope/);
});
test("delivery health is independent of per-event matching", async () => {
  const result = await analyze(drain, (b, path, q) => { assert.equal(q.includeDeliveryStats, "true"); });
  assert.equal(result.decision, "gaps");
  assert.equal(result.probe, "negative");
  assert.equal((await analyze(drain, b => { b.teamId = null; })).probe, "negative");
  await assert.rejects(analyze(drain, b => { b.teamId = "team_other"; }));
  await assert.rejects(analyze(drain, b => { b.teamId = null; b.ownerId = "team_other"; }));
  assert.equal((await analyze(drain, b => { delete b.deliveryStats; })).probe, "unknown");
  await assert.rejects(analyze(drain, b => { b.projectIds.push("prj_other"); }));
});
test("command start excludes queue and null exit never proves running", async () => {
  const result = await analyze(sandbox);
  assert.deepEqual(result.aboveLimit, ["attempt1"]);
  assert.equal(result.attempts[0].executionSeconds, 210);
  const options = structuredClone(examples[sandbox].options);
  options.commands[0].state = "unknown";
  assert.equal((await analyze(sandbox, undefined, options)).attempts[0].status, "unknown_state");
  await assert.rejects(analyze(sandbox, b => { b.command.sessionId = "sbx_else"; }));
});
test("SSO does not infer outcome, delegation, missing events or truncated pages", async () => {
  const result = await analyze(sso);
  assert.equal(result.outcome, "unknown");
  assert.equal(result.membershipAtAttempt, "confirmed");
  assert.equal((await analyze(sso, b => { b.events = []; })).attempt, "unknown");
  await assert.rejects(analyze(sso, b => { b.events[0].viaIds = ["app"]; }));
  await assert.rejects(analyze(sso, b => { b.events = Array(20).fill(b.events[0]); }));
});
test("reject injected paths, extra host keys, upstream failures", async () => {
  assert.equal(collectors[env].config.safeParse({ ...examples[env].options, baselineId: "dpl_../admin" }).success, false);
  for (const [id, c] of Object.entries(collectors)) {
    assert.equal(c.config.safeParse({ ...examples[id].options, url: "elsewhere" }).success, false);
    await assert.rejects(analyze(id, () => { throw new Error("rate limited"); }), /rate limited/);
    const e = examples[id];
    await assert.rejects(c.collect(c.config.parse(e.options), { now: e.now, async get(path, query) {
      const result = await e.mock({ path, query });
      result.headers.set("link", '<next>; rel="next"');
      return result;
    } }), /out of scope/);
  }
});

test("deployment scan separates page and in-window attempt budgets and never dates a retry by creation", async () => {
  const ms = age => (examples[retries].now - age) * 1000;
  const scan = async ({ more = false, recent = false, ready = ms(400) } = {}) => {
    let pages = 0;
    const result = await analyze(retries, b => {
      if (!b.deployments) return;
      pages++;
      const [failure] = b.deployments;
      const retry = { ...failure, id: "dpl_retry", readyState: "READY", createdAt: ms(900), ready };
      if (pages === 1) {
        for (let i = 0; i < 47; i++) b.deployments.push({ ...retry, id: "dpl_past" + i, ready: recent ? ms(550) : ms(700) });
      } else b.deployments = [{ ...retry, id: "dpl_retry" + pages }];
      b.pagination = { count: b.deployments.length, next: pages === 1 || more ? ms(800 + pages) : null };
    });
    assert.equal(pages, more ? 8 : 2);
    return result;
  };
  const ok = await scan();
  assert.equal(ok.history, "complete");
  assert.equal(ok.observedFailures, 1);
  assert.equal(ok.groups.length, 1);
  assert.equal(ok.groups[0].status, "recovered");
  assert.equal(ok.groups[0].latestAt, ms(400) / 1000);
  for (const options of [{ more: true }, { recent: true }, { ready: null }]) {
    const limited = await scan(options);
    assert.equal(limited.history, "partial");
    assert.equal(limited.groups[0].status, "unknown");
    assert.deepEqual(limited.persistentProduction, []);
  }
});

test("failure detail reads stop before transport exhaustion, including project name resolution", async () => {
  const e = examples[retries], c = collectors[retries];
  const { projectId, ...options } = e.options;
  const { body: { deployments: [row] } } = await e.mock({ path: "/v7/deployments" });
  const { body: detail } = await e.mock({ path: "/v13/deployments/dpl_first" });
  let calls = 0;
  const data = await c.collect(c.config.parse({ ...options, projectName: "store" }), {
    now: e.now, async get(path) {
      calls++;
      if (path === "/v9/projects/store") return { body: { accountId: options.teamId, name: "store", id: projectId } };
      if (path === "/v7/deployments") return { body: {
        deployments: Array.from({ length: 31 }, (_, i) => ({ ...row, id: "dpl_failure" + i })),
        pagination: { count: 31, next: null },
      } };
      return { body: { ...detail, id: path.split("/").at(-1) } };
    },
  });
  assert.equal(calls, 32);
  assert.equal(data.attempts.length, 30);
  assert.equal(data.coverage, "partial");
});

test("Later production build highlights cleared deviations without changing the original transition", async () => {
  const o = { ...examples[env].options, laterId: "dpl_third" };
  const third = (b, path) => {
    if (path.endsWith("/dpl_third")) Object.assign(b, {
      id: o.laterId, buildingAt: (o.through - 10) * 1000, build: { env: ["API_HOST"] },
    });
  };
  const result = await analyze(env, third, o);
  assert.deepEqual(result.rows, [{ key: "service", required: true, baseline: "present",
    revised: "absent", transition: "new", later: "present" }]);
  assert.deepEqual(result.clearedAtLaterBuild, ["service"]);
  assert.equal(result.decision, "build_deviations");
  const pair = await analyze(env);
  assert.equal(pair.rows[0].later, "unknown");
  assert.equal(pair.clearedAtLaterBuild, undefined);
  await assert.rejects(analyze(env, third, { ...o, through: o.through - 20 }));
  await assert.rejects(analyze(env, (b, path) => {
    if (path.endsWith("/dpl_third")) b.id = o.laterId;
  }, o));
  await assert.rejects(analyze(env, third, { ...o, laterId: o.baselineId }));
});

test("Session command discovery preserves supervised pairs and excludes unpaired attempts from limits", async () => {
  const { commands, ...scope } = examples[sandbox].options;
  const options = { ...scope, discoverCommands: true, observations: commands };
  const list = b => {
    const first = { ...b.command, startedAt: (scope.capturedAt - 130) * 1000 };
    b.commands = [{ ...first, id: "cmd_other" }, first];
  };
  const result = await analyze(sandbox, list, options);
  assert.equal(result.selection, "partial");
  assert.deepEqual(result.aboveLimit, ["attempt1"]);
  assert.equal(result.attempts[0].executionSeconds, 130);
  assert.equal(result.unmatchedStarts.length, 1);
  assert.match(result.unmatchedStarts[0], /^a_[a-f0-9]{24}$/);
  const missing = { ...commands[0], id: "cmd_missing", attempt: "attempt2" };
  const partial = await analyze(sandbox, list, { ...options, observations: [...commands, missing] });
  assert.deepEqual(partial.aboveLimit, ["attempt1"]);
  assert.equal(partial.attempts[1].status, "start_unavailable");
  await assert.rejects(analyze(sandbox, list, { ...options, observations: [
    { ...commands[0], attempt: result.unmatchedStarts[0] },
  ] }));
  await assert.rejects(analyze(sandbox, b => { list(b); b.commands[0].sessionId = "sbx_wrong"; }, options));
});

test("Independent SSO denial requires one exact event, team, principal and second", async () => {
  const o = examples[sso].options;
  const denied = { teamId: o.teamId, userId: o.userId, eventId: "evt_demo", at: o.at, outcome: "failure" };
  const lookup = idpResults => analyze(sso, undefined, { ...o, idpResults });
  const result = await lookup([denied]);
  assert.equal(result.membershipAtAttempt, "confirmed");
  assert.equal(result.outcome, "failure");
  assert.equal((await lookup([{ ...denied, outcome: "success" }])).outcome, "success");
  for (const change of [{ userId: "other" }, { teamId: "team_other" }, { eventId: "other" }, { at: o.at - 1 }]) {
    assert.equal((await lookup([{ ...denied, ...change }])).outcome, "unknown");
  }
  assert.equal((await lookup([denied, denied])).outcome, "unknown");
  await assert.rejects(lookup([{ ...denied, token: "private" }]));
});
