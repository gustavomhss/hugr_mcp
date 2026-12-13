import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, mkdir, chmod, readdir, readFile, stat, symlink, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { collectBatch, evidenceTemplates } from "./session.mjs";
import { histories } from "./stripe.history.examples.mjs";
import { examples } from "./stripe.examples.mjs";
import { examples as supabase } from "./supabase.examples.mjs";

const id = "stripe/account_capability_inspector";
const { first, second } = histories[id];
const token = "test-key-never-serialize";
const key = () => randomBytes(32).toString("hex");
const rejects = code => e => e.code === code && !JSON.stringify(e).includes(token);
async function setup(t) {
  const dir = await mkdtemp(join(tmpdir(), "private-observations-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const history = { directory: join(dir, "history") };
  const config = { version: 1, history, sources: [{ id, options: first.options }] };
  const file = join(history.directory, "observations.bin");
  const env = { HUGR_MCP_HISTORY_KEY: key(), STRIPE_SECRET_KEY: token };
  const calls = [];
  function run(sample, raw = config, overrides = {}) {
    return collectBatch(raw, {
      env, clock: () => sample.now * 1000,
      async fetchImpl(url) {
        calls.push(url.pathname);
        const { body, headers } = await sample.mock({ path: url.pathname, query: Object.fromEntries(url.searchParams) });
        return Response.json(body, { headers });
      },
      ...overrides,
    });
  }
  return { dir, file, config, env, run, calls };
}

test("encrypted state persists across sessions, isolated by credentials, connection and resource", async t => {
  const { run, file, env, config } = await setup(t);
  assert.deepEqual((await run(first)).seeded, [id]);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  const bytes = await readFile(file);
  for (const privateValue of ["deadline", "cards", "acct_A", "qfec36c", token, env.HUGR_MCP_HISTORY_KEY]) {
    assert(!bytes.includes(privateValue));
  }
  const another = { ...env, STRIPE_SECRET_KEY: "other" };
  assert.deepEqual((await run(second, config, { env: another })).seeded, [id]);
  const alt = structuredClone(config);
  alt.sources[0].connection = { connectedAccount: "acct_B" };
  assert.deepEqual((await run(second, alt)).seeded, [id]);
  const revised = structuredClone(config);
  revised.sources[0].options.account = "another";
  assert.deepEqual((await run(second, revised)).seeded, [id]);
  const { registry } = await run(second);
  const result = await registry.get("stripe_requirement_deadlines").invoke(second.query, new AbortController().signal);
  assert.equal(result.structuredContent.findings.answer.baselineAt, first.now);
  assert.equal(result.structuredContent.findings.answer.requirements[0].links[0].change, "earlier");
});

test("a missing key, tampering or a key mismatch never resets the baseline", async t => {
  const { config, file, env, run, calls } = await setup(t);
  await assert.rejects(run(first, config, { env: { STRIPE_SECRET_KEY: token } }), rejects("history_key_required"));
  await assert.rejects(run(first, { ...config, history: undefined }), rejects("history_required"));
  assert.equal(calls.length, 0);
  await run(first);
  await assert.rejects(run(second, config, { env: { ...env, HUGR_MCP_HISTORY_KEY: key() } }), rejects("history_unavailable"));
  const bytes = await readFile(file);
  bytes[19] ^= 1;
  await writeFile(file, bytes);
  await assert.rejects(run(second), rejects("history_unavailable"));
  assert.deepEqual(await readFile(file), bytes);
  assert.equal(calls.length, 1);
});

test("expired baselines bootstrap again and a backward clock fails closed", async t => {
  const { config, run, calls } = await setup(t);
  await run(first);
  await assert.rejects(run(first), rejects("history_clock"));
  await assert.rejects(run({ ...first, now: first.now - 1 }), rejects("history_clock"));
  assert.equal(calls.length, 1);
  config.history.maxAgeSeconds = second.now - first.now - 1;
  assert.deepEqual((await run(second)).seeded, [id]);
});

test("a failed sibling read rolls back every source and releases the writer lock", async t => {
  const { config, run, file } = await setup(t);
  await run(first);
  const bytes = await readFile(file);
  const refund = "stripe/ops_charge_refund_resolver";
  const failed = structuredClone(config);
  failed.sources.push({ id: refund, options: examples[refund].options });
  await assert.rejects(run(second, failed, { fetchImpl: async url => {
    if (url.pathname.startsWith("/v1/accounts/")) return Response.json((await second.mock({ path: url.pathname })).body);
    await new Promise(resolve => setImmediate(resolve));
    return new Response("private", { status: 403 });
  } }), rejects("access_denied"));
  assert.deepEqual(await readFile(file), bytes);
  assert.deepEqual(await readdir(config.history.directory), ["observations.bin"]);
  assert.equal((await run(second)).registry.size, 1);
});

test("a concurrent writer cannot race a pending provider read", async t => {
  const { run, config, calls } = await setup(t);
  let enter, release;
  const started = new Promise(resolve => { enter = resolve; });
  const block = new Promise(resolve => { release = resolve; });
  const running = run(first, config, { fetchImpl: async url => {
    enter();
    await block;
    return Response.json((await first.mock({ path: url.pathname })).body);
  } });
  await started;
  try {
    await assert.rejects(run(first), rejects("history_busy"));
    assert.equal(calls.length, 0);
  } finally { release(); }
  await running;
});

test("rejects public directories, symlinks and exposed state files", async t => {
  const { config, dir, file, run } = await setup(t);
  const path = config.history.directory;
  await symlink(dir, path);
  await assert.rejects(run(first), rejects("history_permissions"));
  await rm(path);
  await mkdir(path);
  await chmod(path, 0o755);
  await assert.rejects(run(first), rejects("history_permissions"));
  await chmod(path, 0o700);
  await run(first);
  await chmod(file, 0o644);
  await assert.rejects(run(second), rejects("history_unavailable"));
  await rm(file);
  await symlink(join(dir, "missing"), file);
  await assert.rejects(run(second), rejects("history_unavailable"));
});

test("binds independent evidence to exact static options and validates the whole batch before reads", async t => {
  const { dir, run, calls, config } = await setup(t);
  const file = join(dir, "snapshot.json");
  const refund = "stripe/ops_charge_refund_resolver";
  const { requests, ...options } = examples[refund].options;
  config.sources.push({ id: refund, options, evidence: { file, fields: ["requests"], maxAgeSeconds: 60 } });
  const [base] = evidenceTemplates(config);
  const valid = { ...base, observedAt: first.now, options: { requests } };
  for (const [change, code] of [
    [{ id }, "evidence_mismatch"], [{ scopeSha256: "different" }, "evidence_mismatch"],
    [{ observedAt: first.now - 61 }, "evidence_stale"], [{ observedAt: first.now + 1 }, "evidence_stale"],
    [{ options: { requests, id: "ch_B" } }, "evidence_mismatch"], [{ options: {} }, "evidence_mismatch"],
    [{ options: { requests: "raw" } }, "invalid_evidence"],
  ]) {
    await writeFile(file, JSON.stringify({ ...valid, ...change }));
    await assert.rejects(run(first, config), rejects(code));
  }
  await writeFile(file, JSON.stringify(valid));
  const other = structuredClone(config);
  other.sources[1].options.id = "ch_B";
  await assert.rejects(run(first, other), rejects("evidence_mismatch"));
  for (const fields of [["requests", "requests"], ["id"], ["capturedAt"], ["__proto__"]]) {
    other.sources[1].evidence.fields = fields;
    await assert.rejects(run(first, other), rejects("invalid_config"));
  }
  await rm(file);
  await symlink(join(dir, "missing"), file);
  await assert.rejects(run(first, config), rejects("invalid_evidence"));
  assert.equal(calls.length, 0);
});

test("local SQL files and independently captured hashes meet provider-applied versions", async t => {
  const { dir, env, run, calls } = await setup(t);
  const migration = "supabase/schema_deploy_gate";
  const version = "20261212093000";
  const query = { environment: "app", revision: "v7" };
  const sql = "private SQL never executed";
  const file = join(dir, "applied.json");
  const source = { id: migration, options: { ref: supabase[migration].options.ref, environment: "app" },
    migrations: { directory: dir, revision: "v7" }, evidence: { file, fields: ["appliedHashes"] } };
  const config = { version: 1, sources: [source] };
  const [base] = evidenceTemplates(config);
  const hash = { basis: "bytes", sha256: createHash("sha256").update(sql).digest("hex") };
  await writeFile(file, JSON.stringify({ ...base, observedAt: first.now, options: { appliedHashes: [{ id: version, hash }] } }));
  await writeFile(join(dir, version + "_change.sql"), sql);
  const sample = { now: first.now, mock: async () => ({ body: [{ version }], headers: new Headers() }) };
  const deps = { env: { ...env, SUPABASE_ACCESS_TOKEN: "synthetic" } };
  const { registry } = await run(sample, config, deps);
  const reply = await registry.get("supabase_migration_integrity").invoke(query, new AbortController().signal);
  assert.equal(reply.structuredContent.findings.answer.verifiedPrefix, 1);
  assert(!JSON.stringify(reply).includes(sql));
  await writeFile(join(dir, version + "_duplicate.sql"), sql);
  await assert.rejects(run(sample, config, deps), rejects("invalid_evidence"));
  assert.equal(calls.length, 1);
});
