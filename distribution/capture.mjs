// Exercise the extracted extension using the manifest command and the packaged CLI.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { packageName as name, version } from "../packages/runtime/bin/release.mjs";

const require = createRequire(new URL("../packages/runtime/package.json", import.meta.url));
const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const { StdioClientTransport } = require("@modelcontextprotocol/sdk/client/stdio.js");
const base = resolve(process.argv[2]);
const path = resolve(base, "investigation.json");
const manifest = JSON.parse(await readFile(resolve(base, "manifest.json"), "utf8"));
assert.deepEqual(manifest.server, {
  type: "node", entry_point: "start.mjs",
  mcp_config: { command: "node", args: ["${__dirname}/start.mjs", "${user_config.investigation}"] },
});
assert.equal(manifest.user_config.investigation.required, false);
const start = resolve(base, manifest.server.entry_point);
const cwd = await mkdtemp(resolve(tmpdir(), "hugr-consumer-"));
const env = { HOME: cwd, PATH: "" };

async function capture(args, discovery = false) {
  const client = new Client({ name: "hugr-demo", version: "1" });
  try {
    await client.connect(new StdioClientTransport({ command: process.execPath, args, cwd, env }));
    assert.deepEqual(client.getServerVersion(), { name, version });
    const { tools } = await client.listTools();
    assert.equal(tools.length, discovery ? 9 : 6);
    const investigations = tools.filter(t => t.name.startsWith("investigate_"));
    assert.equal(investigations.length, 6);
    if (discovery) {
      const call = async (name, args) => {
        const response = await client.callTool({ name, arguments: args });
        assert(!response.isError, name);
        return response.structuredContent;
      };
      assert(tools.every(t => t.annotations.readOnlyHint));
      assert.equal((await call("hugr_search", {})).total, 108);
      const diagnostic = "stripe_refund_reconciliation";
      const info = await call("hugr_describe", { name: diagnostic });
      assert.equal(info.mode, "synthetic");
      const report = await call("hugr_run", info.example);
      assert.equal(report.mode, "synthetic");
      assert.equal(report.result.tool, diagnostic);
      assert.match(report.result.findings.sourceSha256, /^[0-9a-f]{64}$/);
    }
    const evidence = {}, summaries = {};
    let monitorHash;
    for (const { name, annotations } of investigations) {
      assert(annotations.readOnlyHint);
      const brief = await client.callTool({ name, arguments: {} });
      const reply = await client.callTool({ name, arguments: { detail: "evidence" } });
      for (const response of [brief, reply]) {
        assert(!response.isError, name);
        assert.deepEqual(JSON.parse(response.content[0].text), response.structuredContent);
        assert.equal(response.structuredContent.findings.synthetic, true);
        assert.equal(response.structuredContent.findings.causality, "not_established");
      }
      const { findings } = reply.structuredContent;
      const { evidenceSha256, ...summary } = brief.structuredContent.findings;
      assert.equal(summary.detail, "summary");
      assert.equal(summary.outcome, findings.outcome);
      assert.equal(summary.coverage, findings.coverage);
      assert.equal(evidenceSha256, createHash("sha256").update(reply.content[0].text).digest("hex"));
      // Collection time changes the monitor digest and its enclosing evidence
      // hash across launches. Compare them within each session before omission.
      for (const row of findings.evidence) {
        assert.match(row.sourceSha256, /^[a-f0-9]{64}$/);
        if (row.source === "cloudflare/incident_triage") {
          monitorHash ??= row.sourceSha256;
          assert.equal(row.sourceSha256, monitorHash);
          delete row.sourceSha256;
        }
      }
      summaries[name] = summary;
      evidence[name] = findings;
    }
    return { evidence, summaries };
  } finally { await client.close(); }
}

try {
  const expected = await capture([resolve(base, "bin/hugr-mcp.mjs"), "--investigate", path]);
  for (const args of [[], [""], [path]]) assert.deepEqual(await capture([start, ...args], !args[0]), expected);
  for (const args of [["relative.json"], [path, "--demo"]]) {
    const rejected = spawnSync(process.execPath, [start, ...args], { cwd, env, encoding: "utf8", timeout: 5000 });
    assert.equal(rejected.status, 1);
    assert.match(rejected.stderr, /absolute investigation case path/);
  }
  console.log(JSON.stringify(expected.evidence, null, 2));
} finally { await rm(cwd, { recursive: true, force: true }); }
