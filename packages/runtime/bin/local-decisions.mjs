#!/usr/bin/env node
// Development candidate launcher only. Never accept file paths from MCP.
import { createHash } from "node:crypto";
import { join } from "node:path";
import { constants, open, opendir } from "node:fs/promises";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

async function loadBytes(path) {
  const limit = 1024 * 1024;
  const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
  try {
    const stat = await file.stat();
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

async function loadFile(path) {
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await loadBytes(path)));
}

// A host-chosen flat directory in a trusted checkout. No SQL text, paths or
// filenames enter the report. Use the file's timestamp prefix as the ID.
async function migrations(dir, revision, historyPath) {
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
  const manifest = { revision, coverage: "complete", files };
  const history = await loadFile(historyPath);
  return { version: 1, sources: [{ id: "supabase/schema_deploy_gate", data: { manifest, history } }] };
}

const args = process.argv.slice(2);
const provider = args[0] === "--providers" || args[0] === "--provider-schemas";
let providerError;
try {
  const fromSql = args[0] === "--migrations";
  if (args.length !== (fromSql ? 4 : args[0] === "--providers" ? 2 : 1)) throw Error();
  await import("tsx");
  const { bindDecisions, sourceSchemas } = await import("../src/candidates/operational-decisions.ts");
  const remote = provider ? await import("../providers/session.mjs") : null;
  if (provider) providerError = (await import("../providers/transport.mjs")).CollectionFailure;
  if (args[0] === "--schemas" || args[0] === "--provider-schemas") {
    process.stdout.write(JSON.stringify(provider ? remote.providerSchemas() : sourceSchemas(), null, 2) + "\n");
  } else {
    const { createLocalServer } = await import("../src/server.ts");
    const { readResultTextMode } = await import("../src/result-text.ts");
    const tools = provider
      ? await remote.collectDecisions(await loadFile(args[1]))
      : bindDecisions(fromSql ? await migrations(args[1], args[2], args[3]) : await loadFile(args[0]));
    const server = createLocalServer(tools, { textMode: readResultTextMode(process.env.HUGR_MCP_TEXT_MODE) });
    await server.connect(new StdioServerTransport());
  }
} catch (error) {
  if (provider) {
    const reason = providerError && error instanceof providerError
      ? [error.id, error.code].filter(Boolean).join(" ") : "invalid_setup";
    process.stderr.write("Provider decisions failed to start (" + reason + "). See --provider-schemas.\n");
  } else process.stderr.write("Local decisions failed to start. Check workspace dependencies and the version 1 source file (maximum 1 MiB). Use --schemas for data formats.\n");
  process.exitCode = 1;
}
