import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { configure } from "./configure.mjs";
import { collectBatch, preflight } from "../providers/session.mjs";

async function destination(t) {
  const dir = await mkdtemp(join(tmpdir(), "hugr setup-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return join(dir, "my selection.json");
}

async function run(path, ...answers) {
  let stdout = "", stderr = "";
  const ok = await configure(path, {
    input: Readable.from([answers.join("\n") + "\n"]),
    output: { write: text => { stdout += text; } },
    diagnostics: { write: text => { stderr += text; } },
  });
  return { ok, stdout, stderr };
}

test("checkout --init emits only MCP JSON on stdout and creates a runnable private local selection", async t => {
  const path = await destination(t);
  const cli = fileURLToPath(new URL("local-decisions.mjs", import.meta.url));
  const child = spawnSync(process.execPath, [cli, "--init", path], {
    input: "demo\n\n", encoding: "utf8", env: { CLOUDFLARE_API_TOKEN: "must-never-escape" },
  });
  assert.equal(child.status, 0, child.stderr);
  const { hugr } = JSON.parse(child.stdout).mcpServers;
  assert.equal(hugr.command, "npx");
  assert.deepEqual(hugr.args, ["--yes", "--ignore-scripts",
    "--package=https://github.com/gustavomhss/hugr_mcp/releases/download/v0.2.0-beta.2/hugr-mcp-experimental-0.2.0-beta.2.tgz",
    "hugr-mcp-experimental", "--providers", path]);
  assert.match(child.stderr, /Synthetic local/);
  const contents = await readFile(path, "utf8");
  assert.doesNotMatch(child.stderr + child.stdout + contents, /must-never-escape|CLOUDFLARE_API_TOKEN/);
  assert.equal((await stat(path)).mode & 0o777, 0o600);
  const { registry } = await collectBatch(JSON.parse(contents), { env: {} });
  const result = await registry.get("cf_queue_balance").invoke({}, new AbortController().signal);
  assert.equal(result.structuredContent.findings.answer.growth, 60);
  assert.equal(result.structuredContent.findings.answer.shortfall, 40);
});

test("seven presets use actual provider schemas, bind scope and identify credentials without reading them", async t => {
  const path = await destination(t);
  const { ok, stderr } = await run(path, "stripe", "ch_demo", "",
    "supabase", "abcdefghijklmnopqrst", "pagerduty", "eu", "A, B, C", "C",
    "vercel", "team_demo", "prj_demo", "", "cloudflare", "a".repeat(32), "",
    "sentry", "de", "acme", "123", "prod", "", "1699999700", "1699999940",
    "aws", "123456789012", "us-east-1", "", "demo-orders", "");
  assert.ok(ok, stderr);
  const bytes = await readFile(path, "utf8");
  const selection = JSON.parse(bytes);
  assert.equal(selection.sources.length, 7, stderr);
  assert.equal(selection.bindScope, true);
  assert.deepEqual(selection.sources[0].options, { mode: "refunds_only", id: "ch_demo", live: false });
  assert.deepEqual(selection.sources[2].options, { services: ["A", "B", "C"], focus: ["C"] });
  assert.deepEqual(selection.sources[5].connection, { region: "de" });
  assert.deepEqual(selection.sources[6].connection, { accountId: "123456789012", region: "us-east-1" });
  const keys = ["STRIPE_SECRET_KEY", "SUPABASE_ACCESS_TOKEN", "PAGERDUTY_API_TOKEN", "VERCEL_TOKEN",
    "CLOUDFLARE_API_TOKEN", "SENTRY_AUTH_TOKEN", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN"];
  for (const key of keys) assert.ok(stderr.includes(key), key);
  assert.doesNotMatch(bytes, /TOKEN|SECRET|KEY|configuration-only/);
  await assert.rejects(preflight(selection, { env: {} }), { code: "not_configured" });
  const env = Object.fromEntries(keys.map(k => [k, "not-used"]));
  assert.equal((await preflight(selection, { env })).providerAccess, "not_checked");
});

test("catalog accepts names from both registries and rejects invalid input without echo or duplicate entries", async t => {
  const path = await destination(t);
  const { ok, stderr, stdout } = await run(path,
    "stripe", "ch_bad", "accidental-secret",
    "catalog", "stripe", "stripe_refund_reconciliation",
    '{"mode":"refunds_only","id":"ch_test","live":true}', '{"token":"accidental-secret"}',
    "catalog", "stripe", "stripe_refund_reconciliation",
    '{"mode":"refunds_only","id":"ch_test","live":true}', "",
    "stripe", "ch_second", "",
    "catalog", "pagerduty", "pd_dependency_paths", '{"services":["A","B"],"focus":["B"]}', '{"region":"us"}', "");
  assert.ok(ok, stderr);
  assert.match(stderr, /already selected/);
  assert.match(stderr, /Invalid preset/);
  const bytes = await readFile(path, "utf8");
  assert.doesNotMatch(stderr + stdout + bytes, /accidental-secret|ch_second/);
  const { sources } = JSON.parse(bytes);
  assert.equal(sources.length, 2);
  assert.equal(sources[0].options.live, true);
  assert.equal(sources[1].id, "pagerduty/service_topology_snapshot");
});

test("invalid paths, interrupted sessions and symlinks cannot overwrite a file", async t => {
  const path = await destination(t);
  assert.equal((await run("relative.json", "demo", "")).ok, false);
  assert.equal((await run(path, "demo")).ok, false);
  assert.equal((await run(path, "stripe", "invalid", "test")).ok, false);
  await assert.rejects(stat(path), { code: "ENOENT" });
  await writeFile(path, "keep");
  await symlink(path, path + ".link");
  for (const name of [path, path + ".link"]) {
    const result = await run(name, "demo", "");
    assert.equal(result.ok, false);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /already exists/);
  }
  assert.equal(await readFile(path, "utf8"), "keep");
});
