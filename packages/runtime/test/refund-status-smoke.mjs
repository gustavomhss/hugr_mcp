// A credential-free demonstration through the real stdio launcher and client.
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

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
  await writeFile(file, JSON.stringify(selection), { mode: 0o600 });
  const transport = new StdioClientTransport({
    command: process.execPath, cwd, env: { STRIPE_SECRET_KEY: "synthetic" },
    args: ["--import", new URL("./refund-status-preload.mjs", import.meta.url).href,
      fileURLToPath(new URL("../bin/local-decisions.mjs", import.meta.url)), "--providers", file],
  });
  await client.connect(transport);
  const { tools } = await client.listTools();
  const name = "stripe_refund_reconciliation";
  assert.deepEqual(tools.map(t => t.name), [name]);
  assert.deepEqual(tools[0].inputSchema.properties, {});
  const reply = await client.callTool({ name, arguments: {} });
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
  const override = await client.callTool({ name, arguments: { chargeId: "other" } });
  assert.equal(override.isError, true);
  console.log(JSON.stringify({ simulatedRefunds: true, name, arguments: {}, findings }));
} finally {
  await client.close();
  await rm(cwd, { recursive: true, force: true });
}
