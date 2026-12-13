// Optional real-stdio backend for the existing operator-example assertions.
// The child uses only the extracted launcher plus one fixture-only JS preload.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { isBuiltin } from "node:module";
import { isAbsolute, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { build } from "esbuild";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const exec = promisify(execFile);
export async function bundleProviderTaskPreload(directory) {
  const preload = join(directory, "provider-tasks-preload.mjs");
  const result = await build({
    entryPoints: [fileURLToPath(new URL("./provider-tasks-preload.mjs", import.meta.url))],
    outfile: preload, bundle: true, platform: "node", target: "node22.12", format: "esm", metafile: true,
    logLevel: "silent",
  });
  assert.equal(result.warnings.length, 0);
  for (const output of Object.values(result.metafile.outputs)) {
    assert(output.imports.every(item => item.external && isBuiltin(item.path)), "Fixture preload must be standalone JS");
  }
  for (const path of Object.keys(result.metafile.inputs)) {
    assert(!path.includes("node_modules") && !path.endsWith(".ts"), "No loader or product dependency in fixture preload");
  }
  return preload;
}

export async function createProviderLauncher({ launcher, preload, directory, id, env }) {
  assert(isAbsolute(launcher) && isAbsolute(preload) && isAbsolute(directory));
  const trace = join(directory, "boundary-reads.jsonl");
  await writeFile(trace, "", { flag: "wx", mode: 0o600 });
  const active = new Set();
  let sequence = 0;
  async function params(flag, config) {
    const file = join(directory, "selection-" + ++sequence + ".json");
    await writeFile(file, JSON.stringify(config), { flag: "wx", mode: 0o600 });
    const replay = flag === "--replay";
    return {
      command: process.execPath, cwd: directory, stderr: "pipe",
      args: ["--import", pathToFileURL(preload).href, launcher, flag, file],
      env: { PATH: "", HOME: directory,
        ...(replay ? { HUGR_MCP_HISTORY_KEY: env.HUGR_MCP_HISTORY_KEY } : env),
        TEST_PROVIDER_TASK: id, TEST_PROVIDER_TRACE: trace,
        TEST_PROVIDER_PHASE: replay ? "replay" : flag === "--providers" ? "collect" : "offline" },
    };
  }
  async function command(flag, config) {
    assert(["--preflight", "--evidence-templates"].includes(flag));
    const selected = await params(flag, config);
    const result = await exec(selected.command, selected.args, {
      cwd: selected.cwd, env: selected.env, timeout: 15_000, maxBuffer: 4_000_000,
    });
    assert.equal(result.stderr, "", flag + " diagnostics");
    return JSON.parse(result.stdout);
  }
  async function close(handle) {
    if (!active.delete(handle)) return;
    await handle.client.close();
    assert.equal(handle.diagnostics(), "", "Packaged provider diagnostics");
  }
  async function start(flag, config) {
    assert(["--providers", "--replay"].includes(flag));
    const transport = new StdioClientTransport(await params(flag, config));
    const client = new Client({ name: "provider-smoke", version: "1" });
    let diagnostics = "";
    transport.stderr.on("data", chunk => { diagnostics += chunk; });
    const handle = { client, diagnostics: () => diagnostics };
    active.add(handle);
    try {
      await client.connect(transport, { timeout: 15_000 });
      return handle;
    } catch (error) {
      active.delete(handle);
      await client.close();
      if (flag === "--replay" && diagnostics ===
        "Provider decisions failed to start (snapshot_mismatch). See --provider-schemas.\n") {
        throw Object.assign(Error("snapshot_mismatch"), { code: "snapshot_mismatch" });
      }
      throw Error("Packaged provider startup failed: " + diagnostics, { cause: error });
    }
  }
  return {
    preflight: config => command("--preflight", config),
    templates: config => command("--evidence-templates", config),
    collect: config => start("--providers", config),
    replay: async config => ({ registry: await start("--replay", config) }),
    close,
    async counts() {
      const result = { reads: 0, identityReads: 0, additionalProviderReads: 0 };
      const lines = (await readFile(trace, "utf8")).trim();
      for (const line of lines ? lines.split("\n") : []) {
        const kind = JSON.parse(line);
        assert(["provider", "identity", "unexpected"].includes(kind));
        result[kind === "provider" ? "reads" : kind === "identity" ? "identityReads" : "additionalProviderReads"]++;
      }
      return result;
    },
    async closeAll() {
      const results = await Promise.allSettled([...active].map(close));
      for (const result of results) if (result.status === "rejected") throw result.reason;
    },
  };
}
