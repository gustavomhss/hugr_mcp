import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { mkdtemp, readFile, readdir, rm, stat, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { getDefaultEnvironment, StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { PAGERDUTY_GROUPING_ORACLES } from "./pagerduty-grouping-observation-oracles.mjs";
import { PAGERDUTY_MOCK_SCOPE, PAGERDUTY_MOCK_TOKEN } from "./pagerduty-grouping-sources.mjs";

const launcher = fileURLToPath(new URL("../bin/pagerduty-grouping-acceptance.mjs", import.meta.url));
const fixture = fileURLToPath(new URL("./pagerduty-grouping-acceptance-fixture.mjs", import.meta.url));
const sourceRoot = fileURLToPath(new URL("../../../", import.meta.url));
const run = promisify(execFile);
const sha256 = value => createHash("sha256").update(value).digest("hex");
const env = {
  HUGR_PAGERDUTY_API_TOKEN: PAGERDUTY_MOCK_TOKEN, HUGR_PAGERDUTY_REGION: "us",
  HUGR_PAGERDUTY_SERVICE_ID: PAGERDUTY_MOCK_SCOPE.id, HUGR_PAGERDUTY_SERVICE_NAME: PAGERDUTY_MOCK_SCOPE.name,
};

function assertPrivateReceipt({ startedAt, finishedAt, ...fields }) {
  // At 10:00–19:59 UTC a canonical ISO timestamp contains the fixture ID "T1".
  // Check both timestamps exactly and scan all other keys and values, including nested ones.
  for (const value of [startedAt, finishedAt]) {
    assert.equal(new Date(value).toISOString(), value);
  }
  assert.ok(Date.parse(startedAt) <= Date.parse(finishedAt));
  const summary = JSON.stringify(fields);
  for (const secret of [PAGERDUTY_MOCK_TOKEN, "Checkout", "S1", "S2", "T1", "cursor-A"]) assert.ok(!summary.includes(secret));
}

export async function runPagerDutyGroupingAcceptanceInstallSmoke({ productionDependenciesOnly = false } = {}) {
  const times = { startedAt: "2026-12-13T10:00:00.000Z", finishedAt: "2026-12-13T19:59:59.999Z" };
  assertPrivateReceipt(times);
  assert.throws(() => assertPrivateReceipt({ ...times, observations: [{ setting: "id=T1" }] }), assert.AssertionError);
  assert.throws(() => assertPrivateReceipt({ ...times, startedAt: times.startedAt + "T1" }));
  if (productionDependenciesOnly) {
    const requireRuntime = createRequire(new URL("../package.json", import.meta.url));
    for (const dependency of ["vitest", "typescript"]) assert.throws(() => requireRuntime.resolve(dependency), { code: "MODULE_NOT_FOUND" });
  }
  await import("tsx");
  const { capturePagerDutyGrouping } = await import("../src/acceptance/pagerduty-grouping-capture.ts");
  const cwd = await mkdtemp(join(tmpdir(), "hugr pagerduty capture "));
  const results = [];
  let connections = 0;
  try {
    let expectedSource = { commit: null, tree: null, dirty: null };
    try {
      const options = { cwd: sourceRoot, env: getDefaultEnvironment(), timeout: 3_000 };
      const { stdout } = await run("git", ["rev-parse", "HEAD", "HEAD^{tree}"], options);
      const [commit, tree] = stdout.trim().split(/\r?\n/);
      const dirty = (await run("git", ["status", "--porcelain=v1", "--untracked-files=normal"], options)).stdout.length > 0;
      expectedSource = { commit, tree, dirty };
    } catch { /* A copied installation can have no Git identity. */ }
    for (const args of [[], ["--preflight"]]) {
      const empty = await run(process.execPath, [launcher, ...args], { cwd, env: getDefaultEnvironment(), timeout: 10_000 });
      assert.equal(empty.stderr, "");
      const report = JSON.parse(empty.stdout);
      assert.equal(report.status, "not_run"); assert.equal(report.configuration.status, "missing");
      assert.equal(report.configuration.missingVariables.length, 4);
      assert.equal(report.liveAcceptance, "not_run");
      const ready = await run(process.execPath, [launcher, ...args], { cwd, env: { ...getDefaultEnvironment(), ...env }, timeout: 10_000 });
      assert.equal(ready.stderr, "");
      assert.deepEqual(JSON.parse(ready.stdout), {
        schemaVersion: 1, status: "not_run", configuration: { status: "ready", missingVariables: [] },
        liveAcceptance: "not_run", utility: "not_measured",
      });
      for (const secret of [PAGERDUTY_MOCK_TOKEN, PAGERDUTY_MOCK_SCOPE.id, PAGERDUTY_MOCK_SCOPE.name]) assert.ok(!ready.stdout.includes(secret));
    }
    for (const args of [["--live"], ["--fixture", "configured"], ["--preflight", "--live"], ["--live", "--output-dir", cwd]]) {
      await assert.rejects(run(process.execPath, [launcher, ...args], { cwd, env: { ...getDefaultEnvironment(), ...env }, timeout: 10_000 }), error => {
        assert.equal(error.code, 1); assert.equal(error.stderr, "");
        assert.ok(["not_run", "failed"].includes(JSON.parse(error.stdout).status));
        assert.ok(!error.stdout.includes(PAGERDUTY_MOCK_TOKEN));
        return true;
      });
    }
    const createTransport = scenario => () => {
      connections++;
      const transport = new StdioClientTransport({ command: process.execPath, args: [fixture, scenario], cwd,
        env: { HUGR_PAGERDUTY_API_TOKEN: "ambient_secret_ignored_by_fixed_fixture" }, stderr: "pipe" });
      return { transport, stderr: transport.stderr };
    };
    await assert.rejects(capturePagerDutyGrouping({ env: {}, outputDir: join(cwd, "no-config"), testTransport: createTransport("configured") }));
    await assert.rejects(capturePagerDutyGrouping({ env, outputDir: cwd, testTransport: createTransport("configured") }));
    await symlink(cwd, join(cwd, "existing-link"), "dir");
    await assert.rejects(capturePagerDutyGrouping({ env, outputDir: join(cwd, "existing-link"), testTransport: createTransport("configured") }));
    assert.equal(connections, 0);
    assert.deepEqual(await readdir(cwd), ["existing-link"]);

    for (const scenario of ["configured", "late_page_failure", "budget_exceeded"]) {
      const outputDir = join(cwd, scenario);
      const receipt = await capturePagerDutyGrouping({ env, outputDir, testTransport: createTransport(scenario) });
      const raw = await readFile(join(outputDir, "result.json"));
      const result = JSON.parse(raw.toString("utf8"));
      assert.deepEqual(JSON.parse(await readFile(join(outputDir, "receipt.json"), "utf8")), receipt);
      assert.equal((await stat(outputDir)).mode & 0o777, 0o700);
      for (const name of ["result.json", "receipt.json"]) assert.equal((await stat(join(outputDir, name))).mode & 0o777, 0o600);
      assert.equal(receipt.execution, "synthetic"); assert.equal(receipt.liveAcceptance, "not_run");
      assert.equal(receipt.utility, "not_measured"); assert.equal(receipt.httpAttempts, 3);
      assert.equal(receipt.runtime.node, process.versions.node); assert.equal(receipt.runtime.mcpSdk, "1.29.0");
      assert.equal(receipt.resultBytes, raw.length); assert.equal(receipt.resultSha256, sha256(raw));
      assert.equal(raw.toString("utf8"), JSON.stringify(result));
      assertPrivateReceipt(receipt);
      assert.deepEqual(receipt.source, expectedSource);
      assert.ok(!raw.includes(Buffer.from(PAGERDUTY_MOCK_TOKEN)));
      if (scenario === "budget_exceeded") {
        assert.deepEqual(result, { isError: true, content: [{ type: "text", text: '{"error":"payload_too_large"}' }] });
        assert.equal(receipt.status, "mcp_error"); assert.equal(receipt.canonicalBytes, null);
        assert.equal(receipt.answerState, null); assert.deepEqual(receipt.observations, []);
      } else {
        const expected = PAGERDUTY_GROUPING_ORACLES.find(item => item.scenario === scenario).findings;
        assert.deepEqual(result.structuredContent.findings, expected);
        assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
        assert.equal(receipt.status, "observation"); assert.equal(receipt.answerState, expected.answer.state);
        assert.deepEqual(receipt.observations, expected.observations.map(row => ({ resource: row.resource, state: row.outcome.state })));
        assert.equal(receipt.canonicalBytes, Buffer.byteLength(JSON.stringify(result.structuredContent)));
      }
      await assert.rejects(capturePagerDutyGrouping({ env, outputDir, testTransport: createTransport(scenario) }));
      assert.equal(sha256(await readFile(join(outputDir, "result.json"))), receipt.resultSha256);
      results.push({ scenario, status: receipt.status, httpAttempts: receipt.httpAttempts, canonicalBytes: receipt.canonicalBytes, resultBytes: receipt.resultBytes });
    }
    assert.equal(connections, 3);
    return { pagerDutyGroupingCapture: "PASS", productionDependenciesOnly, execution: "synthetic", liveAcceptance: "not_run",
      utility: "not_measured", cwdIndependent: true, privateExclusiveFiles: true, captures: 3, httpAttempts: 9, preflightCalls: 4, results };
  } finally { await rm(cwd, { recursive: true, force: true }); }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  assert.deepEqual(process.argv.slice(2), []);
  console.log("HUGR_PAGERDUTY_ACCEPTANCE_INSTALL " + JSON.stringify(await runPagerDutyGroupingAcceptanceInstallSmoke({ productionDependenciesOnly: true })));
}
