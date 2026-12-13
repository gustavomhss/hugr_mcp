import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import { collectors } from "./vercel.mjs";
import { tasks } from "./vercel.examples.mjs";

async function run(key, edit = () => {}, simulate = () => {}) {
  const id = "vercel/" + key;
  const entry = collectors[id], task = tasks[id];
  const options = structuredClone(task.options);
  edit(options);
  const input = entry.config.parse(options);
  const io = { now: task.now };
  let reads = 0;
  if (entry.kind !== "local") io.get = async (path, query) => {
    assert.ok(++reads <= 32);
    assert.equal(query.teamId, input.teamId);
    const response = await task.mock({ path, query });
    simulate(response.body, path, query, response.headers);
    return response;
  };
  const data = await entry.collect(input, io);
  assert.deepEqual(entry.answer.parse(data), data);
  assert.ok(JSON.stringify(data).length <= 19500);
  assert.doesNotMatch(JSON.stringify(data), /PRIVATE|team_demo|prj_demo|dpl_|hook_a|cert_a|old_ui/);
  return data;
}

for (const [id, entry] of Object.entries(collectors)) {
  test(id + " validates both schemas and the operator decision", async () => {
    z.toJSONSchema(entry.config, { io: "input" });
    z.toJSONSchema(entry.answer, { io: "output" });
    const answer = await run(id.split("/")[1]);
    for (const [field, expected] of Object.entries(tasks[id].expected)) {
      assert.deepEqual(field.split(".").reduce((value, key) => value[key], answer), expected);
    }
    assert.equal(entry.config.safeParse({ ...tasks[id].options, extra: "PRIVATE" }).success, false);
  });
}

test("Group pages require distinct cursors, exact IDs and scoped counts", async () => {
  const key = "access_group_restructure_audit";
  const page = (r, p, q) => {
    if (!p.endsWith("ag_target/projects")) return;
    if (q.next === "next") {
      r.projects = [{ ...r.projects[0], project: { name: "c" }, projectId: "prj_c", role: "PROJECT_VIEWER" }];
      r.pagination.count = 1;
    } else r.pagination.next = "next";
  };
  const answer = await run(key, o => { delete o.plan; }, page);
  assert.equal(answer.coverage[1].destinationComplete, true);
  assert.deepEqual(answer.rows.map(r => r.state), ["difference", "difference"]);
  await assert.rejects(run(key, undefined, r => { if (r.projects) r.pagination.next = "same"; }));
  await assert.rejects(run(key, undefined, r => { if (r.teamId) r.teamId = "team_other"; }));
});

test("Incomplete artifact inventories leave missing bytes unknown and retain measured growth", async () => {
  const key = "artifact_storage_audit";
  const answer = await run(key, o => { o.revised.complete = false; });
  assert.equal(answer.netBytes, null);
  assert.equal(answer.knownGrowth, 30);
  assert.equal(answer.rows[1].state, "unknown_destination");
  assert.equal(answer.rows[1].delta, null);
  await assert.rejects(run(key, o => { o.revised.project = "other"; }));
  await assert.rejects(run(key, o => { o.revised.rows.push(o.revised.rows[0]); }));
});

test("Exclude unrelated build profiles and refuse sparse stage estimates", async () => {
  const answer = await run("build_cache_health", o => {
    o.records[0].profile = "other";
    o.records[3].cache = "hit";
  });
  assert.equal(answer.excluded, 1);
  assert.equal(answer.rows[0].deltaSeconds, null);
  assert.equal(answer.rows[0].samples, 2);
  assert.equal(answer.cache, "hit");
});

test("Alias identity, revision and deployment are independent", async () => {
  const key = "canary_rollback_context";
  const answer = await run(key, undefined, (r, p) => {
    if (p.includes("/aliases/")) r.deploymentId = null;
    if (p.endsWith("/dpl_a")) delete r.gitSource.sha;
  });
  assert.deepEqual(answer.rows.map(r => r.state), ["inconclusive", "inconclusive"]);
  await assert.rejects(run(key, undefined, (r, p) => { if (p.endsWith("/dpl_b")) r.projectId = "prj_other"; }));
  await assert.rejects(run(key, undefined, (r, p) => { if (p.includes("/aliases/")) r.uid = "other"; }));
});

test("Checks use the latest attempt only within the designated deployment", async () => {
  const key = "check_gated_promotion";
  const result = await run(key, undefined, r => {
    if (r.runs) {
      const b = r.runs[1];
      r.runs = [b, { ...b, id: "retry", createdAt: b.createdAt + 10000,
        startedAt: b.startedAt + 10000, updatedAt: b.startedAt + 70000, completedAt: b.startedAt + 70000, conclusion: "succeeded" }];
    }
  });
  assert.equal(result.rows[0].result, "missing");
  assert.deepEqual(result.unresolved, ["A"]);
  assert.equal(result.rows[1].overBudget, false);
  assert.equal(result.rows[1].attempts, 2);
  await assert.rejects(run(key, undefined, r => { if (r.gitSource) r.gitSource.sha = "c".repeat(40); }));
  await assert.rejects(run(key, undefined, r => { if (r.runs) r.runs[1].deploymentId = "dpl_other"; }));
  await assert.rejects(run(key, undefined, r => { if (r.runs) r.pagination = { next: 1 }; }));
});

test("Anonymous fingerprints must share a convention and never leave the host", async () => {
  const key = "edge_config_investigation";
  const result = await run(key, o => { o.revised.complete = false; o.revised.rows[0].fingerprint = "f".repeat(64); });
  assert.equal(result.netKeys, null);
  assert.deepEqual(result.rows.map(r => r.state), ["changed", "unknown_destination", "added"]);
  assert.doesNotMatch(JSON.stringify(result), /ffff/);
  await assert.rejects(run(key, o => { o.revised.convention = "other"; }));
});

test("Partial flag discovery cannot establish additions and arbitrary values never leak", async () => {
  const key = "feature_flag_deployment_state";
  const result = await run(key, undefined, r => {
    if (r.status?.deploymentId === "dpl_a") r.status.flagCount++;
    if (r.status?.deploymentId === "dpl_b") r.flags[0].defaultValue = "PRIVATE";
  });
  assert.deepEqual(result.unexpected, []);
  assert.equal(result.rows[0].before, "unknown");
  assert.equal(result.rows[1].state, "unverified");
  await assert.rejects(run(key, o => { o.plan.environment = "staging"; }));
  await assert.rejects(run(key, undefined, r => { if (r.flags) r.status.projectId = "prj_other"; }));
});

test("Historical approval joins exclude future approvals, incomplete records and wrong projects", async () => {
  const key = "firewall_bypass_audit";
  const result = await run(key, o => { o.approvals[0].approvedAt = o.capture.at + 1; o.approvals[0].expiresAt = null; });
  assert.equal(result.rows[0].approval, "missing");
  assert.equal(result.rows[0].owner, null);
  const partial = await run(key, o => { o.approvalsComplete = false; });
  assert.equal(partial.rows[0].approval, "incomplete_history");
});

test("Overlapping or absent policy windows yield no presumed compliance", async () => {
  const result = await run("firewall_incident_state", o => { o.policies[0].end++; });
  assert.equal(result.rows[0].state, "inconclusive");
  assert.equal(result.rows[1].after.required, null);
  assert.equal(result.rows[1].after.observed, false);
});

test("Route history uses field-specific comparisons, exact scope and order-independent sets", async () => {
  const key = "route_exposure_audit";
  const old = await run(key, o => { o.baseline.rows[0].methods = ["POST"]; });
  assert.equal(old.rows[0].methods, "persistent");
  const absent = await run(key, o => { o.baseline.rows = []; });
  assert.equal(absent.rows[0].methods, "without_history");
  await assert.rejects(run(key, o => { o.revised.manifest = "another"; }));
});

test("A newly bound certificate clears the old warning, an unknown binding cannot", async () => {
  const key = "ssl_cert_health";
  const switched = await run(key, o => { o.inventory.services[0].boundId = "cert_b"; });
  assert.deepEqual(switched.review, []);
  assert.equal(switched.rows[0].registeredOnly.length, 1);
  const unknown = await run(key, o => { o.inventory.services[0].boundId = null; });
  assert.equal(unknown.rows[0].state, "unknown_binding");
  await assert.rejects(run(key, undefined, r => { r.id = "wrong"; }));
});

test("Webhook event omissions stay pending and conflicting or wrong-team evidence is rejected", async () => {
  const key = "webhook_registration_check";
  const result = await run(key, o => { delete o.destinations[0].confirmedAbsent; }, rows => { rows[0].url = "PRIVATE"; });
  assert.deepEqual(result.rows[0].missing, []);
  assert.deepEqual(result.rows[0].pending, ["deployment.error"]);
  await assert.rejects(run(key, undefined, rows => { rows[0].ownerId = "team_else"; }));
  await assert.rejects(run(key, undefined, rows => { rows[0].events.push("deployment.error"); }));
  await assert.rejects(run(key, undefined, (rows, path, query, headers) => { headers.link = "next"; }));
});

test("A supplied event snapshot needs no token and resolves only explicit evidence", async () => {
  const key = "vercel/webhook_registration_check";
  const { options, now } = tasks[key];
  const entry = collectors[key];
  const input = structuredClone(options);
  delete input.destinations[0].confirmedAbsent;
  input.snapshot = { teamId: input.teamId, projectId: input.projectId, at: now,
    subscriptions: [{ webhookId: "hook_a", events: [
      { event: "deployment.ready", status: "present" }, { event: "deployment.error", status: "confirmed_absent" },
      { event: "deployment.created", status: "present" },
    ] }] };
  assert.equal(entry.kindFor(entry.config.parse(input)), "local");
  const first = await entry.collect(input, { now });
  assert.deepEqual(first.rows[0].missing, ["deployment.error"]);
  assert.deepEqual(first.rows[0].extra, ["deployment.created"]);
  input.snapshot.subscriptions[0].events.splice(1, 1);
  const second = await entry.collect(input, { now });
  assert.deepEqual(second.rows[0].pending, ["deployment.error"]);
  input.snapshot.projectId = "prj_other";
  assert.equal(entry.config.safeParse(input).success, false);
});

test("Complete group inventories find two unchanged role deviations without inventing a transition", async () => {
  const key = "access_group_restructure_audit";
  const state = { complete: true, members: [], projects: [{ id: "prj_a", role: "PROJECT_VIEWER" }] };
  function approved(o) {
    delete o.plan;
    o.approvedGroups = { ...o, before: state, after: state };
  }
  function sameRole(body) {
    if (body.accessGroupId) body.projectsCount = 1;
    if (body.projects) {
      body.projects = [{ projectId: "prj_a", role: "ADMIN" }];
      body.pagination.count = 1;
    }
  }
  const answer = await run(key, approved, sameRole);
  assert.deepEqual(answer.rows, []);
  const subject = answer.stateDifferences[0].subject;
  assert.match(subject, /^ref_[a-f0-9]{24}$/);
  assert.deepEqual(answer.stateDifferences, ["source", "destination"].map(group =>
    ({ group, type: "projects", subject, expected: "PROJECT_VIEWER", observed: "ADMIN" })));
  const partial = await run(key, o => { o.plan = []; }, sameRole);
  assert.deepEqual(partial.rows, []);
  assert.equal(partial.stateDifferences, undefined);
  const omissions = await run(key, approved, (body, path) => {
    if (body.projects) { body.projects = []; body.pagination.count = 0; }
    if (path.endsWith("ag_source")) body.projectsCount = 0;
  });
  assert.deepEqual(omissions.stateDifferences.map(r => r.observed), [null, "unknown"]);
});

test("Active attempts use a lower bound from start, queue waits never spend execution budget", async () => {
  const key = "check_gated_promotion", nowMs = tasks["vercel/" + key].now * 1000;
  const attempts = elapsed => body => {
    if (!body.runs) return;
    for (const r of body.runs) {
      delete r.completedAt;
      delete r.conclusion;
      delete r.startedAt;
      r.status = "queued";
      r.createdAt = nowMs - 120000;
    }
    body.runs[0].status = "running";
    if (elapsed !== null) body.runs[0].startedAt = nowMs - elapsed;
  };
  const answer = await run(key, undefined, attempts(90000));
  assert.deepEqual(answer.unresolved, ["A", "B"]);
  assert.deepEqual(answer.late, ["A"]);
  const [a, b] = answer.rows;
  assert.deepEqual([a.result, a.elapsedMs, a.minimumElapsedMs, a.minimumOverrunMs, a.overBudget],
    ["running", null, 90000, 30000, true]);
  assert.deepEqual([b.result, b.minimumQueueMs, b.minimumElapsedMs, b.overBudget], ["queued", 120000, undefined, null]);
  for (const elapsed of [60000, null, -999]) {
    const result = await run(key, undefined, attempts(elapsed));
    assert.deepEqual(result.late, []);
    assert.equal(result.rows[0].overBudget, null);
    assert.equal(result.rows[0].minimumElapsedMs, elapsed === null ? undefined : Math.max(0, elapsed));
  }
  const tied = await run(key, undefined, body => {
    attempts(90000)(body);
    if (body.runs) body.runs.push({ ...body.runs[0], id: "second" });
  });
  assert.equal(tied.rows[0].result, "ambiguous");
  assert.deepEqual(tied.late, []);
});

test("Full manifests distinguish persistent default drift from changes and incomplete evidence", async () => {
  const key = "feature_flag_deployment_state";
  const state = { complete: true, defaults: [{ slug: "checkout", defaultValue: false }] };
  const approved = o => { o.plan.changes = { before: state, after: state }; };
  function enabled(body) {
    if (!body.flags) return;
    body.flags = [{ slug: "checkout", defaultValue: true }];
    body.status.flagCount = 1;
  }
  const answer = await run(key, approved, enabled);
  assert.deepEqual(answer.rows, []);
  assert.deepEqual(answer.unexpected, []);
  const flag = answer.stateDifferences[0].flag;
  assert.match(flag, /^ref_[a-f0-9]{24}$/);
  assert.deepEqual(answer.stateDifferences, [{ flag, expectedBefore: "off", expectedAfter: "off",
    before: "on", after: "on", state: "persistent" }]);
  const partial = await run(key, o => { o.plan.changes = []; }, enabled);
  assert.deepEqual(partial.rows, []);
  assert.equal(partial.stateDifferences, undefined);
  const omitted = await run(key, approved, body => {
    if (!body.flags) return;
    body.flags = [];
    body.status.flagCount = body.status.deploymentId === "dpl_a" ? 1 : 0;
  });
  assert.deepEqual(omitted.stateDifferences, [{ flag, expectedBefore: "off", expectedAfter: "off",
    before: "unknown", after: "absent", state: "unverified" }]);
});

test("Outside-manifest routes require explicit coverage to infer additions or removals", async () => {
  const key = "route_exposure_audit";
  const support = { route: "support", methods: null, destination: null, type: null };
  for (const complete of [true, false, undefined]) {
    const result = await run(key, o => {
      if (complete !== undefined) o.baseline.complete = o.revised.complete = complete;
      o.revised.rows = [...o.approved, support];
      o.baseline.rows.push({ ...support, route: "past" });
      for (const report of [o.baseline, o.revised]) report.rows.push({ ...support, route: "both" });
    });
    assert.equal(result.baselineComplete, complete === true);
    assert.equal(result.revisedComplete, complete === true);
    assert.deepEqual(result.rows, [{ route: "orders", methods: "aligned", type: "aligned", destination: "aligned",
      missing: [], extra: [] }]);
    assert.deepEqual(result.outsideManifest, [{ route: "both", state: "persistent" },
      { route: "past", state: complete ? "resolved" : "unknown" },
      { route: "support", state: complete ? "new" : "without_history" }]);
  }
  await assert.rejects(run(key, o => { o.baseline.complete = "true"; }));
});
