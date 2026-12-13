import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { canonical, withHistory } from "./history.mjs";
import { collectBatch, replayBatch, upgradePlan } from "./session.mjs";
import { tasks as cf } from "./tasks/cloudflare.examples.mjs";
import { tasks as pd } from "./tasks/pagerduty.examples.mjs";
import { tasks as stripe } from "./tasks/stripe.examples.mjs";

// Synthetic local records captured with the released 0.2.0-beta.2 --collect-once.
// Re-encrypt under a fresh test key and selection path for each test.
const queue = "cloudflare/platform_incident_triage";
const shift = "pagerduty/escalation_resolver";
const balance = "stripe/balance_fund_flow_reconciliation";
const records = [
  { id: queue, at: 1797193316, scope: {}, data: { query: {}, kind: "local",
    sourceSha256: "a824835c6939b9befce746c357a8fa6037723f1eb665fd243ce81b66409db56c",
    answer: { ledger: { queue: "orders", window: { start: 1699999940, end: 1700000000 },
      opening: 0, arrivals: 120, completions: 60, discarded: 0, closing: 60 },
      target: 100, shortfall: 40, growth: 60, residual: 0, assessment: "accumulation" } } },
  { id: shift, at: 1797193323, scope: {}, data: { query: {}, kind: "local",
    sourceSha256: "4982aa60ddd97a8e9fa18bad98f069c1d51f687a5b4508472caf3f7afd791b1f",
    answer: { shift: "morning", cutoff: 1700000000, deadlineMinutes: 15, coverage: "complete",
      transfers: [
        { transfer: "handoff1", requestedAt: 1699998800, acknowledgedAt: null, ageSeconds: 1200, state: "overdue" },
        { transfer: "handoff2", requestedAt: 1699999700, acknowledgedAt: null, ageSeconds: 300, state: "pending" },
      ] } } },
  { id: balance, at: 1797193333, scope: {}, data: { query: {}, kind: "local",
    sourceSha256: "988b622a431edf2cbbce3f1f06192acbb299743887396959e24c7bde071e5a11",
    answer: { live: false, currency: "usd", opening: { at: 1699999700, balanceMinor: 100 },
      firstDifferenceAt: 1699999800, overallDifferenceMinor: 0, intervals: [
        { at: 1699999800, balanceMinor: 115, entries: 1, netMinor: 20, differenceMinor: -5 },
        { at: 1700000000, balanceMinor: 150, entries: 1, netMinor: 30, differenceMinor: 5 },
      ] } } },
];
const expiresAt = 1797194216;
async function setup(t, batch = records, seeded = []) {
  const root = await mkdtemp(join(tmpdir(), "upgrade-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const directory = join(root, "old");
  const next = join(root, "new");
  const env = { HUGR_MCP_HISTORY_KEY: randomBytes(32).toString("hex") };
  const deps = { env, clock: () => 1797193350000 };
  const tasks = { ...cf, ...pd, ...stripe };
  const config = { version: 1, bindScope: true, history: { directory, snapshotTtlSeconds: 900, maxAgeSeconds: 3600 },
    sources: [...batch.map(r => r.id), ...seeded].map(id => ({ id, options: tasks[id].options, connection: {} })) };
  const selection = createHash("sha256").update(JSON.stringify(canonical(config))).digest("hex");
  await withHistory(config.history, deps, async () => ({ capture: { selection, records: batch, expiresAt, seeded } }));
  return { root, next, directory, deps, config, file: join(directory, "observations.bin") };
}

test("mixed beta 2 batch requires fresh collection, preserves scope and leaves original ciphertext untouched", async t => {
  const { root, next, directory, deps, config, file } = await setup(t);
  const original = await readFile(file);
  const expected = { status: "recollect_required", reason: "snapshot_invalid", ready: [shift],
    incompatible: [queue, balance], seeded: [], expiresAt, selectionCreated: false };
  await assert.rejects(replayBatch(config, deps), { code: "snapshot_invalid" });
  assert.deepEqual(await upgradePlan(config, undefined, deps), expected);
  assert.deepEqual(await readdir(root), ["old"]);
  assert.deepEqual(await upgradePlan(config, next, deps), { ...expected, selectionCreated: true });
  const path = join(next, "selection.json");
  const copy = JSON.parse(await readFile(path));
  assert.deepEqual(copy, { ...config, history: { ...config.history, directory: join(next, "history") } });
  for (const [name, mode] of [[path, 0o600], [next, 0o700], [copy.history.directory, 0o700]]) {
    assert.equal((await stat(name)).mode & 0o777, mode);
  }
  assert.deepEqual(await readdir(copy.history.directory), []);
  await assert.rejects(replayBatch(copy, deps), { code: "snapshot_missing" });
  await collectBatch(copy, deps);
  assert.equal((await replayBatch(copy, deps)).registry.size, 3);
  assert.deepEqual(await readFile(file), original);
  assert.deepEqual(await readdir(directory), ["observations.bin"]);
});

test("compatible beta 2 answer replays intact until expiry, no expired findings are offered", async t => {
  const { next, config, deps } = await setup(t, [records[1]]);
  assert.deepEqual(await upgradePlan(config, undefined, deps), {
    status: "replay_ready", reason: null, ready: [shift], incompatible: [], seeded: [], expiresAt, selectionCreated: false,
  });
  const [tool] = (await replayBatch(config, deps)).registry.values();
  const result = await tool.invoke({}, new AbortController().signal);
  assert.deepEqual(result.structuredContent.findings, records[1].data);
  deps.clock = () => expiresAt * 1000;
  await assert.rejects(replayBatch(config, deps), { code: "snapshot_expired" });
  assert.deepEqual(await upgradePlan(config, next, deps), {
    status: "recollect_required", reason: "snapshot_expired", ready: [], incompatible: [], seeded: [],
    expiresAt, selectionCreated: true,
  });
});

test("baseline-only batches stay unavailable", async t => {
  const { config, deps } = await setup(t, [], [queue]);
  await assert.rejects(replayBatch(config, deps), { code: "snapshot_unseeded" });
  assert.equal((await upgradePlan(config, undefined, deps)).reason, "snapshot_unseeded");
});

test("missing, mismatched, future, corrupt and unauthenticated batches cannot create a selection", async t => {
  const { next, root, config, deps, file } = await setup(t);
  await assert.rejects(upgradePlan({ ...config, history: undefined }, next, deps), { code: "snapshot_disabled" });
  await assert.rejects(upgradePlan({ ...config, bindScope: false }, next, deps), { code: "snapshot_mismatch" });
  await assert.rejects(upgradePlan(config, next, { ...deps, clock: () => 0 }), { code: "history_clock" });
  await assert.rejects(upgradePlan(config, next, { env: {} }), { code: "history_key_required" });
  await assert.rejects(upgradePlan(config, next, { env: { HUGR_MCP_HISTORY_KEY: "f".repeat(64) } }),
    { code: "history_unavailable" });
  const bytes = await readFile(file);
  bytes[22] ^= 1;
  await writeFile(file, bytes);
  await assert.rejects(upgradePlan(config, next, deps), { code: "history_unavailable" });
  await rm(file);
  await assert.rejects(upgradePlan(config, next, deps), { code: "snapshot_missing" });
  assert.deepEqual(await readdir(root), ["old"]);
});

test("never reuse an existing destination, nest under old history or use an exposed parent", async t => {
  const { next, root, directory, config, deps } = await setup(t);
  const link = join(root, "link");
  await symlink(directory, link);
  await mkdir(next);
  await chmod(next, 0o755);
  for (const path of ["relative", directory, join(directory, "sub"), link, next, join(next, "sub"), join(link, "sub")]) {
    await assert.rejects(upgradePlan(config, path, deps), { code: "upgrade_destination" });
  }
  assert.deepEqual(await readdir(next), []);
  assert.deepEqual(await readdir(directory), ["observations.bin"]);
});
