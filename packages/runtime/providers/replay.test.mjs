import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { collectBatch, evidenceTemplates, preflight, replayBatch } from "./session.mjs";
import { examples } from "./stripe.examples.mjs";
import { histories } from "./stripe.history.examples.mjs";

const id = "stripe/ops_charge_refund_resolver";
const auto = "stripe/account_capability_inspector";
const sample = examples[id];
const signal = new AbortController().signal;
const failure = code => err => err.code === code;
async function setup(t) {
  const root = await mkdtemp(join(tmpdir(), "replay-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const directory = join(root, "private");
  const key = randomBytes(32).toString("hex");
  const env = { HUGR_MCP_HISTORY_KEY: key, STRIPE_SECRET_KEY: "private_test_only" };
  const config = { version: 1, history: { directory, snapshotTtlSeconds: 60 },
    sources: [{ id, options: structuredClone(sample.options) }] };
  let now = sample.now;
  const calls = [];
  const reader = { env: { HUGR_MCP_HISTORY_KEY: key }, clock: () => now * 1000 };
  const writer = { ...reader, env, async fetchImpl(url) {
    calls.push(url.pathname);
    const example = url.pathname.startsWith("/v1/accounts/") ? histories[auto].first : sample;
    const { body, headers } = await example.mock({ path: url.pathname, query: Object.fromEntries(url.searchParams) });
    return Response.json(body, { headers });
  } };
  return { root, directory, file: join(directory, "observations.bin"), calls, config, writer, reader,
    tick: offset => { now = sample.now + offset; } };
}

test("preflight is local, checks required settings and does not create history or disclose selectors", async t => {
  const { root, calls, writer, reader, config } = await setup(t);
  const status = await preflight(config, writer);
  assert.deepEqual(status, { status: "configuration_valid", providerAccess: "not_checked",
    sources: [{ id, history: false, evidence: false }], snapshotTtlSeconds: 60 });
  await assert.rejects(preflight(config, reader), failure("not_configured"));
  await assert.rejects(preflight(config, { ...writer, env: { STRIPE_SECRET_KEY: "configured" } }),
    failure("history_key_required"));
  await assert.rejects(replayBatch(config, reader), failure("snapshot_missing"));
  for (const ttl of [0, 86401, "60"]) {
    const bad = { ...config, history: { ...config.history, snapshotTtlSeconds: ttl } };
    await assert.rejects(preflight(bad, writer), failure("invalid_config"));
  }
  assert.deepEqual(calls, []);
  assert.deepEqual(await readdir(root), []);
});

test("replay is bound to selection, credentials stay on the writer and expiration applies to open sessions", async t => {
  const { calls, config, file, reader, writer, tick } = await setup(t);
  const { registry } = await collectBatch(config, writer);
  const original = await [...registry.values()][0].invoke(sample.query, signal);
  const bytes = await readFile(file);
  for (const secret of [id, "amountMinor", writer.env.STRIPE_SECRET_KEY, writer.env.HUGR_MCP_HISTORY_KEY]) {
    assert(!bytes.includes(secret));
  }
  const reads = calls.length;
  for (const update of [
    c => c.sources[0].options.id = "ch_B",
    c => c.sources[0].connection = { connectedAccount: "acct_Other" },
    c => c.history.snapshotTtlSeconds++,
    c => c.sources.push({ id: auto, options: histories[auto].first.options }),
  ]) {
    const changed = structuredClone(config);
    update(changed);
    await assert.rejects(replayBatch(changed, reader), failure("snapshot_mismatch"));
  }
  const offline = await replayBatch(config, reader);
  const [saved] = offline.registry.values();
  assert.deepEqual(await saved.invoke(sample.query, signal), original);
  assert.equal((await saved.invoke({ ...sample.query, asOf: sample.now + 1 }, signal)).isError, true);
  tick(-1);
  await assert.rejects(replayBatch(config, reader), failure("history_clock"));
  assert.equal((await saved.invoke(sample.query, signal)).isError, true);
  tick(59);
  assert.deepEqual(await saved.invoke(sample.query, signal), original);
  tick(60);
  await assert.rejects(replayBatch(config, reader), failure("snapshot_expired"));
  assert.deepEqual((await saved.invoke(sample.query, signal)).content, [{ type: "text", text: '{"error":"snapshot_expired"}' }]);
  assert.equal(calls.length, reads);
  assert.deepEqual(await readFile(file), bytes);
});

test("evidence expires independently even after the producer file is removed", async t => {
  const { root, writer, reader, config, tick } = await setup(t);
  const source = config.sources[0];
  const { requests } = source.options;
  delete source.options.requests;
  source.evidence = { file: join(root, "approval.json"), fields: ["requests"], maxAgeSeconds: 30 };
  const [template] = evidenceTemplates(config);
  const record = { ...template, observedAt: sample.now - 25, options: { requests } };
  await writeFile(source.evidence.file, JSON.stringify(record));
  await collectBatch(config, writer);
  await rm(source.evidence.file);
  tick(5);
  assert.equal((await replayBatch(config, reader)).registry.size, 1);
  tick(6);
  await assert.rejects(replayBatch(config, reader), failure("snapshot_expired"));
});

test("a failed refresh preserves the previous snapshot, while a successful one replaces it", async t => {
  const { writer, reader, config, file, tick } = await setup(t);
  await collectBatch(config, writer);
  const initial = await readFile(file);
  tick(5);
  await assert.rejects(collectBatch(config, { ...writer, fetchImpl: async () => new Response("", { status: 429 }) }),
    failure("rate_limited"));
  assert.deepEqual(await readFile(file), initial);
  const earlier = await replayBatch(config, reader);
  const [prev] = earlier.registry.values();
  assert.equal(prev.descriptor.inputSchema.properties.asOf.const, sample.now);
  await collectBatch(config, writer);
  const latest = await replayBatch(config, reader);
  assert.equal([...latest.registry.values()][0].descriptor.inputSchema.properties.asOf.const, sample.now + 5);
  assert.equal(prev.descriptor.inputSchema.properties.asOf.const, sample.now);
});

test("checkpoint-only format remains readable, and disabling retention removes the previous replay", async t => {
  const { writer, reader, config, tick } = await setup(t);
  config.sources = [{ id: auto, options: histories[auto].first.options }];
  const legacy = { ...config, history: { directory: config.history.directory } };
  assert.deepEqual((await collectBatch(legacy, writer)).seeded, [auto]);
  await assert.rejects(replayBatch(legacy, reader), failure("snapshot_disabled"));
  await assert.rejects(replayBatch(config, reader), failure("snapshot_missing"));
  tick(1);
  await collectBatch(config, writer);
  assert.equal((await replayBatch(config, reader)).registry.size, 1);
  tick(2);
  assert.equal((await collectBatch(legacy, writer)).registry.size, 1);
  await assert.rejects(replayBatch(config, reader), failure("snapshot_missing"));
});

test("seed-only batches cannot be replayed as answers, mixed batches retain exact discovery", async t => {
  const { config, reader, writer, tick } = await setup(t);
  const refund = config.sources[0];
  config.sources = [{ id: auto, options: histories[auto].first.options }];
  await collectBatch(config, writer);
  await assert.rejects(replayBatch(config, reader), failure("snapshot_unseeded"));
  tick(10);
  config.sources[0].options = { ...config.sources[0].options, account: "other" };
  config.sources.push(refund);
  await collectBatch(config, writer);
  const { registry, seeded } = await replayBatch(config, reader);
  assert.deepEqual(seeded, [auto]);
  assert.deepEqual([...registry.keys()], ["stripe_refund_reconciliation"]);
});

test("failed authentication and corrupt snapshots cannot fall back to new reads", async t => {
  const { calls, writer, config, file } = await setup(t);
  await collectBatch(config, writer);
  const before = calls.length;
  const wrong = { ...writer, env: { ...writer.env, HUGR_MCP_HISTORY_KEY: "a".repeat(64) } };
  await assert.rejects(preflight(config, wrong), failure("history_unavailable"));
  await assert.rejects(replayBatch(config, wrong), failure("history_unavailable"));
  const bytes = await readFile(file);
  bytes[14] ^= 1;
  await writeFile(file, bytes);
  await assert.rejects(replayBatch(config, writer), failure("history_unavailable"));
  assert.equal(calls.length, before);
  assert.deepEqual(await readFile(file), bytes);
});
