// Black-box checks against the extracted stdio server. No provider credentials.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join, isAbsolute } from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import rows from "../examples/directory.json" with { type: "json" };
import cases from "../../../evidence/operational-decisions/cases.json" with { type: "json" };

const launcher = process.argv[2];
assert(isAbsolute(launcher));
const home = await mkdtemp(join(tmpdir(), "hugr discovery "));
const env = { HOME: home, PATH: "" };
const gateways = ["hugr_describe", "hugr_run", "hugr_search"];
async function session(paths, check) {
  const client = new Client({ name: "discovery-test", version: "1" });
  const transport = new StdioClientTransport({ command: process.execPath, args: [launcher, "--discover", ...paths], env });
  try {
    await client.connect(transport);
    const { tools } = await client.listTools();
    assert(tools.every(t => t.annotations.readOnlyHint && !t.annotations.destructiveHint));
    async function call(name, args = {}, error) {
      const response = await client.callTool({ name, arguments: args });
      const text = JSON.parse(response.content[0].text);
      if (error) {
        assert.equal(response.isError, true, name);
        assert.equal(text.error, error, name);
        return;
      }
      assert(!response.isError, name + " " + args.name + " " + text.error);
      assert.deepEqual(response.structuredContent, text);
      return text;
    }
    await check(tools.map(t => t.name).sort(), call);
  } finally {
    await client.close();
  }
}

try {
  await session([], async (names, call) => {
    assert.equal(names.length, 9);
    assert.deepEqual(names.filter(n => !n.startsWith("investigate_")), gateways);
    const headline = await call("investigate_latency_spike");
    const evidence = await call("investigate_latency_spike", { detail: "evidence" });
    assert.equal(evidence.findings.synthetic, true);
    assert(JSON.stringify(headline).includes(createHash("sha256").update(JSON.stringify(evidence)).digest("hex")));

    const seen = new Set();
    let offset = 0;
    do {
      const page = await call("hugr_search", { offset, limit: 10 });
      assert.equal(page.total, 108);
      assert(page.results.length > 0 && page.results.length <= 10);
      for (const entry of page.results) {
        assert.equal(entry.mode, "synthetic");
        assert(!seen.has(entry.name));
        seen.add(entry.name);
        const { name } = entry;
        const info = await call("hugr_describe", { name });
        assert.equal(info.id, entry.id);
        assert.equal(info.inputSchema.type, "object");
        assert.equal(info.outputSchema.type, "object");
        assert.equal(info.example.name, name);
        const { mode, result } = await call("hugr_run", info.example);
        assert.equal(mode, "synthetic");
        assert.equal(result.tool, name);
        assert.match(result.findings.sourceSha256, /^[0-9a-f]{64}$/);
        const decision = cases.find(c => c.name === name);
        if (decision) {
          assert.deepEqual(result.findings.answer, decision.expected, name);
          assert.deepEqual(result.findings.query, decision.query, name);
        } else assert.deepEqual(result.findings, rows.find(r => r.name === name).data, name);
      }
      offset = page.nextOffset;
    } while (offset !== null);
    assert.equal(seen.size, 108);
    assert.equal((await call("hugr_search", { query: "stripe refunds" })).results[0].name, "stripe_refund_reconciliation");
    assert.equal((await call("hugr_search", { query: "noSuchProviderXYZ" })).total, 0);
    const name = "lambda_reservation_headroom";
    assert.equal((await call("hugr_search", { query: name, provider: "aws" })).total, 1);
    assert.equal((await call("hugr_search", { query: name, provider: "stripe" })).total, 0);
    const original = await call("hugr_run", { name });
    const args = { ...original.result.findings.query, proposed: 71 };
    const changed = await call("hugr_run", { name, arguments: args });
    assert.deepEqual(changed.result.findings.query, args);
    assert.notDeepEqual(changed.result.findings.answer, original.result.findings.answer);
    await call("hugr_search", { limit: 11 }, "invalid_arguments");
    await call("hugr_run", { name, arguments: {} }, "invalid_arguments");
    await call("hugr_run", { name: "hugr_run" }, "unknown_tool");
    await call("hugr_describe", { name: "investigate_latency_spike" }, "unknown_tool");
  });

  const path = join(home, "selection.json");
  const queue = "local-only", window = { start: 1699999940, end: 1700000000 };
  const options = { queue, window, target: 100, ledger: { queue, window, opening: 0,
    arrivals: 125, completions: 60, discarded: 0, closing: 65 } };
  await writeFile(path, JSON.stringify({ version: 1, bindScope: true,
    sources: [{ id: "cloudflare/platform_incident_triage", options }] }), { mode: 0o600 });
  await session([path], async (names, call) => {
    assert.deepEqual(names, gateways);
    assert.equal((await call("hugr_search")).total, 108);
    const available = await call("hugr_search", { availableOnly: true });
    assert.equal(available.total, 1);
    const name = "cf_queue_balance";
    assert.equal(available.results[0].name, name);
    const info = await call("hugr_describe", { name });
    assert(!info.example && info.inputSchema && info.mode === "selected");
    const response = await call("hugr_run", { name });
    assert.equal(response.mode, "selected");
    assert(JSON.stringify(response.result.findings.answer).includes("65"));
    await call("hugr_run", { name, arguments: { options } }, "invalid_arguments");
    await call("hugr_run", { name, selection: path }, "invalid_arguments");
    const other = { name: "stripe_refund_reconciliation" };
    assert.equal((await call("hugr_describe", other)).mode, "unavailable");
    await call("hugr_run", other, "not_selected");
  });
  for (const extra of [["relative.json"], [path, path], [join(home, "absent.json")]]) {
    const out = spawnSync(process.execPath, [launcher, "--discover", ...extra], { env, encoding: "utf8", timeout: 30000 });
    assert.equal(out.status, 1);
    assert.equal(out.stdout, "");
  }
  console.log("Discovery passed: 9 tools, 108 synthetic diagnostics, host selection and refusal cases");
} finally {
  await rm(home, { recursive: true, force: true });
}
