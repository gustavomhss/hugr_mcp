// Opt-in, private, single-writer history. One encrypted batch replaces the
// previous one only after every selected source has validated successfully.
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { mkdir, lstat, open, rename, unlink, access, constants, realpath, writeFile } from "node:fs/promises";
import { isAbsolute, join, dirname, relative, resolve, sep } from "node:path";
import { z } from "zod";
import { loadBytes } from "./files.mjs";
import { CollectionFailure, credentialIdentity } from "./transport.mjs";

export const settings = z.strictObject({
  directory: z.string().min(1).max(4096).refine(isAbsolute),
  snapshotTtlSeconds: z.int().min(1).max(86400).optional(),
  maxAgeSeconds: z.int().min(1).max(90 * 86400).default(30 * 86400),
});
const maxFile = 5 * 1024 * 1024;
const version = Buffer.from("HuGR-local-history-v1");
const record = z.strictObject({ at: z.int().nonnegative(), value: z.json() });
const batch = z.record(z.string().regex(/^[a-f0-9]{64}$/), record);
// The original format contains only checkpoint slots. A snapshot, when
// explicitly requested, must commit atomically with the same checkpoints.
const snapshot = z.strictObject({
  selection: z.string().regex(/^[a-f0-9]{64}$/),
  expiresAt: z.int().positive(),
  seeded: z.array(z.string()).max(38),
  records: z.array(z.strictObject({
    id: z.string(), at: z.int().nonnegative(),
    scope: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
    data: z.json(),
  })).max(38),
});
const stored = z.strictObject({ version: z.literal(2), slots: batch, snapshot });
const fail = code => { throw new CollectionFailure(code); };
export class Bootstrap extends Error {}

export function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k])]));
  }
  return value;
}

function seal(key, data) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(version);
  const bytes = cipher.update(JSON.stringify(data), "utf8");
  return Buffer.concat([nonce, bytes, cipher.final(), cipher.getAuthTag()]);
}

async function restore(key, path) {
  let bytes;
  try { bytes = await loadBytes(path, maxFile, true); }
  catch (e) {
    if (e.code === "ENOENT") return { slots: {} };
    throw e;
  }
  const cipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12));
  cipher.setAAD(version);
  cipher.setAuthTag(bytes.subarray(-16));
  const data = Buffer.concat([cipher.update(bytes.subarray(12, -16)), cipher.final()]);
  const raw = JSON.parse(data.toString("utf8"));
  return raw?.version === 2 ? stored.parse(raw) : { slots: batch.parse(raw) };
}

async function replace(directory, path, bytes) {
  const temp = join(directory, ".pending-" + randomBytes(16).toString("hex"));
  if (bytes.length > maxFile) fail("history_limit");
  const file = await open(temp, "wx", 0o600);
  try {
    try {
      await file.writeFile(bytes);
      await file.sync();
    } finally { await file.close(); }
    await rename(temp, path);
  } catch (e) {
    await unlink(temp).catch(() => {});
    throw e;
  }
}

function historyKey(env) {
  const secret = env.HUGR_MCP_HISTORY_KEY;
  if (typeof secret !== "string" || !/^[0-9a-fA-F]{64}$/.test(secret)) fail("history_key_required");
  return Buffer.from(secret, "hex");
}

async function checkDirectory(directory) {
  const stat = await lstat(directory);
  if (!stat.isDirectory() || stat.uid !== process.getuid() || (stat.mode & 0o077)) fail("history_permissions");
}

// Never acquire a writer lock or advance history during preflight or replay.
// Atomic rename lets a reader see only one fully committed generation.
export async function inspectHistory(config, dependencies, preflight = false) {
  const key = historyKey(dependencies.env ?? process.env);
  const { directory } = config;
  try {
    try { await checkDirectory(directory); }
    catch (e) {
      if (e.code !== "ENOENT") throw e;
      if (!preflight) fail("snapshot_missing");
      await access(dirname(directory), constants.W_OK | constants.X_OK);
      return;
    }
    if (preflight) {
      await access(directory, constants.W_OK | constants.X_OK);
      try { await lstat(join(directory, ".writer")); fail("history_busy"); }
      catch (e) { if (e.code !== "ENOENT") throw e; }
    }
    const { slots, snapshot } = await restore(key, join(directory, "observations.bin"));
    const now = Math.floor((dependencies.clock ?? Date.now)() / 1000);
    if (Object.values(slots).some(s => s.at > now)) fail("history_clock");
    if (!preflight && !snapshot) fail("snapshot_missing");
    return snapshot;
  } catch (e) {
    if (e instanceof CollectionFailure) throw e;
    fail("history_unavailable");
  } finally { key.fill(0); }
}

export async function withHistory(config, dependencies, collect) {
  if (!config) return collect(null);
  const env = dependencies.env ?? process.env;
  const key = historyKey(env);
  const { directory, maxAgeSeconds } = config;
  const lock = join(directory, ".writer");
  const path = join(directory, "observations.bin");
  let handle;
  try {
    try { await mkdir(directory, { mode: 0o700 }); }
    catch (err) { if (err.code !== "EEXIST") throw err; }
    await checkDirectory(directory);
    try { handle = await open(lock, "wx", 0o600); }
    catch (err) {
      if (err.code === "EEXIST") fail("history_busy");
      throw err;
    }
    const { slots: db } = await restore(key, path);
    const start = Math.floor((dependencies.clock ?? Date.now)() / 1000);
    for (const [id, row] of Object.entries(db)) {
      if (row.at > start) fail("history_clock");
      if (start - row.at > maxAgeSeconds) delete db[id];
    }
    function scoped({ id, connection, historyKey, kind }, now) {
      // A local comparison must never inspect provider credentials or share
      // a slot with a remote comparison, even when both use the same labels.
      const identity = [id, connection, historyKey, kind === "local" ? { local: true } : credentialIdentity(id, env)];
      const slot = createHmac("sha256", key).update(JSON.stringify(canonical(identity))).digest("hex");
      const previous = db[slot] ?? null;
      if (previous && previous.at >= now) fail("history_clock");
      let saved = false;
      return {
        previous: previous && now - previous.at <= maxAgeSeconds ? structuredClone(previous) : null,
        save(value) {
          const next = record.parse({ at: now, value });
          if (saved || Buffer.byteLength(JSON.stringify(next)) > 65536) fail("history_limit");
          db[slot] = next;
          saved = true;
        },
        bootstrap() {
          if (!saved) fail("invalid_observation");
          throw new Bootstrap();
        },
      };
    }
    const { capture, ...result } = await collect(scoped);
    if (Object.keys(db).length > 64) fail("history_limit");
    const payload = config.snapshotTtlSeconds
      ? stored.parse({ version: 2, slots: db, snapshot: capture }) : db;
    await replace(directory, path, seal(key, payload));
    return result;
  } catch (err) {
    if (err instanceof CollectionFailure) throw err;
    fail("history_unavailable");
  } finally {
    key.fill(0);
    if (handle) {
      try { await handle.close(); await unlink(lock); }
      catch { fail("history_lock"); }
    }
  }
}

// Only copy the operator's selection. Keep inline evidence, time bounds and
// source order exact, and never copy checkpoints into the next collection.
export async function createUpgradeSelection(raw, destination) {
  try {
    if (resolve(destination) !== destination) fail("upgrade_destination");
    const parent = dirname(destination);
    await checkDirectory(parent);
    const fromStore = relative(await realpath(raw.history.directory), await realpath(parent));
    if (fromStore !== ".." && !fromStore.startsWith(".." + sep)) fail("upgrade_destination");
    const history = { ...raw.history, directory: join(destination, "history") };
    settings.parse(history);
    const bytes = JSON.stringify({ ...raw, history }) + "\n";
    if (Buffer.byteLength(bytes) > 1024 * 1024) fail("upgrade_destination");
    await mkdir(destination, { mode: 0o700 });
    await checkDirectory(destination);
    await mkdir(history.directory, { mode: 0o700 });
    await writeFile(join(destination, "selection.json"), bytes, { mode: 0o600, flag: "wx" });
  } catch {
    fail("upgrade_destination");
  }
}
