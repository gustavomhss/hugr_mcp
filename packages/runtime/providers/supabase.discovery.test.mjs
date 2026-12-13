import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { collectors } from "./supabase.mjs";
import { examples, edgeFunction, poolerConfig } from "./supabase.examples.mjs";

const pool = "supabase/connection_pool_diagnostics", fleet = "supabase/fleet_cost_audit";
const migration = "supabase/schema_deploy_gate", incident = "supabase/incident_triage";
const { ref } = examples[incident].options;
const digest = raw => createHash("sha256").update(raw).digest("hex").slice(0, 24);
const response = (body, headers = {}) => ({ body, headers: new Headers(headers) });

async function collect(id, patch, get, history) {
  const { options, now, mock, query } = examples[id];
  const entry = collectors[id];
  const config = entry.config.parse({ ...options, ...patch });
  const data = await entry.collect(config, { now, get: get ?? ((path, query) => mock({ path, query })), history });
  const analyzer = await import("@hugr/supabase/decision/" + id.split("/")[1]);
  analyzer.answer.parse(analyzer.analyze(query, analyzer.source.parse(data)));
  assert.doesNotMatch(JSON.stringify(data), new RegExp(ref + "|sensitive"));
  return data;
}

test("project inventory selects the same ordered routes, windows and masked functions as explicit configuration", async () => {
  const calls = [];
  const data = await collect(incident, { functions: "project" }, async (path, query) => {
    if (!calls.length) {
      assert.equal(path, "/v1/projects/" + ref + "/functions");
      calls.push(path);
      return response([edgeFunction("f1", "z-sensitive"), edgeFunction("f2", "a-sensitive")]);
    }
    calls.push(query);
    return examples[incident].mock({ path, query });
  });
  const explicit = [];
  assert.deepEqual(data, await collect(incident, { functions: ["a-sensitive", "z-sensitive"]
    .map(slug => ({ slug, fn: "fn_" + digest(slug) })) }, (path, query) => {
    explicit.push(query);
    return examples[incident].mock({ path, query });
  }));
  assert.equal(calls.length, 5);
  assert.deepEqual(calls.slice(1), explicit);
});

test("reject invalid inventory before any SQL", async () => {
  const row = { slug: "fn" };
  for (const r of [response([]), response([row, row]), response([row, { slug: "bad' OR true" }]),
    response(Array.from({ length: 13 }, (_, i) => ({ slug: "f" + i }))), response([row], { link: "next" })]) {
    let calls = 0;
    await assert.rejects(collect(incident, { functions: "project" }, () => { calls++; return r; }), /inconsistent/);
    assert.equal(calls, 1);
  }
});

const page = (refs, count = refs.length) => response({ projects: refs.map(ref => ({ ref, name: "sensitive",
  cloud_provider: "AWS", region: "us-east-1", is_branch: false, status: "ACTIVE_HEALTHY", inserted_at: "2023-10-01T00:00:00Z",
  databases: [{ identifier: ref, region: "us-east-1", cloud_provider: "AWS", type: "PRIMARY", status: "ACTIVE_HEALTHY" }] })),
  pagination: { count, offset: 0, limit: 24 } });
const other = "x".repeat(20);
test("organization inventory replaces mappings and never uses evidence as an endpoint", async () => {
  const data = await collect(fleet, { projects: "organization" }, (path, query) => {
    assert.equal(path, "/v1/organizations/" + examples[fleet].options.organization + "/projects");
    assert.deepEqual(query, { limit: "24", offset: "0" });
    return page([ref, other]);
  });
  assert.deepEqual(data, await collect(fleet, { projects: [{ ref, project: "p_" + digest(ref) }] }));
  for (const r of [page([other]), page([ref, ref]), page([ref], 2), page([ref], 25), page([])])
    await assert.rejects(collect(fleet, { projects: "organization" }, () => r), /inconsistent/);
});

test("organization history rejects projects that left the current selection", async () => {
  const { before, budgets } = examples[fleet].options;
  const options = { projects: "organization", rolling: true, before: undefined };
  const history = { save(value) { this.previous = { at: before.end, value }; } };
  await collect(fleet, { ...options, after: before, budgets: { ...before, rows: budgets.rows } },
    () => page([ref]), history);
  assert.doesNotMatch(JSON.stringify(history), new RegExp(ref));
  const after = { ...examples[fleet].options.after, rows: [] };
  await assert.rejects(collect(fleet, { ...options, after, budgets: { ...budgets, rows: [] } },
    () => page([other]), history), /inconsistent/);
  assert.equal((await collect(fleet, options, () => page([ref]), history)).before.rows[0].minor, 12);
});

test("unique mode resolves one pool and pins its identity across samples", async () => {
  const { now } = examples[pool];
  const row = { ...poolerConfig(), default_pool_size: 10 };
  const options = { identifier: { uniqueByMode: true }, rolling: true };
  const history = { save(value) { this.previous = { at: now, value }; } };
  const data = await collect(pool, options, () => response([row, { ...row, pool_mode: "session" }]), history);
  assert.deepEqual(data, await collect(pool, {}));
  assert.doesNotMatch(JSON.stringify(history), new RegExp(ref));
  for (const rows of [[], [row, row], [{ ...row, identifier: other }], [{ ...row, identifier: "" }]])
    await assert.rejects(collect(pool, options, () => response(rows), history), /inconsistent/);
});

test("compact migration plans preserve order and never infer file contents from history", async () => {
  const manifest = { revision: "r2", coverage: "partial", versions: ["20260101000000", "20260102000000"] };
  const data = await collect(migration, { manifest });
  assert.deepEqual(data, await collect(migration, { manifest: { revision: "r2", coverage: "partial",
    files: manifest.versions.map(id => ({ id, hash: null })) } }));
  for (const patch of [{ files: [] }, { versions: ["oops"] }, { versions: Array(25).fill("1") }])
    assert.equal(collectors[migration].config.safeParse({ ...examples[migration].options,
      manifest: { ...manifest, ...patch } }).success, false);
});
