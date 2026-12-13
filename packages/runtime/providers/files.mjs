import { createHash } from "node:crypto";
import { join } from "node:path";
import { constants, open, opendir } from "node:fs/promises";

export async function loadBytes(path, limit = 1024 * 1024, privateFile = false) {
  const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
  try {
    const stat = await file.stat();
    if (privateFile && (stat.uid !== process.getuid() || (stat.mode & 0o077) || stat.nlink !== 1)) throw Error();
    if (!stat.isFile() || stat.size > limit) throw Error();
    const bytes = Buffer.alloc(stat.size + 1);
    let offset = 0;
    while (offset < bytes.length) {
      const result = await file.read(bytes, offset, bytes.length - offset, offset);
      if (!result.bytesRead) break;
      offset += result.bytesRead;
    }
    if (offset !== stat.size) throw Error();
    return bytes.subarray(0, offset);
  } finally {
    await file.close();
  }
}

export async function loadFile(path) {
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await loadBytes(path)));
}

// A host-chosen flat directory in a trusted checkout. No SQL text, paths or
// filenames enter the report. Use the file's timestamp prefix as the ID.
export async function migrationManifest(dir, revision) {
  const files = [];
  const ids = new Set();
  let entries = 0;
  for await (const entry of await opendir(dir)) {
    if (++entries > 256) throw Error();
    if (!/\.sql$/i.test(entry.name)) continue;
    const match = /^([0-9]{14})_[A-Za-z0-9_-]+\.sql$/.exec(entry.name);
    if (!match || !entry.isFile() || ids.has(match[1]) || files.length >= 24) throw Error();
    ids.add(match[1]);
    const bytes = await loadBytes(join(dir, entry.name));
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    files.push({ id: match[1], hash: { basis: "bytes", sha256 } });
  }
  if (!files.length) throw Error();
  files.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return { revision, coverage: "complete", files };
}
