// Linux consumer gate. The test driver uses the workspace's pinned official
// client. Only the installed npm executable and synthetic inputs run in the
// consumer directory, with no checkout dependencies or provider credentials.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { archiveName, packageName, version } from "../packages/runtime/bin/release.mjs";

const runtime = createRequire(new URL("../packages/runtime/package.json", import.meta.url));
const { Client } = runtime("@modelcontextprotocol/sdk/client/index.js");
const { StdioClientTransport } = runtime("@modelcontextprotocol/sdk/client/stdio.js");
const root = fileURLToPath(new URL("..", import.meta.url));
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const args = process.argv.slice(2);
assert(!args.length || (args.length === 2 && args[0] === "--out-dir" && isAbsolute(args[1])),
  "Usage: node scripts/check-rc-consumer.mjs [--out-dir ABSOLUTE_PATH]");
const output = args[1] ?? join(root, "dist/experimental");
const archive = join(output, archiveName);
const digest = sha256(await readFile(archive));
const receipt = JSON.parse(await readFile(join(output, "build-receipt.json")));
assert.equal(receipt.archive.file, archiveName);
assert.equal(receipt.archive.sha256, digest);

// Byte-for-byte packages/runtime/examples from v1.4.0, commit
// 1581cbdaecd023aed29d5ce0cbd1580a2b6c3aa1. Reuse two unchanged files.
// Preserve these hashes and move the originals to fixtures if examples evolve.
const examples = [
  ["packages/runtime/examples/refunds.source.json", "431fe9be2771598d5dbb7bef24cd35f9234e7e4efb24c2be200abb6a02ba5aa6"],
  ["packages/runtime/examples/investigation.json", "efdad53d7ccee17385bc38e7aedcb0d7d685bf2cb5a3e517b47d609b9a9c3480"],
  ["scripts/fixtures/v1.4.0/build-growth.json", "00d3cea289a352f74a85bfe149b593b24bdce8ef8f4cea3197bfb97349622721"],
  ["scripts/fixtures/v1.4.0/build-stage.json", "e4c0c607959f47b1931b98a9c806b40f5705e226de53630001a76f44c39e243a"],
];
const refund = "stripe_refund_reconciliation";
const builds = ["vercel_artifact_growth_by_label", "vercel_build_stage_regression"];
const questions = ["investigate_revenue_drop", "investigate_deployment_regression", "investigate_latency_spike",
  "investigate_incident_blast_radius", "investigate_cost_anomaly", "investigate_payment_failure"];

async function checkSession(options, names, verify) {
  const client = new Client({ name: "rc-consumer", version: "1" });
  const transport = new StdioClientTransport({ ...options, stderr: "pipe" });
  let stderr = "";
  transport.stderr.on("data", chunk => { stderr += chunk; });
  const errors = [];
  client.onerror = error => errors.push(error.message);
  try {
    await client.connect(transport);
    assert.deepEqual(client.getServerVersion(), { name: packageName, version });
    const { tools, nextCursor } = await client.listTools();
    assert.equal(nextCursor, undefined);
    assert.deepEqual(tools.map(t => t.name).sort(), [...names].sort());
    for (const tool of tools) {
      assert.equal(tool.annotations.readOnlyHint, true);
      assert.equal(tool.annotations.destructiveHint, false);
      assert.equal(tool.inputSchema.type, "object");
      assert.equal(tool.outputSchema.type, "object");
    }
    const call = async (name, params) => {
      const result = await client.callTool({ name, arguments: params });
      assert(!result.isError, name);
      const report = result.structuredContent;
      assert.equal(report.protocol, "hugr/observation/1");
      assert.equal(report.tool, name);
      const text = JSON.stringify(report);
      assert(Buffer.byteLength(text) <= 20_000);
      assert.deepEqual(result.content, [{ type: "text", text }]);
      return report;
    };
    const reject = async (name, params, error) => {
      assert.deepEqual(await client.callTool({ name, arguments: params }), {
        isError: true, content: [{ type: "text", text: JSON.stringify({ error }) }],
      });
    };
    await verify(call, reject);
  } finally {
    await client.close();
  }
  assert.deepEqual(errors, []);
  assert.equal(stderr, "");
}

async function check(cwd) {
  const env = { HOME: cwd, PATH: dirname(process.execPath) + ":/usr/bin:/bin" };
  const command = join(cwd, "node_modules/.bin/hugr-mcp");
  function run(program, argv, expected = 0) {
    const result = spawnSync(program, argv, { env, cwd, encoding: "utf8", timeout: 60_000 });
    if (result.error) throw result.error;
    assert.equal(result.status, expected, argv[0] + ": " + result.stderr);
    if (expected) {
      assert.equal(result.stdout, "");
      assert.match(result.stderr, /retired in HuGR MCP 2.*--init.*--investigate.*docs\/upgrade\.md/);
    }
    return result.stdout;
  }
  await writeFile(join(cwd, "package.json"), '{"name":"rc-consumer","private":true}');
  run("npm", ["install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund", "--omit=dev",
    "--cache", join(cwd, "npm-cache"), "--userconfig", join(cwd, "user.npmrc"),
    "--globalconfig", join(cwd, "global.npmrc"), archive]);
  assert.equal(await realpath(command), join(cwd, "node_modules/hugr-mcp/bin/hugr-mcp.mjs"));
  const lock = JSON.parse(await readFile(join(cwd, "package-lock.json")));
  assert.deepEqual(Object.keys(lock.packages).sort(), ["", "node_modules/hugr-mcp"]);
  assert.equal(lock.packages["node_modules/hugr-mcp"].version, version);
  assert.equal(run(command, ["--version"]), version + "\n");
  const session = (args, names, verify) => checkSession({ command, args, cwd, env }, names, verify);

  const [source, incident, selection, plan] = await Promise.all(examples.map(async ([file, hash]) => {
    const data = await readFile(join(root, file));
    assert.equal(sha256(data), hash, file);
    const path = join(cwd, file.split("/").at(-1));
    await writeFile(path, data, { mode: 0o600 });
    return path;
  }));
  for (const arg of ["--demo", source]) {
    await session([arg], [refund], async (call, reject) => {
      const { findings: { answer } } = await call(refund, { chargeId: "demo_charge", asOf: 1700000100 });
      assert.equal(answer.confirmedMinor, 350);
      assert.equal(answer.pendingMinor, 200);
      assert.equal(answer.rows.find(row => row.state === "failed").amountMinor, 450);
      await reject(questions[0], {}, "unknown_tool");
    });
  }
  const preflight = JSON.parse(run(command, ["--preflight", selection]));
  assert.equal(preflight.providerAccess, "not_checked");
  assert.deepEqual(preflight.sources.map(s => [s.id, s.kind]), [
    ["vercel/artifact_storage_audit", "local"], ["vercel/build_cache_health", "local"],
  ]);
  await session(["--providers", selection], builds, async (call, reject) => {
    const storage = (await call(builds[0], {})).findings;
    const build = (await call(builds[1], {})).findings;
    assert.equal(storage.kind, "local");
    assert.equal(build.kind, "local");
    assert.equal(storage.answer.netBytes, 0);
    assert.equal(storage.answer.knownGrowth, 30);
    assert.equal(build.answer.rows.find(row => row.stage === "compile").deltaSeconds, 50);
    await reject(builds[0], { project: "other" }, "invalid_arguments");
  });
  const preview = JSON.parse(run(command, ["--investigation-plan", incident]));
  assert.equal(preview.synthetic, true);
  assert.equal(preview.providerAccess, "not_checked");
  // This case plans one fixed local question over inline monitor intervals.
  assert.deepEqual(preview.collection, ["cloudflare/incident_triage"]);
  const monitor = JSON.parse(await readFile(incident)).sources.find(s => s.id === preview.collection[0]);
  assert(monitor.options.observations && !monitor.options.api);
  assert.deepEqual(preview.questions.map(q => q.name).sort(), [...questions].sort());
  await session(["--investigate", incident], questions, async (call, reject) => {
    for (const name of questions) {
      const summary = await call(name, {});
      assert.deepEqual(await call(name, { detail: "summary" }), summary);
      const evidence = await call(name, { detail: "evidence" });
      assert.equal(summary.findings.detail, "summary");
      assert.equal(summary.findings.causality, "not_established");
      assert.equal(summary.findings.outcome, "observed");
      assert.equal(summary.findings.evidenceSha256, sha256(JSON.stringify(evidence)));
      assert.equal(evidence.findings.outcome, summary.findings.outcome);
      assert.equal(evidence.findings.coverage, summary.findings.coverage);
      assert(evidence.findings.evidence.length > 0);
    }
    await reject(questions[0], { detail: "other" }, "invalid_arguments");
    await reject(refund, {}, "unknown_tool");
  });
  const retired = [["studio"], ["--compose", selection, plan], ["--compose-demand", selection],
    ["--query-execute", plan, selection], ["--query-catalog"], ["--ops-catalog"], ["--release-catalog"],
    ["--investigate-ops", plan], ["--investigate-release", plan]];
  for (const argv of retired) run(command, argv, 1);
  console.log(JSON.stringify({ rcConsumer: "PASS", version, archive: archiveName, sha256: digest,
    migratedFrom: "1.4.0", fixtures: examples.length, investigations: questions.length,
    localDiagnostics: builds.length + 1, retiredCommands: retired.length }));
}

const temp = await realpath(tmpdir());
assert(!(temp + sep).startsWith(root), "Choose a temporary directory outside the checkout");
const cwd = await mkdtemp(join(temp, "hugr-rc-"));
try { await check(cwd); } finally { await rm(cwd, { recursive: true, force: true }); }
