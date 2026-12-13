// Opt-in, private, single-writer history. One encrypted batch replaces the
// previous one only after every selected source has validated successfully.
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { mkdir, lstat, open, rename, unlink } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { z } from "zod";
import { loadBytes } from "./files.mjs";
import { CollectionFailure, credentialIdentity } from "./transport.mjs";

export const settings = z.strictObject({
  directory: z.string().min(1).max(4096).refine(isAbsolute),
  maxAgeSeconds: z.int().min(1).max(90 * 86400).default(30 * 86400),
});
const maxFile = 5 * 1024 * 1024;
const version = Buffer.from("HuGR-local-history-v1");
const record = z.strictObject({ at: z.int().nonnegative(), value: z.json() });
const batch = z.record(z.string().regex(/^[a-f0-9]{64}$/), record);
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
    if (e.code === "ENOENT") return {};
    throw e;
  }
  const cipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12));
  cipher.setAAD(version);
  cipher.setAuthTag(bytes.subarray(-16));
  const data = Buffer.concat([cipher.update(bytes.subarray(12, -16)), cipher.final()]);
  return batch.parse(JSON.parse(data.toString("utf8")));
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

export async function withHistory(config, dependencies, collect) {
  if (!config) return collect(null);
  const env = dependencies.env ?? process.env;
  const secret = env.HUGR_MCP_HISTORY_KEY;
  if (!/^[0-9a-fA-F]{64}$/.test(secret ?? "")) fail("history_key_required");
  const key = Buffer.from(secret, "hex");
  const { directory, maxAgeSeconds } = config;
  const lock = join(directory, ".writer");
  const path = join(directory, "observations.bin");
  let handle;
  try {
    try { await mkdir(directory, { mode: 0o700 }); }
    catch (err) { if (err.code !== "EEXIST") throw err; }
    const stat = await lstat(directory);
    if (!stat.isDirectory() || stat.uid !== process.getuid() || (stat.mode & 0o077)) fail("history_permissions");
    try { handle = await open(lock, "wx", 0o600); }
    catch (err) {
      if (err.code === "EEXIST") fail("history_busy");
      throw err;
    }
    const db = await restore(key, path);
    const start = Math.floor((dependencies.clock ?? Date.now)() / 1000);
    for (const [id, row] of Object.entries(db)) {
      if (row.at > start) fail("history_clock");
      if (start - row.at > maxAgeSeconds) delete db[id];
    }
    function scoped({ id, connection, historyKey }, now) {
      const identity = [id, connection, historyKey, credentialIdentity(id, env)];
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
    const result = await collect(scoped);
    if (Object.keys(db).length > 64) fail("history_limit");
    await replace(directory, path, seal(key, db));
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
