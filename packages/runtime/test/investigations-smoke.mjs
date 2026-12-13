// Verify discovery and calls through the extracted launcher, without provider credentials.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, copyFile, rm } from "node:fs/promises";
import { join, isAbsolute } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const launcher = process.argv[2] ?? fileURLToPath(new URL("../bin/local-decisions.mjs", import.meta.url));
assert(isAbsolute(launcher));
const directory = await mkdtemp(join(tmpdir(), "investigations "));
const env = { PATH: "", HOME: directory };
const input = join(directory, "case.json");
const names = ["cost_anomaly", "deployment_regression", "incident_blast_radius",
  "latency_spike", "payment_failure", "revenue_drop"].map(key => "investigate_" + key);
try {
  const apiCase = join(directory, "billing.json");
  await copyFile(new URL("../examples/investigation-apis.json", import.meta.url), apiCase);
  const preview = JSON.parse(execFileSync(process.execPath, [launcher, "--investigation-plan", apiCase], { cwd: directory, env }));
  assert.equal(preview.providerAccess, "not_checked");
  assert.deepEqual(preview.collection, ["stripe/charges", "aws-ce/get_cost_and_usage",
    "vercel/billing_charges", "supabase/project_addons"]);
  assert.deepEqual(preview.questions.map(q => q.name), ["investigate_revenue_drop", "investigate_cost_anomaly"]);
  await copyFile(new URL("../examples/investigation.json", import.meta.url), input);
  const plan = JSON.parse(execFileSync(process.execPath, [launcher, "--investigation-plan", input], { cwd: directory, env }));
  assert.deepEqual(plan.questions.map(q => q.name).sort(), names);
  assert.equal(plan.providerAccess, "not_checked");
  // Each process creates an independent snapshot. The fixed-task collector
  // fingerprints its collection time, so its digest may legitimately differ.
  // Compare all other fields across captures and all fields on the wire.
  const comparable = value => {
    const copy = structuredClone(value);
    for (const row of copy.findings.evidence) {
      assert.match(row.sourceSha256, /^[a-f0-9]{64}$/);
      if (row.source === "cloudflare/incident_triage") row.sourceSha256 = "independent_capture";
    }
    return copy;
  };
  const jsonReplies = new Map();
  for (const mode of ["json", "summary"]) {
    const client = new Client({ name: "investigation-smoke", version: "1" });
    const transport = new StdioClientTransport({
      command: process.execPath, args: [launcher, "--investigate", input], cwd: directory,
      env: { ...env, HUGR_MCP_TEXT_MODE: mode }, stderr: "pipe",
    });
    const captureHashes = new Map();
    let logs = "";
    transport.stderr.on("data", chunk => { logs += chunk; });
    try {
      await client.connect(transport);
      const { tools } = await client.listTools();
      assert.deepEqual(tools.map(t => t.name).sort(), names);
      for (const name of names) {
        const tool = tools.find(t => t.name === name);
        assert(tool.annotations.readOnlyHint);
        assert.deepEqual(Object.keys(tool.inputSchema.properties), ["detail"]);
        for (const args of [{}, { detail: "evidence" }]) {
          const reply = await client.callTool({ name, arguments: args });
          assert(!reply.isError);
          assert(Buffer.byteLength(JSON.stringify(reply.structuredContent)) <= 20000);
          const key = name + ":" + (args.detail ?? "summary");
          assert.equal(reply.content.length, 1);
          assert.equal(reply.content[0].type, "text");
          assert.deepEqual(JSON.parse(reply.content[0].text), reply.structuredContent);
          if (mode === "json") jsonReplies.set(key, comparable(reply.structuredContent));
          else assert.deepEqual(comparable(reply.structuredContent), jsonReplies.get(key));
          const f = reply.structuredContent.findings;
          for (const row of f.evidence) {
            if (captureHashes.has(row.source)) assert.equal(row.sourceSha256, captureHashes.get(row.source));
            else captureHashes.set(row.source, row.sourceSha256);
          }
          assert.equal(f.outcome, "observed");
          assert.equal(f.causality, "not_established");
          assert(f.evidence.every(e => Boolean(e.query) === (args.detail === "evidence")));
          assert(f.hypotheses.length && f.overlaps.length);
          assert(f.timeline.every((e, i) => e.start < e.end && (!i || f.timeline[i-1].start <= e.start)));
          assert(f.hypotheses.every(h => h.basis.every(b => f.evidence.some(e => e.source === b))));
        }
        assert((await client.callTool({ name, arguments: { account: "other" } })).isError);
      }
      assert((await client.callTool({ name: "stripe_order_recovery", arguments: {} })).isError);
      assert.equal(logs, "");
    } finally { await client.close(); }
  }
  console.log("PASS: 6 investigations, 2 output modes, 24 calls, full wire parity and cross-capture semantic parity and scoped rejection checks.");
} finally {
  await rm(directory, { recursive: true, force: true });
}
