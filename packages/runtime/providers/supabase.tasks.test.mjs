import test from "node:test";
import assert from "node:assert/strict";
import { collectors } from "./supabase.mjs";
import { tasks } from "./supabase.tasks.mjs";

const migration = "supabase/schema_deploy_gate", recovery = "supabase/pitr_restore_readiness";
const pool = "supabase/connection_pool_diagnostics", fleet = "supabase/fleet_cost_audit";
const incident = "supabase/incident_triage";

async function run(id, patch = {}, inspect = () => {}) {
  const { options, now, mock, query } = tasks[id];
  const entry = collectors[id];
  const config = entry.config.parse({ ...options, ...patch });
  const data = await entry.collect(config, { now, async get(path, query) {
    const { body, headers } = await mock({ path, query });
    const copy = structuredClone(body);
    inspect(copy, query);
    return { body: copy, headers };
  } });
  const analyzer = await import("@hugr/supabase/decision/" + id.split("/")[1]);
  return analyzer.answer.parse(analyzer.analyze(analyzer.input.parse(query), analyzer.source.parse(data)));
}

test("ref-only recovery keeps the project private and missing physical reports unavailable", async () => {
  const entry = collectors[recovery];
  const { options, query } = tasks[recovery];
  assert.deepEqual(entry.scope(options), { project: query.project });
  assert.notEqual(entry.scope({ ref: "x".repeat(20) }).project, query.project);
  for (const report of [undefined, null, { latest_physical_backup_date_unix: null }]) {
    const answer = await run(recovery, {}, body => { body.physical_backup_data = report; });
    assert.equal(answer.candidateAt, null);
    assert.deepEqual(answer.issues, ["unavailable"]);
  }
  await assert.rejects(run(recovery, {}, body => { body.physical_backup_data = false; }), /inconsistent/);
});

test("omitted plan coverage never establishes extra versions, gaps or file matches", async () => {
  const manifest = { revision: "r2", versions: ["4"] };
  const answer = await run(migration, { manifest });
  assert.equal(answer.result, "inconclusive");
  assert.equal(answer.plan[0].application, "unknown");
  assert.deepEqual(answer.extras, []);
  assert.deepEqual(answer.unresolvedExtras, ["20260101000000", "20260102000000"]);
  assert.equal(answer.verifiedPrefix, null);
  const duplicate = await run(migration, { manifest: { ...manifest, versions: ["4", "4"] } });
  assert.deepEqual(duplicate.conflicts, ["4"]);
});

test("compact pool readings pin the one-shot window and preserve empty minutes", async () => {
  const { options, now } = tasks[pool];
  const { start } = options.readings;
  const entry = collectors[pool];
  assert.deepEqual(entry.scope(options), { project: "app", start, minutes: 2 });
  assert.deepEqual(entry.scope({ ...options, rolling: true }), { project: "app" });
  const answer = await run(pool, { readings: { start, samples: [[91, 1], [95, null]] } });
  assert.equal(answer.decision, "inconclusive");
  assert.deepEqual(answer.series[0].gaps, [{ minute: start + 60, utilization: "known", queue: "missing" }]);
  for (const samples of [[], [[1]], [[1, 2, 3]], [[-1, 0]], Array(11).fill([1, 0])]) {
    assert.equal(entry.config.safeParse({ ...options, readings: { start, samples } }).success, false);
  }
  for (const minute of [start - 60, Math.floor(now / 60) * 60]) {
    await assert.rejects(run(pool, { readings: { start: minute, samples: [[1, 1]] } }, () => assert.fail()), /inconsistent/);
  }
});

test("one statement keeps missing budget and baseline distinct from zero and rejects unrelated projects", async () => {
  const { options } = tasks[fleet];
  const { after } = options;
  const answer = await run(fleet);
  assert.equal(answer.projects[0].budgetMinor, null);
  assert.equal(answer.projects[0].beforeMinor, null);
  assert.equal(answer.categories[0].afterMinor, 25);
  const budget = await run(fleet, { budgets: { ...after, rows: [{ ref: after.rows[0].ref, minor: 0 }] } });
  assert.equal(budget.projects[0].overMinor, 25);
  for (const patch of [{ rolling: true }, { after: { ...after, start: 0 } },
    { after: { ...after, rows: [{ ...after.rows[0], ref: "x".repeat(20) }] } }]) {
    assert.equal(collectors[fleet].config.safeParse({ ...options, ...patch }).success, false);
  }
  await assert.rejects(run(fleet, {}, body => { body.organization_slug = "other"; }), /inconsistent/);
});

test("single function reads precisely two root-route windows and keeps unknown coverage inconclusive", async () => {
  const queries = [];
  const answer = await run(incident, {}, (_, q) => queries.push(q));
  assert.equal(queries.length, 2);
  for (const { sql } of queries) assert.match(sql, /request\.pathname'\] = '\/functions\/v1\/my-worker'/);
  assert.equal(answer.rows[0].issue, "incomplete");
  assert.deepEqual(answer.leaders, []);
  const confirmed = await run(incident, { logCoverage: "complete" });
  assert.equal(confirmed.rows[0].excessErrors, 3);
  assert.equal(confirmed.decision, "increase");
  for (const slug of ["", "parent/route", "x' OR 1=1"]) {
    assert.equal(collectors[incident].config.safeParse({ ...tasks[incident].options, functions: { slug } }).success, false);
  }
});
