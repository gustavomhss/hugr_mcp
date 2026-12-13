import test from "node:test";
import assert from "node:assert/strict";
import { collectors } from "./supabase.mjs";
import { examples } from "./supabase.examples.mjs";

const migration = "supabase/schema_deploy_gate", recovery = "supabase/pitr_restore_readiness";
const pool = "supabase/connection_pool_diagnostics", cost = "supabase/fleet_cost_audit";
const incident = "supabase/incident_triage";

async function run(id, mutate = () => {}, options = examples[id].options) {
  const { now, query, mock } = examples[id];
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
