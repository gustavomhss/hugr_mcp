import test from "node:test";
import assert from "node:assert/strict";
import { collectors } from "./supabase.mjs";
import { examples } from "./supabase.examples.mjs";

const migration = "supabase/schema_deploy_gate", recovery = "supabase/pitr_restore_readiness";
const pool = "supabase/connection_pool_diagnostics", cost = "supabase/fleet_cost_audit";
const incident = "supabase/incident_triage";

async function run(id, mutate = () => {}, options = examples[id].options, query = examples[id].query) {
  const { now, mock } = examples[id];
  const { config, collect, scope } = collectors[id];
  const parsed = config.parse(options);
  for (const [key, value] of Object.entries(scope(parsed, now))) assert.equal(query[key], value);
  const source = await collect(parsed, { now, async get(path, query) {
    const response = await mock({ path, query });
    const result = { body: structuredClone(response.body), headers: response.headers };
    mutate(result, query);
    return result;
  } });
  assert.ok(!JSON.stringify(source).includes("sensitive"));
  const analyzer = await import("@hugr/supabase/decision/" + id.split("/")[1]);
  return analyzer.answer.parse(analyzer.analyze(analyzer.input.parse(query), analyzer.source.parse(source)));
}

for (const id of Object.keys(examples)) {
  test(id + " rejects continuation, malformed data and unexpected host parameters", async () => {
    await assert.rejects(run(id, r => r.headers.set("link", '<x>; rel="next"')), /inconsistent/);
    await assert.rejects(run(id, r => { r.body = { message: "sensitive" }; }), /inconsistent/);
    assert.equal(collectors[id].config.safeParse({ ...examples[id].options, url: "x" }).success, false);
  });
}

test("migration history rejects a next cursor even when the returned versions match", async () => {
  await assert.rejects(run(migration, r => { r.headers.set("X-Next-Cursor", "page-two"); }), /inconsistent/);
});

test("migration versions give application evidence only", async () => {
  const answer = await run(migration, r => { r.body[0].name = "sensitive"; });
  assert.equal(answer.verifiedPrefix, 1);
  assert.deepEqual(answer.extras, ["20260102000000"]);
  const missing = await run(migration, r => { r.body = []; }, { ...examples[migration].options, appliedHashes: [] });
  assert.equal(missing.plan[0].application, "unknown");
  await assert.rejects(run(migration, r => { r.body = []; }), /inconsistent/);
  await assert.rejects(run(migration, r => { r.body = Array(25).fill(r.body[0]); }), /inconsistent/);
});

test("only enabled PITR with valid bounds yields an interval", async () => {
  const answer = await run(recovery);
  assert.equal(answer.distanceSeconds, 20);
  assert.equal(answer.decision, "within");
  const disabled = await run(recovery, r => { r.body.pitr_enabled = false; });
  assert.deepEqual(disabled.issues, ["unavailable"]);
  assert.deepEqual(disabled.merged, []);
  await assert.rejects(run(recovery, r => {
    r.body.physical_backup_data.latest_physical_backup_date_unix = 1700000001;
  }), /inconsistent/);
});

test("pool capacity follows exact config and missing queues stay missing", async () => {
  const answer = await run(pool, r => { r.body[0].connection_string = "sensitive"; });
  assert.equal(answer.decision, "persistent_observed");
  const higher = await run(pool, r => { r.body[0].max_client_conn = 200; });
  assert.equal(higher.decision, "no_persistence_observed");
  const o = structuredClone(examples[pool].options);
  o.readings[0].waiting = null;
  assert.equal((await run(pool, undefined, o)).decision, "inconclusive");
  o.capacityUnchangedSince += 60;
  await assert.rejects(run(pool, undefined, o), /inconsistent/);
  await assert.rejects(run(pool, r => r.body.push(r.body[0])), /inconsistent/);
});

test("project binding excludes other organizations and unrelated projects", async () => {
  const answer = await run(cost, r => { r.body.name = "sensitive"; });
  assert.equal(answer.projects[0].deltaMinor, 13);
  assert.equal(answer.projects[0].overMinor, 5);
  for (const field of ["organization_slug", "ref"])
    await assert.rejects(run(cost, r => { r.body[field] = "x".repeat(20); }), /inconsistent/);
  const o = structuredClone(examples[cost].options);
  o.after.rows[0].ref = "x".repeat(20);
  assert.equal(collectors[cost].config.safeParse(o).success, false);
});

test("exact route aggregate compares 5xx shares in adjacent windows", async () => {
  const windows = [];
  const answer = await run(incident, (_, q) => {
    assert.match(q.sql, /source = 'function_edge_logs'/);
    assert.ok(q.sql.includes("= '/functions/v1/my-worker'"));
    assert.match(q.sql, /BETWEEN 500 AND 599/);
    windows.push([q.iso_timestamp_start, q.iso_timestamp_end]);
  });
  assert.equal(windows.length, 2);
  assert.equal(windows[0][1], windows[1][0]);
  assert.equal(answer.decision, "increase");
  assert.equal(answer.rows[0].excessErrors, 3);
  const mixed = await run(incident, r => { r.body.result[0].versions = 2; });
  assert.equal(mixed.decision, "unknown");
  await assert.rejects(run(incident, r => { r.body.error = "sensitive"; }), /inconsistent/);
  const o = structuredClone(examples[incident].options);
  o.functions[0].slug = "' or 1=1";
  assert.equal(collectors[incident].config.safeParse(o).success, false);
});

test("one function's invalid window withholds global leaders but preserves valid peers", async () => {
  const opts = { ...examples[incident].options, functions: [{ fn: "A", slug: "my-worker" }, { fn: "B", slug: "second" }] };
  const mutate = patch => (r, q) => {
    if (q.sql.includes("/second'") && q.iso_timestamp_start === new Date(opts.at * 1000).toISOString())
      Object.assign(r.body.result[0], patch);
  };
  for (const [patch, issue] of [
    [{ executions: 0, errors: 0, versions: 0, observed: "" }, "no_traffic"],
    [{ versions: 2 }, "mixed_versions"], [{ invalid: 1 }, "invalid_status"], [{ observed: "" }, "invalid_version"],
  ]) {
    const a = await run(incident, mutate(patch), opts);
    assert.equal(a.decision, "unknown");
    assert.deepEqual(a.leaders, []);
    assert.equal(a.rows[0].excessErrors, 3);
    assert.equal(a.rows[1].afterIssue, issue);
    assert.equal(a.rows[1].before.executions, 50);
    assert.equal(a.rows[1].excessErrors, null);
    assert.equal(a.rows[1].after, null);
  }
  const both = await run(incident, r => { r.body.result[0].versions = 2; }, opts);
  assert.deepEqual(both.rows.map(r => [r.fn, r.beforeIssue, r.afterIssue]), [
    ["A", "mixed_versions", "mixed_versions"], ["B", "mixed_versions", "mixed_versions"],
  ]);
  const partial = await run(incident, mutate({ versions: 2 }), { ...opts, logCoverage: "partial" });
  assert.equal(partial.rows[0].excessErrors, null);
});

test("pool episodes retain the earliest queue peak and highest valid occupancy", async () => {
  const o = structuredClone(examples[pool].options);
  const start = o.readings[0].minute;
  o.readings[1].waiting = 30;
  const [row] = (await run(pool, undefined, o)).series;
  assert.deepEqual(row.highWithQueue, [{ start, minutes: 2, peakWaiting: 30,
    peakWaitingMinute: start + 60, maxUtilizationPercent: 95 }]);
  o.readings[0].waiting = 30;
  assert.equal((await run(pool, undefined, o)).series[0].highWithQueue[0].peakWaitingMinute, start);
  o.readings.push({ ...o.readings[1], waiting: 99 });
  const [conflict] = (await run(pool, undefined, o)).series;
  assert.equal(conflict.highWithQueue[0].minutes, 1);
  assert.equal(conflict.highUtilization[0].peakWaiting, 30);
  assert.equal(conflict.gaps[0].queue, "conflict");
  o.readings[0].waiting = null;
  const [missing] = (await run(pool, undefined, o)).series;
  assert.equal(missing.highUtilization[0].peakWaiting, null);
  assert.equal(missing.highUtilization[0].peakWaitingMinute, null);
});

test("complete statements reconcile assigned and unassigned category changes without budgets", async () => {
  const o = structuredClone(examples[cost].options);
  delete o.budgets;
  o.before.rows[0].minor = 100;
  o.after.rows[0].minor = 110;
  o.before.rows.push({ ref: null, id: "u1", category: "net", minor: 5 });
  const line = { ref: null, id: "u2", category: "net", minor: 95 };
  o.after.rows.push(line, { ...line });
  const a = await run(cost, undefined, o);
  assert.equal(a.decision, "partial");
  assert.equal(a.duplicateLines, 1);
  assert.deepEqual(a.reconciliation, { totalDeltaMinor: 100, assignedDeltaMinor: 10, unassignedDeltaMinor: 90,
    unassignedCategories: [{ category: "net", beforeMinor: 5, afterMinor: 95, deltaMinor: 90 }] });
  o.before.rows.push({ ref: null, id: "u3", category: "disk", minor: 200 });
  const b = (await run(cost, undefined, o)).reconciliation;
  assert.equal(b.totalDeltaMinor, -100);
  assert.deepEqual(b.unassignedCategories.map(c => c.deltaMinor), [90, -200]);
  o.before.coverage = "partial";
  assert.equal((await run(cost, undefined, o)).reconciliation, null);
});

test("recovery margin moves the cutoff while retaining the original distance", async () => {
  const { query, options } = examples[recovery];
  const withMargin = marginSeconds => run(recovery, r => {
    const d = r.body.physical_backup_data;
    d.earliest_physical_backup_date_unix = query.incidentAt - 120;
    d.latest_physical_backup_date_unix = query.incidentAt;
  }, options, { ...query, toleranceSeconds: 30, marginSeconds });
  const a = await withMargin(60);
  assert.equal(a.candidateAt, query.incidentAt - 60);
  assert.equal(a.distanceSeconds, 60);
  assert.equal(a.decision, "exceeds");
  assert.equal((await withMargin(0)).decision, "within");
  assert.equal((await withMargin(120)).distanceSeconds, 120);
  assert.equal((await withMargin(121)).decision, "no_reported_point");
  for (const invalid of [-1, 1.5, 31536001]) await assert.rejects(withMargin(invalid));
});

test("migration negatives require matching project environment and collection time and expose contradictions", async () => {
  const { options, now } = examples[migration];
  const { ref, environment } = options;
  const manifest = { revision: "r2", coverage: "complete", versions: ["1", "2", "3"] };
  const negativeReceipt = { ref, environment, capturedAt: now, versions: ["2"] };
  const check = receipt => run(migration, r => { r.body = [{ version: "1" }, { version: "3" }]; },
    { ref, environment, manifest, ...(receipt && { negativeReceipt: receipt }) });
  const absent = await check();
  assert.deepEqual([absent.plan[2].afterUnknown, absent.plan[2].afterGap], [true, false]);
  const confirmed = await check(negativeReceipt);
  assert.equal(confirmed.result, "divergence");
  assert.deepEqual([confirmed.plan[2].afterUnknown, confirmed.plan[2].afterGap], [false, true]);
  const conflict = await check({ ...negativeReceipt, versions: ["1"] });
  assert.equal(conflict.result, "inconclusive");
  assert.deepEqual(conflict.conflicts, ["1"]);
  for (const mismatch of [{ ref: "z".repeat(20) }, { environment: "qa" }, { capturedAt: now - 1 },
    { capturedAt: now + 1 }, { versions: ["4"] }, { versions: ["2", "2"] }]) {
    await assert.rejects(check({ ...negativeReceipt, ...mismatch }));
  }
});

test("pool project aliases match the host limit independently of the pool alias", async () => {
  const { options, query } = examples[pool];
  for (const project of ["production-analytics-east", "p".repeat(32)]) {
    const result = await run(pool, undefined, { ...options, project }, { ...query, project });
    assert.equal(result.decision, "persistent_observed");
  }
  assert.equal(collectors[pool].config.safeParse({ ...options, project: "p".repeat(33) }).success, false);
  assert.equal(collectors[pool].config.safeParse({ ...options, pool: "p".repeat(25) }).success, false);
});

test("one-shot fleet costs require closed periods before any project lookup", async () => {
  const { options, now } = examples[cost];
  const shift = seconds => {
    const copy = structuredClone(options);
    for (const period of [copy.before, copy.after, copy.budgets]) {
      period.start += seconds;
      period.end += seconds;
    }
    return copy;
  };
  const offset = now - options.after.end;
  const closed = shift(offset);
  assert.equal((await run(cost, undefined, closed)).decision, "compared");
  const future = shift(86400);
  const io = { now, get() { assert.fail("unexpected project lookup"); } };
  for (const input of [future, shift(offset + 1), { ...closed, before: future.before },
    { ...closed, budgets: future.budgets }, { ...future, projects: "organization", before: "unavailable" }]) {
    await assert.rejects(collectors[cost].collect(collectors[cost].config.parse(input), io), /inconsistent/);
  }
});
