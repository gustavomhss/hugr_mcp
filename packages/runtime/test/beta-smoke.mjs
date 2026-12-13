// Consumer check. Use an extracted launcher in CI or the public npx URL after publication.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const version = "0.2.0-beta.1";
const name = "hugr-mcp-experimental";
const archive = `https://github.com/gustavomhss/hugr_mcp/releases/download/v${version}/${name}-${version}.tgz`;
const npx = ["--yes", "--ignore-scripts", "--package=" + archive, name];
const launcher = process.argv[2] ?? fileURLToPath(new URL("../bin/local-decisions.mjs", import.meta.url));
const published = launcher === "--published";
assert(published || isAbsolute(launcher));
const command = published ? "npx" : process.execPath;
const prefix = published ? npx : [launcher];
const cwd = await mkdtemp(join(tmpdir(), "hugr beta "));
const env = { HOME: cwd, PATH: published ? process.env.PATH : "", npm_config_cache: join(cwd, "cache"),
  npm_config_update_notifier: "false" };
const file = join(cwd, "selection.json");

function run(flag, input, expected = 0) {
  const child = spawnSync(command, [...prefix, flag, file], { input, cwd, env, encoding: "utf8", timeout: 60000 });
  assert.equal(child.status, expected, child.error?.message ?? child.stderr);
  return child;
}

async function call(args, tool, query, warning) {
  const client = new Client({ name: "beta-consumer", version: "1" });
  const transport = new StdioClientTransport({ command, args: [...prefix, ...args], env, cwd, stderr: "pipe" });
  let logs = "";
  transport.stderr.on("data", chunk => { logs += chunk; });
  try {
    await client.connect(transport);
    assert.deepEqual(client.getServerVersion(), { name, version });
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map(item => item.name), [tool]);
    assert.match(tools[0].description, warning ? /Refresh on demand/i : /Synthetic demo/);
    const reply = await client.callTool({ name: tool, arguments: query });
    assert(!reply.isError);
    if (warning) assert.match(logs, /stripe unavailable/);
    return reply.structuredContent.findings.answer;
  } finally { await client.close(); }
}

try {
  const demo = await call(["--demo"], "stripe_refund_reconciliation", { chargeId: "demo_charge", asOf: 1700000100 });
  assert.equal(demo.confirmedMinor, 350);
  assert.equal(demo.pendingMinor, 200);
  const snippet = JSON.parse(run("--init", "demo\n\n").stdout);
  assert.deepEqual(snippet.mcpServers.hugr, { command: "npx", args: [...npx, "--providers", file] });
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  const selection = { ...JSON.parse(await readFile(file, "utf8")), isolateProviders: true, refreshSeconds: 60 };
  const save = config => writeFile(file, JSON.stringify(config));
  await save(selection);
  assert.equal(JSON.parse(run("--preflight").stdout).status, "configuration_valid");
  for (const invalid of [{ refreshSeconds: 29 }, { refreshSeconds: 86401 }, { bindScope: false },
    { isolateProviders: "true" }, { unexpected: true }]) {
    await save({ ...selection, ...invalid });
    assert.match(run("--preflight", "", 1).stderr, /invalid_config/);
  }
  selection.sources.push({ id: "stripe/ops_charge_refund_resolver",
    options: { mode: "refunds_only", id: "ch_demo", live: false } });
  await save(selection);
  const queue = await call(["--providers", file], "cf_queue_balance", {}, true);
  assert.equal(queue.growth, 60);
  assert.equal(queue.assessment, "accumulation");
  console.log(JSON.stringify({ version, published, demo: true, wizard: true, isolation: true, refreshPolicy: true }));
} finally {
  await rm(cwd, { recursive: true, force: true });
}
