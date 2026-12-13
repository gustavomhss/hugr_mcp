// Reused by Vitest and the fresh Linux production-only installation gate.
// Only Node built-ins and the runtime's pinned official MCP client are needed.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { PAGERDUTY_GROUPING_ORACLES } from "./pagerduty-grouping-observation-oracles.mjs";
import { PAGERDUTY_GROUPING_SOURCES, PAGERDUTY_MOCK_TOKEN } from "./pagerduty-grouping-sources.mjs";

const candidateName = "pd_service_grouping_observation";
const protocol = "hugr/observation/1";
const canonicalByteLimit = 20_000;
const launcher = fileURLToPath(new URL("./pagerduty-grouping-fixture-launcher.mjs", import.meta.url));
const production = fileURLToPath(new URL("../bin/hugr-mcp.mjs", import.meta.url));
const sha256 = value => createHash("sha256").update(value).digest("hex");
const bytes = value => Buffer.byteLength(JSON.stringify(value), "utf8");
// Captured by an official-client subprocess at main 4891b34 before this
// candidate was written. All 108 descriptors must remain byte-identical.
const offlineDescriptorsSha256 = "bd021e1d17006cc9780be88af44cdab36fdb5ef3fb58becba3405c1e33e288ce";
const oraclesSha256 = "5560297162af045c918249b182a2b4bf14936f59cafe108e9ea9846fe8c3e5ae";
const failure = error => ({ isError: true, content: [{ type: "text", text: JSON.stringify({ error }) }] });
const ambientToken = "ambient_synthetic_secret_not_selected";
const childEnv = mode => ({
  HUGR_MCP_TEXT_MODE: mode,
  HUGR_PAGERDUTY_API_TOKEN: ambientToken,
  HUGR_PAGERDUTY_REGION: "eu",
  HUGR_PAGERDUTY_SERVICE_ID: "AMBIENT",
  HUGR_PAGERDUTY_SERVICE_NAME: "Ambient service must be ignored by fixtures",
});
// Only the SDK's safe platform defaults and these synthetic variables are
// inherited. NODE_OPTIONS and NODE_PATH are deliberately never forwarded.

async function withClient(entry, args, cwd, mode, run) {
  const client = new Client({ name: "pagerduty-observation-stdio-gate", version: "0.1.0" });
  const transport = new StdioClientTransport({
    command: process.execPath, args: [entry, ...args], cwd, stderr: "pipe", env: childEnv(mode),
  });
  let stderr = "";
  transport.stderr?.on("data", chunk => { stderr += chunk.toString("utf8"); });
  let value;
  try {
    await client.connect(transport);
    assert.equal(client.getServerVersion()?.name, "hugr-mcp");
    value = await run(client);
  } finally {
    await client.close();
  }
  return { value, stderr };
}

function assertObservation(result, findings) {
  assert.notEqual(result.isError, true);
  assert.ok(result.structuredContent);
  assert.deepEqual(Object.keys(result.structuredContent).sort(), ["findings", "protocol", "tool"]);
  assert.equal(result.structuredContent.protocol, protocol);
  assert.equal(result.structuredContent.tool, candidateName);
  if (findings !== undefined) assert.deepEqual(result.structuredContent.findings, findings);
  assert.equal(result.content.length, 1);
  assert.equal(result.content[0].type, "text");
  assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
  assert.equal(Buffer.byteLength(result.content[0].text, "utf8"), bytes(result.structuredContent));
  assert.ok(bytes(result.structuredContent) <= canonicalByteLimit);
  for (const field of ["decision", "score", "error", "generated_at"]) {
    assert.ok(!Object.hasOwn(result.structuredContent, field), "No invented observation field: " + field);
  }
  const serialized = JSON.stringify(result);
  for (const discarded of [PAGERDUTY_MOCK_TOKEN, ambientToken, "cursor-A", "Unrelated member name", "Discarded member metadata", "insufficient_evidence"]) {
    assert.ok(!serialized.includes(discarded), "Discarded source data must not enter the result");
  }
}

function assertRequestTrace(stderr, expectedReads) {
  const lines = stderr.trim() ? stderr.trim().split("\n") : [];
  assert.equal(lines.length, expectedReads, "Invalid arguments and unknown names must make no HTTP read");
  for (const [index, line] of lines.entries()) {
    const prefix = "HUGR_PAGERDUTY_MOCK_HTTP ";
    assert.ok(line.startsWith(prefix));
    assert.deepEqual(JSON.parse(line.slice(prefix.length)), { read: index + 1, checkedRequest: true });
  }
}

function budgetFindings() {
  // Independent boundary expectation, not analyzer output. Every one of the
  // 100 accepted member IDs must survive in both retained source projections.
  const services = Array.from({ length: 99 }, (_, i) => "M" + String(i + 1).padStart(63, "0"));
  services.push("S1");
  const setting = { id: "T1", type: "time", services, config: { timeout: 600 } };
  return {
    scope: { id: "S1", name: "Checkout" },
    answer: { state: "configured", serviceId: "S1", settingId: "T1", strategy: "time", windowSeconds: 600 },
    observations: [
      { resource: "service", serviceId: "S1", outcome: { state: "observed", value: { id: "S1", name: "Checkout" } } },
      { resource: "settings", serviceId: "S1", page: 1, outcome: { state: "observed", value: { alert_grouping_settings: [setting], total: 1 } } },
      { resource: "setting", settingId: "T1", outcome: { state: "observed", value: setting } },
    ],
  };
}

export async function runPagerDutyGroupingInstallSmoke({ productionDependenciesOnly = false } = {}) {
  if (productionDependenciesOnly) {
    const requireRuntime = createRequire(new URL("../package.json", import.meta.url));
    for (const dependency of ["vitest", "typescript"]) {
      assert.throws(() => requireRuntime.resolve(dependency), { code: "MODULE_NOT_FOUND" }, dependency + " must be absent from this installation");
    }
  }
  assert.equal(sha256(await readFile(new URL("./pagerduty-grouping-observation-oracles.mjs", import.meta.url))), oraclesSha256);
  assert.equal(PAGERDUTY_GROUPING_ORACLES.length, 11);
  const expected = new Map(PAGERDUTY_GROUPING_ORACLES.map(value => [value.scenario, value.findings]));
  assert.equal(expected.size, PAGERDUTY_GROUPING_ORACLES.length);
  assert.deepEqual(PAGERDUTY_GROUPING_SOURCES.map(value => value.scenario).sort(),
    [...expected.keys(), "budget_accepted", "budget_exceeded", "not_configured"].sort());
  const cwd = await mkdtemp(join(tmpdir(), "hugr pagerduty installed observation "));
  const results = new Map();
  const measurements = [];
  let mockHttpReads = 0, rejectedInputs = 0;
  let descriptor;
  try {
    for (const mode of ["json", "summary"]) {
      for (const fixture of PAGERDUTY_GROUPING_SOURCES) {
        const { value: result, stderr } = await withClient(launcher, [fixture.scenario, mode], cwd, mode, async client => {
          const discovery = await client.listTools();
          assert.deepEqual(discovery.tools.map(tool => tool.name), [candidateName]);
          assert.deepEqual(await client.listTools(), discovery, "Repeated discovery retains output validation");
          const tool = discovery.tools[0];
          assert.deepEqual(tool.annotations, { readOnlyHint: true, destructiveHint: false, openWorldHint: true });
          assert.equal(tool.inputSchema.type, "object");
          assert.deepEqual(tool.inputSchema.properties, {});
          assert.equal(tool.inputSchema.additionalProperties, false);
          assert.equal(tool.outputSchema.type, "object");
          if (descriptor === undefined) descriptor = tool;
          else assert.deepEqual(tool, descriptor);
          const call = async (name, args) => CallToolResultSchema.parse(await client.callTool({ name, arguments: args }));
          assert.deepEqual(await call("pd_alert_grouping_diagnosis", {}), failure("unknown_tool"));
          for (const args of [
            { serviceId: "S2" }, { serviceName: "Other" }, { apiToken: "caller_synthetic_secret" },
            { endpoint: "https://other.invalid" }, { after: "caller_cursor" }, { mode: "summary" },
          ]) {
            assert.deepEqual(await call(candidateName, args), failure("invalid_arguments"));
            rejectedInputs++;
          }
          assert.deepEqual(await call(candidateName, { oversized: "x".repeat(17_000) }), failure("arguments_too_large"));
          rejectedInputs++;
          return call(candidateName, {});
        });
        assertRequestTrace(stderr, fixture.reads.length);
        mockHttpReads += fixture.reads.length;
        if (fixture.scenario === "not_configured") {
          assert.deepEqual(result, failure("not_configured"));
        } else if (fixture.scenario === "budget_exceeded") {
          // Valid complete source report, rejected atomically at publication.
          assert.deepEqual(result, failure("payload_too_large"));
          assert.equal(result.structuredContent, undefined);
        } else {
          assertObservation(result, fixture.scenario === "budget_accepted" ? budgetFindings() : expected.get(fixture.scenario));
          const canonicalBytes = bytes(result.structuredContent), transportBytes = bytes(result);
          if (fixture.scenario === "budget_accepted") {
            assert.ok(transportBytes > canonicalByteLimit, "MCP duplication is outside the canonical-object limit");
            assert.ok(canonicalBytes < canonicalByteLimit);
          }
          if (mode === "json") measurements.push({ scenario: fixture.scenario, canonicalBytes, transportBytes });
        }
        if (mode === "json") results.set(fixture.scenario, result);
        else assert.deepEqual(result, results.get(fixture.scenario), "JSON/Summary retain the complete same result: " + fixture.scenario);
      }
      const { stderr } = await withClient(production, [], cwd, mode, async client => {
        const discovery = await client.listTools();
        assert.equal(discovery.tools.length, 108);
        assert.equal(sha256(JSON.stringify(discovery)), offlineDescriptorsSha256);
        assert.ok(discovery.tools.some(tool => tool.name === "pd_grouping_observation_snapshot"));
        assert.ok(!discovery.tools.some(tool => tool.name === candidateName));
        assert.deepEqual(await client.callTool({ name: candidateName, arguments: {} }), failure("unknown_tool"));
        assert.deepEqual(await client.callTool({ name: "pd_alert_grouping_diagnosis", arguments: {} }), failure("unknown_tool"));
      });
      assert.equal(stderr, "");
    }
    for (const args of [["unknown_synthetic_private_scenario", "json"], ["configured", "invalid_synthetic_private_mode"]]) {
      await assert.rejects(promisify(execFile)(process.execPath, [launcher, ...args], {
        cwd, env: childEnv("json"), timeout: 10_000,
      }), error => {
        assert.equal(error.code, 1);
        assert.equal(error.stdout, "");
        assert.equal(error.stderr, "PagerDuty grouping fixture startup failed.\n");
        return true;
      });
    }
    return {
      pagerDutyObservation: "PASS", productionDependenciesOnly,
      protocol, candidateTools: 1, offlineTools: 108, offlineDescriptorsSha256,
      literalOracleCases: expected.size, literalOraclesSha256: oraclesSha256,
      boundaryCases: 2, configurationCases: 1, textModes: 2,
      fullResultModeParity: true, canonicalByteLimit, transportDuplicationExcluded: true,
      cwdIndependent: true, loaderEnvironmentCleared: true, mockHttpReads, rejectedInputs,
      measurements,
    };
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  assert.deepEqual(process.argv.slice(2), []);
  console.log("HUGR_PAGERDUTY_OBSERVATION_INSTALL " + JSON.stringify(await runPagerDutyGroupingInstallSmoke({ productionDependenciesOnly: true })));
}
