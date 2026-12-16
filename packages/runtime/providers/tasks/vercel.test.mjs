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
    if (path.startsWith("/v13/deployments/")) assert.equal(query.withGitRepoInfo, "true");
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

test("Large artifact manifests retain directional totals and a bounded remainder", async () => {
  const key = "artifact_storage_audit";
  function setup(o, n = 80) {
    o.baseline.rows = Array.from({ length: n }, (_, i) => ({ key: "k" + i, label: "js", bytes: 100 }));
    o.revised.rows = o.baseline.rows.map((r, i) => ({ ...r, bytes: i === 79 ? 1000 : i < 3 ? 0 : 100 }));
  }
  const answer = await run(key, setup);
  assert.deepEqual(answer.byLabel, [{ label: "js", knownGrowth: 900, knownShrinkage: 300, knownDelta: 600 }]);
  assert.equal(answer.netBytes, 600);
  assert.equal(answer.rows[0].key, "k79");
  assert.deepEqual(answer.remainder, { files: 56, unknown: 0, knownDelta: 0, netBytes: 0 });
  const partial = await run(key, o => {
    setup(o, 512);
    o.revised.complete = false;
    o.revised.rows.pop();
    for (const r of o.revised.rows) r.bytes++;
  });
  assert.equal(partial.netBytes, null);
  assert.deepEqual(partial.remainder, { files: 488, unknown: 1, knownDelta: 487, netBytes: null });
  await assert.rejects(run(key, o => setup(o, 513)));
});

test("Same cache stage medians require three earlier matching observations", async () => {
  function setup(o) {
    o.build = "j7";
    o.records = Array.from({ length: 8 }, (_, i) => ({ ...o.records[0], build: "j" + i,
      at: o.records[0].at + i, cache: i < 4 ? "hit" : "miss",
      stages: [{ stage: "compile", seconds: i < 4 ? 10 : i === 7 ? 62 : 60 }] }));
  }
  const key = "build_cache_health";
  const result = await run(key, setup);
  assert.equal(result.rows[0].deltaSeconds, 52);
  assert.deepEqual(result.rows[0].sameCache, { samples: 3, medianSeconds: 60, deltaSeconds: 2 });
  const sparse = await run(key, o => { setup(o); o.records[4].stages[0].stage = "install"; });
  assert.deepEqual(sparse.rows[0].sameCache, { samples: 2, medianSeconds: null, deltaSeconds: null });
  assert.equal((await run(key)).rows[0].sameCache, undefined);
});

test("Rollout and alias rereads suspend joint agreement on any reference change", async () => {
  const key = "canary_rollback_context";
  for (const field of ["stage", "configuredPercent", "canary", "stable", "alias", "none"]) {
    let releases = 0, aliases = 0;
    const answer = await run(key, undefined, (r, path) => {
      if (path.includes("/aliases/")) r.deploymentId = ++aliases === 2 && field === "alias" ? "dpl_b" : "dpl_a";
      if (!r.rollingRelease) return;
      const roll = r.rollingRelease;
      roll.activeStage.targetPercentage = 5;
      if (++releases === 1) return;
      if (field === "stage") roll.activeStage.index++;
      if (field === "stage" || field === "configuredPercent") roll.activeStage.targetPercentage = 20;
      if (field === "canary") roll.canaryDeployment.id = "dpl_new";
      if (field === "stable") roll.currentDeployment.id = "dpl_new";
    });
    assert.equal(releases, 2);
    assert.equal(aliases, 2);
    assert.equal(answer.stability, field === "none" ? "stable" : "unstable");
    if (field === "stage") {
      assert.deepEqual([answer.stage, answer.configuredPercent], [0, 5]);
      assert.deepEqual([answer.final.stage, answer.final.configuredPercent], [1, 20]);
    }
    assert.equal(answer.agreement, field === "none" ? true : null);
    assert.deepEqual(answer.conflicts, field === "none" ? [] : null);
    assert.deepEqual(answer.changed, field === "none" ? [] : field === "stage" ? ["stage", "configuredPercent"] : [field]);
  }
});

test("Edge changes are reconciled only against a matching release plan", async () => {
  const key = "edge_config_investigation";
  function setup(o) {
    o.plan = { project: o.project, before: "v1", after: "v2", convention: "teamV1",
      changes: [{ key: "A", operation: "changed" }, { key: "B", operation: "removed" }] };
  }
  const answer = await run(key, setup);
  assert.deepEqual(answer.assessment, [
    { key: "A", expected: "changed", result: "not_applied" },
    { key: "B", expected: "removed", result: "planned" },
    { key: "C", expected: null, result: "unexpected" },
  ]);
  assert.doesNotMatch(JSON.stringify(answer), /fingerprint|11111111/);
  const partial = await run(key, o => { setup(o); o.revised.complete = false; });
  assert.equal(partial.assessment[1].result, "unverified");
  for (const k of ["project", "before", "after", "convention"]) {
    await assert.rejects(run(key, o => { setup(o); o.plan[k] = "other"; }));
  }
});

test("Approval scope revision is independent of temporal validity and owner", async () => {
  const key = "firewall_bypass_audit";
  const review = revision => run(key, o => {
    o.capture.exceptions[0].revision = "v2";
    o.approvals[0].expiresAt = o.capture.at + 100;
    if (revision) o.approvals[0].revision = revision;
  });
  const old = await review("v1");
  assert.equal(old.rows[0].approval, "current");
  assert.equal(old.rows[0].scopeMatch, false);
  assert.deepEqual(old.review, ["E"]);
  assert.deepEqual((await review("v2")).review, []);
  assert.deepEqual((await review()).review, ["E"]);
  const noOwner = await run(key, o => {
    o.capture.exceptions[0].revision = "v2";
    Object.assign(o.approvals[0], { revision: "v2", owner: null, expiresAt: o.capture.at + 100 });
  });
  assert.deepEqual(noOwner.review, ["E"]);
});

test("Resolution identifies which observed policy or control value changed", async () => {
  const key = "firewall_incident_state";
  for (const [field, reason] of [["control", "control_changed"], ["policy", "requirement_changed"]]) {
    const answer = await run(key, o => {
      if (field === "control") o.revised.controls[1].value = true;
      else o.policies[1].controls[1].value = false;
    });
    assert.equal(answer.rows[1].state, "resolved");
    assert.equal(answer.rows[1].resolution, reason);
    assert.equal(answer.rows[2].resolution, undefined);
  }
  assert.equal((await run(key)).rows[1].resolution, undefined);
});

test("Certificate alternatives quantify handoff gaps without clearing binding review", async () => {
  const key = "ssl_cert_health";
  const now = tasks["vercel/" + key].now;
  const check = start => run(key, o => {
    o.by = now + 8 * 3600;
    o.inventory.services[0].certificates[1].validFrom = start;
  }, r => { if (r.id === "cert_a") r.expiresAt = (now + 7200) * 1000; });
  const gap = await check(now + 10800);
  assert.deepEqual(gap.review, ["checkout"]);
  assert.deepEqual(gap.rows[0].alternatives, [{ gapMs: 3600000, overlap: false,
    expiresAfterShift: true, coversThroughShift: false }]);
  const ready = await check(now - 100);
  assert.deepEqual(ready.review, ["checkout"]);
  assert.deepEqual(ready.rows[0].alternatives, [{ gapMs: 0, overlap: true,
    expiresAfterShift: true, coversThroughShift: true }]);
  assert.equal((await check(null)).rows[0].alternatives[0].coversThroughShift, null);
});

test("Webhook absence confirmations expire independently at the operator deadline", async () => {
  const key = "webhook_registration_check";
  const now = tasks["vercel/" + key].now;
  function setup(o) {
    const d = o.destinations[0];
    d.expected = ["a", "b"];
    d.confirmedAbsent = { validSeconds: 3600, checks: [{ event: "a", checkedAt: now - 900 },
      { event: "b", checkedAt: now - 7200 }] };
  }
  const result = await run(key, setup);
  assert.deepEqual(result.rows[0].missing, ["a"]);
  assert.deepEqual(result.rows[0].pending, ["b"]);
  const expired = await run(key, o => { setup(o); o.destinations[0].confirmedAbsent.validSeconds = 900; });
  assert.deepEqual(expired.rows[0].pending, ["a", "b"]);
  const legacy = await run(key, o => { o.destinations[0].confirmedAbsent = ["deployment.error"]; });
  assert.deepEqual(legacy.rows[0].pending, ["deployment.error"]);
  await assert.rejects(run(key, o => { setup(o); o.destinations[0].confirmedAbsent.checks[0].checkedAt = now + 1; }));
});

test("Group assignment totals include differences past the 88 row limit", async () => {
  const compare = members => run("access_group_restructure_audit", o => { delete o.plan; }, (r, path, q) => {
    const [, , , group, type] = path.split("/");
    if (!type) return Object.assign(r, { membersCount: members, projectsCount: 20 });
    const start = Number(q.next ?? 0), total = type === "members" ? members : 20;
    const count = Math.min(10, total - start);
    r[type] = Array.from({ length: count }, (_, i) => type === "members"
      ? { uid: group + (start + i), teamRole: "MEMBER" }
      : { projectId: "prj_" + group + (start + i), role: "ADMIN" });
    r.pagination = { count, next: start + count < total ? String(start + count) : null };
  });
  const answer = await compare(25);
  assert.ok(answer.coverage.every(c => c.sourceComplete && c.destinationComplete));
  assert.equal(answer.rows.length, 88);
  assert.deepEqual(answer.rowSummary, { totalRows: 90, omittedRows: 2,
    byState: { planned: 0, unexpected: 0, unverified: 0, not_applied: 0, difference: 90 } });
  const exact = await compare(24);
  assert.equal(exact.rows.length, 88);
  assert.equal(exact.rowSummary, undefined);
});

test("Build stage union keeps current timings above 24 distinct stages", async () => {
  const compare = n => run("build_cache_health", o => {
    o.records.forEach((build, i) => {
      build.stages = Array.from({ length: i === 3 ? n : 6 }, (_, j) => ({ stage: "stage" + i + j, seconds: j }));
    });
  });
  const answer = await compare(7);
  assert.deepEqual(answer.rowSummary, { totalRows: 25, omittedRows: 1 });
  assert.equal(answer.rows.length, 24);
  assert.deepEqual(answer.rows.slice(0, 7).map(r => r.seconds), [0, 1, 2, 3, 4, 5, 6]);
  assert.ok(answer.rows.every(r => r.deltaSeconds === null && r.samples === (r.seconds === null ? 1 : 0)));
  const exact = await compare(6);
  assert.equal(exact.rows.length, 24);
  assert.equal(exact.rowSummary, undefined);
});

test("Flag plan totals include transitions beyond 96 discovered definitions", async () => {
  const compare = slug => run("feature_flag_deployment_state", o => {
    o.plan.changes = slug ? [{ slug, from: "absent", to: "on" }] : [];
  }, r => {
    if (!r.flags) return;
    r.status.flagCount = 48;
    r.flags = Array.from({ length: 48 }, (_, i) => ({ slug: r.status.deploymentId + i, defaultValue: true }));
  });
  const exact = await compare();
  assert.equal(exact.rows.length, 96);
  assert.equal(exact.rowSummary, undefined);
  for (const slug of ["aaaa", "zzzz"]) {
    const answer = await compare(slug);
    assert.equal(answer.rows.length, 96);
    assert.deepEqual(answer.rowSummary, { totalRows: 97, omittedRows: 1,
      byState: { planned: 0, unexpected: 96, unverified: 0, not_applied: 1 } });
    assert.deepEqual(answer.unexpected, exact.unexpected);
    assert.equal(answer.rows[0].state, slug === "aaaa" ? "not_applied" : "unexpected");
  }
});

test("Omitted webhook events require current independent confirmation of absence", async () => {
  const key = "webhook_registration_check", id = "vercel/" + key;
  assert.match(collectors[id].description, /current independent check confirms absence, even for an omitted hook/);
  const answer = await run(key, o => {
    o.destinations = ["chat", "email"].map((destination, i) => ({
      destination, webhookId: "hook_" + i, expected: ["deployment.error"],
      confirmedAbsent: { validSeconds: 60, checks: [{ event: "deployment.error", checkedAt: tasks[id].now - 60 + i }] },
    }));
  }, hooks => { hooks.length = 0; });
  assert.deepEqual(answer.rows, [
    { destination: "chat", observed: false, shared: [], extra: [], missing: [], pending: ["deployment.error"] },
    { destination: "email", observed: false, shared: [], extra: [], missing: ["deployment.error"], pending: [] },
  ]);
});

test("canary scenarios distinguish a same-revision rebuild from an alias to the canary", async () => {
  const key = "canary_rollback_context";
  assert.deepEqual((await run(key)).scenarios, {
    topology: "split", ifStageMatched: false, ifAliasMatched: true, differentBuildSameRevision: ["alias"],
  });
  const aliased = await run(key, undefined, (r, p) => {
    if (p.includes("/aliases/")) r.deploymentId = "dpl_canary";
    if (p.endsWith("/dpl_canary")) r.gitSource.sha = "b".repeat(40);
    if (p.endsWith("/dpl_a")) delete r.gitSource.sha;
  });
  assert.deepEqual(aliased.scenarios, {
    topology: "alias_to_canary", ifStageMatched: false, ifAliasMatched: null, differentBuildSameRevision: [],
  });
  const unset = await run(key, undefined, (r, p) => { if (p.includes("/aliases/")) r.deploymentId = null; });
  assert.deepEqual(unset.scenarios, {
    topology: "alias_unassigned", ifStageMatched: null, ifAliasMatched: true, differentBuildSameRevision: [],
  });
});

test("two matching unapproved references do not establish an approved deployment, and drift cancels simulations", async () => {
  const key = "canary_rollback_context";
  const mismatch = await run(key, undefined, r => {
    if (r.rollingRelease) r.rollingRelease.currentDeployment.id = "dpl_b";
  });
  assert.deepEqual(mismatch.scenarios, {
    topology: "shared_stable", ifStageMatched: false, ifAliasMatched: false,
    differentBuildSameRevision: ["stage", "alias"],
  });
  let reads = 0;
  const drift = await run(key, undefined, (r, p) => {
    if (p.includes("/aliases/") && ++reads === 2) r.deploymentId = "dpl_a";
  });
  assert.deepEqual(drift.scenarios, {
    topology: "changed_during_read", ifStageMatched: null, ifAliasMatched: null, differentBuildSameRevision: [],
  });
});

test("Group pair impact separates membership and role effects, including the hidden cross term", async () => {
  const compare = partial => run("access_group_restructure_audit", undefined, (body, path) => {
    const target = path.includes("ag_target");
    if (body.accessGroupId) {
      body.membersCount = target ? 2 : partial ? 2 : 1;
      body.projectsCount = target ? 2 : 1;
    }
    if (body.members) body.members = target ? [{ uid: "who", teamRole: "MEMBER" }, { uid: "PRIVATE", teamRole: "OWNER" }]
      : [{ uid: "who", teamRole: "BILLING" }];
    if (body.projects) body.projects = target ? [{ projectId: "prj_a", role: "ADMIN" }, { projectId: "prj_b", role: "ADMIN" }]
      : [{ projectId: "prj_a", role: "PROJECT_VIEWER" }];
    if (body.pagination) body.pagination.count = (body.members ?? body.projects).length;
  });
  const { examples, ...impact } = (await compare(false)).assignmentImpact;
  assert.deepEqual(impact, { complete: true, added: 3, removed: 0, roleChanged: 1,
    differencesIfMembersMatched: 2, differencesIfProjectsMatched: 1 });
  assert.equal(examples.length, 3);
  // Even if the omitted member was already in the source, project B was not.
  const partial = (await compare(true)).assignmentImpact;
  assert.deepEqual([partial.complete, partial.added, partial.roleChanged, partial.differencesIfMembersMatched,
    partial.differencesIfProjectsMatched], [false, 2, 1, null, null]);
});

test("Restoring a label loses its own savings, and new files alone may not explain the increase", async () => {
  const compare = complete => run("artifact_storage_audit", o => {
    const file = (key, bytes) => ({ key, label: key[0], bytes });
    o.baseline.complete = complete;
    o.baseline.rows = [file("a1", 0), file("a2", 90), file("b1", 0), file("c1", 5)];
    o.revised.rows = [file("a1", 100), file("a2", 0), file("b1", 30), file("d1", 3)];
  });
  assert.deepEqual((await compare(true)).sizeScenarios, { restoreLabels: ["b", "a"], residualBytes: -2,
    withoutAdditionsBytes: 35, afterLargestLabelBytes: 8 });
  assert.equal((await compare(false)).sizeScenarios, null);
  const wide = await run("artifact_storage_audit", o => {
    o.baseline.rows = [];
    o.revised.rows = Array.from({ length: 512 }, (_, i) => ({ key: "a" + i, label: "app", bytes: 10 ** 13 }));
  });
  assert.deepEqual(wide.sizeScenarios, { restoreLabels: ["app"], residualBytes: 0,
    withoutAdditionsBytes: 0, afterLargestLabelBytes: 0 });
});

test("Matched-cache leave-one-out bounds reverse a mixed-cache ranking and withhold sparse results", async () => {
  const compare = sparse => run("build_cache_health", o => {
    o.build = "job9";
    o.records = Array.from({ length: 10 }, (_, i) => ({ ...o.records[0], build: "job" + i, at: o.records[0].at + i,
      cache: i < 5 || (sparse && i === 5) ? "hit" : "miss", stages: [
        { stage: "compile", seconds: i < 5 ? 0 : [10, 20, 60, 100, 60][i - 5] },
        { stage: "install", seconds: i === 9 ? 25 : 15 },
      ] }));
  });
  const result = await compare(false);
  assert.equal(result.rows[0].stage, "compile");
  assert.deepEqual(result.sensitivity, [
    { stage: "install", basis: "same_cache", samples: 4, leaveOneOut: { minDeltaSeconds: 10, maxDeltaSeconds: 10, alwaysSlower: true } },
    { stage: "compile", basis: "same_cache", samples: 4, leaveOneOut: { minDeltaSeconds: 0, maxDeltaSeconds: 40, alwaysSlower: false } },
  ]);
  assert.ok((await compare(true)).sensitivity.every(s => s.leaveOneOut === null));
});

test("Retries separate cumulative work from latest budget and never infer recovery from overlapping runs", async () => {
  const compare = (offset, undated = false) => run("check_gated_promotion", undefined, body => {
    if (!body.runs) return;
    const [a, b] = body.runs;
    const retry = { ...b, id: "PRIVATE", createdAt: b.createdAt + offset, startedAt: b.createdAt + offset,
      completedAt: b.createdAt + offset + 60000, conclusion: "succeeded" };
    if (undated) delete b.completedAt;
    body.runs = [retry, b, { ...a, status: "running", completedAt: undefined, conclusion: undefined }];
  });
  const result = await compare(5000);
  assert.deepEqual(result.unresolved, ["A"]);
  assert.deepEqual(result.unresolvedIfActiveSucceeded, []);
  assert.equal(result.rows[1].overBudget, false);
  assert.deepEqual(result.rows[1].history, { outcome: "recovered", priorUnsettledOrUndated: 0,
    beforeLatestMs: 5000, knownExecutionMs: 65000, complete: true, combinedExceedsOneBudget: true });
  assert.equal((await compare(4999)).rows[1].history.outcome, "no_proven_reversal");
  assert.equal((await compare(0)).rows[1].history, null);
  const partial = (await compare(5000, true)).rows[1].history;
  assert.deepEqual([partial.priorUnsettledOrUndated, partial.complete, partial.combinedExceedsOneBudget], [1, false, null]);
});

test("a running retry adds its minimum execution time to known work without claiming final duration", async () => {
  const read = async elapsed => (await run("check_gated_promotion", undefined, body => {
    if (!body.runs) return;
    const startedAt = tasks["vercel/check_gated_promotion"].now * 1000 - elapsed;
    body.runs.push({ ...body.runs[1], id: "retry", createdAt: startedAt, startedAt,
      status: "running", completedAt: undefined, conclusion: undefined });
  })).rows[1];
  const late = await read(90000);
  assert.equal(late.minimumElapsedMs, 90000);
  assert.equal(late.overBudget, true);
  assert.equal(late.elapsedMs, null);
  assert.equal(late.history.knownExecutionMs, 95000);
  assert.equal(late.history.complete, false);
  assert.equal(late.history.combinedExceedsOneBudget, true);
  assert.equal((await read(55001)).history.combinedExceedsOneBudget, true);
  assert.equal((await read(55000)).history.combinedExceedsOneBudget, null);
});

test("Reverting an unexpected transition can undo the approved target, or leave persistent drift", async () => {
  const compare = (before, after, partial = false) => run("feature_flag_deployment_state", o => {
    const defaults = defaultValue => ({ complete: true, defaults: [{ slug: "PRIVATE", defaultValue }] });
    o.plan.changes = { before: defaults(false), after: defaults(after) };
  }, r => {
    if (!r.flags) return;
    const baseline = r.status.deploymentId === "dpl_a";
    r.flags = baseline && before === null ? [] : [{ slug: "PRIVATE", defaultValue: baseline ? before : true }];
    r.status.flagCount = baseline && partial ? 1 : r.flags.length;
  });
  const reversal = (await compare(null, true)).defaultScenarios;
  assert.equal(reversal.revised.matches, true);
  assert.equal(reversal.ifUnexpectedReverted.matches, false);
  const persistent = (await compare(true, false)).defaultScenarios;
  assert.equal(persistent.revised.conflicts, 1);
  assert.deepEqual(persistent.revised, persistent.ifUnexpectedReverted);
  assert.equal((await compare(null, true, true)).defaultScenarios.revised.matches, true);
  const incomplete = await run("feature_flag_deployment_state", undefined, r => {
    if (r.status?.deploymentId === "dpl_b") r.status.flagCount++;
  });
  assert.equal(incomplete.defaultScenarios.revised.matches, false);
  assert.equal(incomplete.defaultScenarios.ifUnexpectedReverted.matches, null);
});

test("Certificate interval cover needs two exact handoffs and treats cutoff equality as uncovered", async () => {
  const key = "ssl_cert_health", now = tasks["vercel/" + key].now;
  const compare = (middle, end) => run(key, o => {
    o.by = now + 90;
    o.inventory.services[0].certificates = [
      { id: "cert_a", validFrom: now - 1 }, { id: "cert_b", validFrom: middle }, { id: "cert_c", validFrom: now + 60 },
    ];
  }, r => { r.expiresAt = (now + ({ cert_a: 30, cert_b: 60, cert_c: end })[r.id]) * 1000; });
  const result = await compare(now + 30, 91), [row] = result.rows;
  assert.deepEqual(result.review, ["checkout"]);
  assert.deepEqual(row.registeredCoverage, { covers: true, chain: [row.bound, ...row.registeredOnly], firstUnverifiedMs: null });
  const gap = (await compare(now + 31, 91)).rows[0].registeredCoverage;
  assert.deepEqual(gap, { covers: false, chain: [row.bound], firstUnverifiedMs: (now + 30) * 1000 });
  assert.equal((await compare(null, 91)).rows[0].registeredCoverage.covers, null);
  assert.equal((await compare(null, 90)).rows[0].registeredCoverage.covers, false);
  assert.equal((await compare(now + 30, 90)).rows[0].registeredCoverage.firstUnverifiedMs, (now + 90) * 1000);
});

test("Webhook routing distinguishes absent, pending and redundant events without crediting an extra subscription", async () => {
  const result = await run("webhook_registration_check", o => {
    o.destinations = [
      { destination: "chat", webhookId: "hook_a", expected: ["missing", "unknown", "both", "one", "maybe"] },
      { destination: "mail", webhookId: "hook_b", expected: ["both", "maybe", "one"] },
    ];
    const present = event => ({ event, status: "present" });
    const absent = event => ({ event, status: "confirmed_absent" });
    o.snapshot = { teamId: o.teamId, projectId: o.projectId, at: 1700000000, subscriptions: [
      { webhookId: "hook_a", events: [present("both"), present("one"), present("maybe"), absent("missing")] },
      { webhookId: "hook_b", events: [present("both"), present("missing"), absent("one")] },
      { webhookId: "other", events: [present("unknown")] },
    ] };
  });
  assert.deepEqual(result.routingCoverage, { redundant: 1, confirmedGaps: 1, uncertain: 1,
    singleDestination: [{ destination: "chat", wouldLose: 1, wouldNeedVerification: 1,
      lossExamples: ["one"], pendingExamples: ["maybe"] }],
    gapExamples: [{ event: "missing", extra: ["mail"] }], uncertainExamples: [{ event: "unknown", extra: [] }] });
});

test("Decision fields accept older snapshots but reject malformed or oversized analyses", async () => {
  for (const [key, field, bad] of [
    ["access_group_restructure_audit", "assignmentImpact", { added: 901 }],
    ["artifact_storage_audit", "sizeScenarios", { restoreLabels: Array(49).fill("a") }],
    ["build_cache_health", "sensitivity", null],
    ["check_gated_promotion", "unresolvedIfActiveSucceeded", Array(25).fill("A")],
    ["edge_config_investigation", "contentBalance", { sameKeyMatches: 25 }],
    ["firewall_bypass_audit", "approvalHistory", Array(25).fill({})],
    ["firewall_incident_state", "policyTimeline", { gapSeconds: -1 }],
    ["route_exposure_audit", "reportFit", { byField: "maybe" }],
    ["feature_flag_deployment_state", "defaultScenarios", { unexpected: true }],
    ["ssl_cert_health", "registeredCoverage", { chain: Array(9).fill("a") }],
    ["webhook_registration_check", "routingCoverage", { redundant: 193 }],
  ]) {
    const { answer } = collectors["vercel/" + key];
    const result = await run(key);
    const owner = key === "ssl_cert_health" ? result.rows[0] : result;
    const value = owner[field];
    assert.ok(value);
    delete owner[field];
    if (key === "check_gated_promotion") for (const row of result.rows) delete row.history;
    assert.deepEqual(answer.parse(result), result);
    owner[field] = bad === null ? Array(13).fill(value[0]) : Array.isArray(bad) ? bad : { ...value, ...bad };
    assert.equal(answer.safeParse(result).success, false, field);
  }
});

test("Edge content accounts for swaps and duplicate copies without guessing a reassignment", async () => {
  const key = "edge_config_investigation";
  const row = (key, value) => ({ key, fingerprint: value.repeat(64) });
  function setup(o) {
    o.baseline.rows = [row("fixed", "a"), row("Z", "a"), row("B", "b"), row("A", "a")];
    o.revised.rows = [row("B", "a"), row("A", "b"), row("fixed", "a"), row("Y", "c")];
  }
  const diff = await run(key, setup);
  assert.equal(diff.netKeys, 0);
  assert.deepEqual(diff.contentBalance, { sameMultiset: false, sameKeyMatches: 1, otherKeyMatches: 2,
    unmatchedBefore: 1, unmatchedAfter: 1, candidates: [
      { before: ["A", "Z"], after: ["B"], matches: 1 },
      { before: ["B"], after: ["A"], matches: 1 },
    ] });
  assert.doesNotMatch(JSON.stringify(diff), /aaaaaa|bbbbbb|cccccc/);
  const compare = (complete, value) => run(key, o => {
    setup(o);
    o.revised.complete = complete;
    o.revised.rows[3] = row("Y", value);
    o.baseline.rows.reverse();
  });
  const reordered = (await compare(true, "a")).contentBalance;
  assert.equal(reordered.sameMultiset, true);
  assert.equal(reordered.otherKeyMatches, 3);
  assert.equal((await compare(false, "a")).contentBalance.sameMultiset, null);
  const partial = (await compare(false, "c")).contentBalance;
  assert.equal(partial.sameMultiset, false);
  assert.equal(partial.unmatchedBefore, null);
  assert.equal(partial.unmatchedAfter, 1);
});

test("Latest approval variants distinguish a duplicate export from a decision-changing tie", async () => {
  const key = "firewall_bypass_audit";
  function setup(o) {
    const { at } = o.capture;
    o.capture.exceptions[0].revision = "v1";
    const record = { ...o.approvals[0], revision: "v1", approvedAt: at - 10, expiresAt: at + 1 };
    o.approvals.push(record, { ...record, approvedAt: at - 100 }, { ...record, approvedAt: at - 30, expiresAt: at - 11 },
      { ...record, owner: null, approvedAt: at + 1, expiresAt: null });
    o.approvals.unshift({ ...record });
  }
  const duplicate = await run(key, setup);
  assert.deepEqual(duplicate.review, ["E"]);
  assert.equal(duplicate.rows[0].approval, "ambiguous");
  assert.deepEqual(duplicate.approvalHistory, [{ exception: "E", latestCount: 2, distinctLatest: 1,
    reviewIfTieResolved: false, lastSupersededMatchAt: duplicate.at - 100, priorTermGapSeconds: 1 }]);
  const check = async edit => (await run(key, o => {
    setup(o);
    edit(o);
    o.approvals.reverse();
  })).approvalHistory[0];
  const conflict = await check(o => { o.approvals[0].expiresAt = o.capture.at; });
  assert.equal(conflict.distinctLatest, 2);
  assert.equal(conflict.reviewIfTieResolved, null);
  assert.equal((await check(o => { o.capture.exceptions[0].reference = "unknown"; })).reviewIfTieResolved, true);
  const incomplete = await check(o => { o.approvalsComplete = false; });
  assert.equal(incomplete.reviewIfTieResolved, null);
  assert.equal(incomplete.priorTermGapSeconds, null);
  const missingRevision = await check(o => { o.approvalsComplete = false; delete o.capture.exceptions[0].revision; });
  assert.equal(missingRevision.reviewIfTieResolved, true);
  assert.equal((await check(o => { o.approvals.push({ ...o.approvals.at(-2), expiresAt: null }); })).priorTermGapSeconds, null);
});

test("Policy history includes intervening revisions, overlap, gaps and the final review second", async () => {
  const key = "firewall_incident_state";
  function setup(o) {
    const { project, revised: { at } } = o;
    const policy = (from, to, value) => ({ revision: "v" + from, project, start: at + from, end: at + to,
      controls: [{ control: "A", project, value }, { control: "B", project: "other", value }] });
    o.baseline.controls = o.revised.controls = [{ control: "A", project, value: false }];
    o.policies = [policy(0, 2, false), policy(-80, -60, false), policy(-90, -85, true),
      policy(-78, -74, true), policy(-110, -90, false), policy(-60, 0, null),
      { ...policy(-100, 1, true), project: "other" }];
    o.policies[1].controls.push({ control: "temporary", project, value: false });
    o.policies[2].controls.push({ control: "temporary", project, value: true });
  }
  const data = await run(key, setup);
  assert.equal(data.rows[0].state, "aligned");
  assert.deepEqual(data.policyTimeline, { gapSeconds: 5, overlapSeconds: 4, firstGapAt: data.through - 85,
    firstOverlapAt: data.through - 78, controlsWithUnknowns: 3, minimumChanges: 3, changedControls: 2,
    returnedControls: 1, examples: [
      { control: "A", minimumChanges: 2, firstDifferentAt: data.through - 90, returned: true },
      { control: "temporary", minimumChanges: 1, firstDifferentAt: data.through - 80, returned: null },
    ] });
  const duplicated = await run(key, o => { setup(o); o.policies.push(o.policies[0]); o.policies.reverse(); });
  assert.equal(duplicated.policyTimeline.overlapSeconds, 5);
  assert.equal(duplicated.policyTimeline.examples[0].returned, null);
  assert.equal(duplicated.policyTimeline.returnedControls, 0);
  const empty = await run(key, o => { o.policies = []; });
  assert.equal(empty.policyTimeline.gapSeconds, 101);
  assert.equal(empty.policyTimeline.minimumChanges, 0);
});

test("Approval evidence can require combining reports by route or combining fields within one route", async () => {
  const key = "route_exposure_audit";
  function setup(o) {
    const other = { ...o.approved[0], route: "returns" };
    o.approved.push(other);
    o.baseline.rows.push({ ...other, type: "old" });
    o.revised.rows.push(other);
  }
  const split = (await run(key, setup)).reportFit;
  assert.equal(split.oneReport, false);
  assert.equal(split.byRoute, true);
  assert.equal(split.byField, true);
  const mixed = (await run(key, o => {
    setup(o);
    o.baseline.rows[0].type = "old";
  })).reportFit;
  assert.equal(mixed.byRoute, false);
  assert.equal(mixed.byField, true);
  assert.deepEqual(mixed.records[0], { route: "orders", baseline: "differs", revised: "differs",
    eitherRecord: false, byField: true });
  const absent = async complete => (await run(key, o => {
    o.baseline.complete = complete;
    o.baseline.rows = [];
  })).reportFit;
  assert.deepEqual((await absent(false)).records[0], { route: "orders", baseline: "unknown", revised: "differs",
    eitherRecord: null, byField: null });
  assert.deepEqual((await absent(true)).records[0], { route: "orders", baseline: "absent", revised: "differs",
    eitherRecord: false, byField: false });
});
