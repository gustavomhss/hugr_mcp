// Consumer check. Only --published may fetch a release.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { archive, packageName as name, version } from "../bin/release.mjs";

const npx = source => ["--yes", "--ignore-scripts", "--package=" + source, name];
const launcher = process.argv[2] ?? fileURLToPath(new URL("../bin/local-decisions.mjs", import.meta.url));
const published = launcher === "--published";
const offline = launcher === "--archive";
assert(offline ? process.argv.length === 4 && isAbsolute(process.argv[3])
  : process.argv.length <= 3 && (published || isAbsolute(launcher)));
const command = published || offline ? "npx" : process.execPath;
const prefix = offline ? ["--offline", ...npx(process.argv[3])] : published ? npx(archive) : [launcher];
const cwd = await mkdtemp(join(tmpdir(), "hugr consumer "));
const env = { HOME: cwd, PATH: published || offline ? process.env.PATH : "", npm_config_cache: join(cwd, "cache"),
  npm_config_update_notifier: "false", npm_config_audit: "false", npm_config_fund: "false" };
const file = join(cwd, "selection.json");

function run(flag, input, expected = 0) {
  const args = flag === "--version" ? [flag] : [flag, file];
  const child = spawnSync(command, [...prefix, ...args], { input, cwd, env, encoding: "utf8", timeout: 60000 });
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
    if (!warning) {
      for (const [field, value, hint] of [["chargeId", "other_charge", /alias/], ["asOf", query.asOf - 1, /observedAt/]]) {
        const failed = await client.callTool({ name: tool, arguments: { ...query, [field]: value } });
        assert.equal(failed.isError, true);
        const issue = JSON.parse(failed.content[0].text);
        assert.equal(issue.error, "tool_failed");
        assert.equal(issue.field, field);
        assert.match(issue.hint, hint);
        assert.doesNotMatch(failed.content[0].text, /demo_charge|other_charge|1700000/);
      }
    }
    const reply = await client.callTool({ name: tool, arguments: query });
    assert(!reply.isError);
    if (warning) assert.match(logs, /stripe unavailable/);
    return reply.structuredContent.findings.answer;
  } finally { await client.close(); }
}

try {
  assert.equal(run("--version").stdout, version + "\n");
  const demo = await call(["--demo"], "stripe_refund_reconciliation", { chargeId: "demo_charge", asOf: 1700000100 });
  assert.equal(demo.confirmedMinor, 350);
  assert.equal(demo.pendingMinor, 200);
  const snippet = JSON.parse(run("--init", "demo\n\n").stdout);
  const installed = !published && !offline && launcher.endsWith(join("bin", name + ".mjs"));
  assert.deepEqual(snippet.mcpServers.hugr, installed
    ? { command: process.execPath, args: [await realpath(launcher), "--providers", file] }
    : { command: "npx", args: [...npx(archive), "--providers", file] });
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
  console.log(JSON.stringify({ version, published, offline, demo: true, wizard: true, isolation: true, refreshPolicy: true }));
} finally {
  await rm(cwd, { recursive: true, force: true });
}
