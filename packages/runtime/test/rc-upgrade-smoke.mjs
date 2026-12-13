// Use a verified beta 2 launcher as the optional second argument for the cross-version rehearsal.
// CI also runs the same private-store round trip on the freshly extracted release by itself.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, realpath, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { tasks as definitions } from "../providers/tasks/index.mjs";
import { archive, packageName, version } from "../bin/release.mjs";

const [current, previous] = process.argv.slice(2);
assert(current && process.argv.length <= 4 && isAbsolute(current) && (!previous || isAbsolute(previous)));
const launcher = await realpath(current);
const expected = (flag, path) => launcher.endsWith(join("bin", packageName + ".mjs"))
  ? { command: process.execPath, args: [launcher, flag, path] }
  : { command: "npx", args: ["--yes", "--ignore-scripts", "--package=" + archive, packageName, flag, path] };
const directory = await mkdtemp(join(tmpdir(), "hugr upgrade "));
const env = { HOME: directory, PATH: "", HUGR_MCP_HISTORY_KEY: randomBytes(32).toString("hex") };
const root = join(directory, "old");
const file = join(directory, "selection.json");
const destination = join(directory, "new");
const updated = join(destination, "selection.json");

function run(launcher, args, failure, input = "", settings = env) {
  const result = spawnSync(process.execPath, [launcher, ...args], { cwd: directory, env: settings,
    encoding: "utf8", input, timeout: 60000 });
  assert.equal(result.status, failure ? 1 : 0, result.error?.message ?? result.stderr);
  if (failure) {
    assert.match(result.stderr, failure);
    assert.equal(result.stdout, "");
    return;
  }
  return result.stdout;
}
const json = (launcher, ...args) => JSON.parse(run(launcher, args));

try {
  assert.equal(run(current, ["--version"]).trim(), version);
  assert.match(run(current, ["--help"]), /--upgrade-plan/);
  // Reproduce the original mismatch between the checkout wizard and its pinned download.
  const price = join(directory, "stripe.json");
  const options = { account: "shop", live: false, price: "price_A", plan: "basic", additionalPrices: [],
    priceHistory: { through: 1700000000, coverage: "complete",
      rows: [{ subscription: "sub_A", price: "price_A", from: 1699999900, until: 1699999999 }] } };
  const answers = ["catalog", "stripe", "stripe/cancellation_spike_analysis", JSON.stringify(options), "", "", ""];
  const configText = run(current, ["--init", price], undefined, answers.join("\n"));
  assert.deepEqual(JSON.parse(configText).mcpServers.hugr, expected("--providers", price));
  const inert = { ...env, STRIPE_SECRET_KEY: "synthetic" };
  const preflight = JSON.parse(run(current, ["--preflight", price], undefined, "", inert));
  assert.equal(preflight.status, "configuration_valid");
  assert.equal(preflight.providerAccess, "not_checked");
  if (previous) run(previous, ["--preflight", price], /invalid_config/, "", inert);
  const shop = join(directory, "shop.json");
  const wizard = run(current, ["--init", shop], undefined, "investigate\ndemo\nall\n");
  assert.deepEqual(JSON.parse(wizard).mcpServers.hugr, expected("--investigate", shop));
  assert.equal(json(current, "--investigation-plan", shop).questions.length, 6);
  const sources = [];
  for (const group of ["aws-metrics", "aws-records", "cloudflare", "pagerduty", "sentry", "stripe", "supabase", "vercel"]) {
    const { tasks } = await import("../providers/tasks/" + group + ".examples.mjs");
    for (const [id, { options }] of Object.entries(tasks)) {
      if (definitions.get(id).kind === "local") sources.push({ id, options, connection: {} });
    }
  }
  const ids = sources.map(s => s.id).sort();
  assert.equal(new Set(ids).size, 30);
  const config = { version: 1, sources, history: { directory: root, snapshotTtlSeconds: 900 } };
  await writeFile(file, JSON.stringify(config), { mode: 0o600 });
  const writer = previous ?? current;
  assert.deepEqual(json(writer, "--collect-once", file), { ready: ids, seeded: [] });
  const sealed = () => readFile(join(root, "observations.bin"));
  const original = await sealed();
  const plan = json(current, "--upgrade-plan", file);
  assert.deepEqual([...plan.ready, ...plan.incompatible].sort(), ids);
  assert.equal(plan.selectionCreated, false);
  if (previous) {
    assert.equal(plan.status, "recollect_required");
    assert.equal(plan.reason, "snapshot_invalid");
    assert.equal(plan.incompatible.length, 15);
    assert(plan.incompatible.includes("cloudflare/campaign_ioc_investigation"));
    run(current, ["--replay", file], /snapshot_invalid.*--upgrade-plan/);
  } else {
    assert.equal(plan.status, "replay_ready");
    assert.deepEqual(plan.ready, ids);
  }
  assert.deepEqual(json(current, "--upgrade-plan", file, destination), { ...plan, selectionCreated: true });
  assert.deepEqual(JSON.parse(await readFile(updated, "utf8")), {
    ...config, history: { ...config.history, directory: join(destination, "history") },
  });
  assert.deepEqual(await readdir(join(destination, "history")), []);
  run(current, ["--upgrade-plan", file, destination], /upgrade_destination/);
  assert.deepEqual(json(current, "--collect-once", updated), { ready: ids, seeded: [] });
  assert.deepEqual(json(current, "--upgrade-plan", updated).ready, ids);
  const names = ids.map(id => definitions.get(id).name).sort();
  for (const [launcher, path] of [[writer, file], [current, updated]]) {
    const client = new Client({ name: "upgrade-smoke", version: "1" });
    try {
      await client.connect(new StdioClientTransport({
        command: process.execPath, args: [launcher, "--replay", path], cwd: directory, env, stderr: "pipe",
      }));
      const { tools } = await client.listTools();
      assert.deepEqual(tools.map(t => t.name).sort(), names);
      for (const name of names) {
        const result = await client.callTool({ name, arguments: {} });
        assert(!result.isError && result.structuredContent?.findings?.answer, name);
      }
    } finally { await client.close(); }
  }
  assert.deepEqual(await sealed(), original);
  console.log(JSON.stringify({ version, previous: previous ? "beta.2" : version, oldReplay: ids.length,
    compatible: plan.ready.length, incompatible: plan.incompatible, newReplay: ids.length, originalPreserved: true }));
} finally { await rm(directory, { recursive: true, force: true }); }
