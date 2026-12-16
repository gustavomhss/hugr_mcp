// A credential-free demonstration through the real stdio launcher and client.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { isBuiltin } from "node:module";
import { build } from "esbuild";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const args = process.argv.slice(2);
assert(args.length === 0 || ([2, 4].includes(args.length) && args[0] === "--launcher"
  && isAbsolute(args[1]) && (args.length === 2 || (args[2] === "--local-source" && isAbsolute(args[3])))),
  "Usage: refund-status-smoke.mjs [--launcher ABSOLUTE_PATH [--local-source ABSOLUTE_PATH]]");
const launcher = args[1] ?? fileURLToPath(new URL("../bin/local-decisions.mjs", import.meta.url));
const localSource = args[3];
const query = localSource ? { chargeId: "demo_charge", asOf: 1700000100 } : {};
const selection = {
  version: 1, bindScope: true,
  sources: [{
    id: "stripe/ops_charge_refund_resolver",
    options: { mode: "refunds_only", id: "ch_demo", live: false },
  }],
};
const cwd = await mkdtemp(join(tmpdir(), "refund-demo-"));
const client = new Client({ name: "refund-status-demo", version: "1" });
try {
  const file = join(cwd, "stripe.json");
  const preload = join(cwd, "refund-status-preload.mjs");
  if (!localSource) {
    await writeFile(file, JSON.stringify(selection), { mode: 0o600 });
    const simulation = await build({
      entryPoints: [fileURLToPath(new URL("./refund-status-preload.mjs", import.meta.url))],
      outfile: preload, bundle: true, platform: "node", target: "node22.12", format: "esm", metafile: true,
      logLevel: "silent",
    });
    assert.equal(simulation.warnings.length, 0);
    for (const output of Object.values(simulation.metafile.outputs)) {
      assert(output.imports.every(item => item.external && isBuiltin(item.path)));
    }
  }
  const transport = new StdioClientTransport({
    command: process.execPath, cwd, stderr: "pipe",
    env: { PATH: "", HOME: cwd, ...(localSource ? {} : { STRIPE_SECRET_KEY: "synthetic" }) },
    args: localSource ? [launcher, localSource]
      : ["--import", pathToFileURL(preload).href, launcher, "--providers", file],
  });
  let diagnostics = "";
  transport.stderr.on("data", chunk => { diagnostics += chunk; });
  await client.connect(transport);
  const { tools } = await client.listTools();
  const name = "stripe_refund_reconciliation";
  assert.deepEqual(tools.map(t => t.name), [name]);
  if (localSource) assert.deepEqual(Object.keys(tools[0].inputSchema.properties).sort(), ["asOf", "chargeId"]);
  else assert.deepEqual(tools[0].inputSchema.properties, {});
  const reply = await client.callTool({ name, arguments: query });
  assert(!reply.isError);
  assert.doesNotMatch(JSON.stringify(reply), /ch_demo|re_confirmed|re_failed|re_pending|synthetic/);
  const { findings } = reply.structuredContent;
  const a = findings.answer;
  assert.equal(a.coverage, "complete");
  assert.equal(a.currency, "usd");
  assert.equal(a.capturedMinor, 1000);
  assert.equal(a.confirmedMinor, 350);
  assert.equal(a.pendingMinor, 200);
  assert.deepEqual(a.rows.map(r => r.state).sort(), ["confirmed", "failed", "pending"]);
  assert(!("approvedMinor" in a));
  assert.equal(reply.content.length, 1);
  assert.equal(reply.content[0].type, "text");
  assert.deepEqual(JSON.parse(reply.content[0].text), reply.structuredContent);
  assert(Buffer.byteLength(reply.content[0].text, "utf8") <= 20000);
  if (localSource) {
    const { sources } = JSON.parse(await readFile(localSource, "utf8"));
    assert.equal(sources.length, 1);
    assert.equal(sources[0].id, selection.sources[0].id);
    assert.deepEqual(reply.structuredContent, {
      protocol: "hugr/observation/1", tool: name,
      findings: { query, sourceSha256: createHash("sha256").update(JSON.stringify(sources[0].data)).digest("hex"),
        answer: { mode: "refunds_only", currency: "usd", capturedMinor: 1000, coverage: "complete",
          interruption: null, confirmedMinor: 350, pendingMinor: 200, observedConfirmedMinor: 350,
          exposure: { afterPendingMinor: 550, afterPendingAndActionMinor: 550, remainingCaptureMinor: 450,
            aboveApprovalIfPendingMinor: null, aboveApprovalIfAllMinor: null, fewestToExceedApproval: null },
          observedPendingMinor: 200, requiresActionIds: [], unknownIds: [], rows: [
            { id: "demo_confirmed", amountMinor: 350, state: "confirmed" },
            { id: "demo_failed", amountMinor: 450, state: "failed" },
            { id: "demo_pending", amountMinor: 200, state: "pending" },
          ] },
      },
    });
  }
  const override = await client.callTool({ name, arguments: localSource ? { ...query, path: "other" } : { chargeId: "other" } });
  assert.equal(override.isError, true);
  if (localSource) {
    const excluded = await client.callTool({ name: "stripe_order_recovery", arguments: {} });
    assert.equal(excluded.isError, true);
    assert.deepEqual(excluded.content, [{ type: "text", text: '{"error":"unknown_tool"}' }]);
  }
  assert.equal(diagnostics, "");
  console.log(JSON.stringify({ ...(localSource ? { localRefunds: true } : { simulatedRefunds: true }), name, arguments: query, findings }));
} finally {
  await client.close();
  await rm(cwd, { recursive: true, force: true });
}
