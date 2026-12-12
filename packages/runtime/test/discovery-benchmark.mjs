// Local, production-dependency-only diagnostic. Launch this file once per
// sample so each first listing has a fresh client, Ajv instance and server.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { AjvJsonSchemaValidator } from "@modelcontextprotocol/sdk/validation/ajv";

const cwd = fileURLToPath(new URL("../", import.meta.url));
const provider = new AjvJsonSchemaValidator();
let validatorMs = 0, schemas = 0;
const client = new Client({ name: "discovery-measurement", version: "1" }, {
  jsonSchemaValidator: {
    getValidator(schema) {
      const start = performance.now();
      const validate = provider.getValidator(schema);
      validatorMs += performance.now() - start;
      schemas++;
      return validate;
    },
  },
});
const transport = new StdioClientTransport({
  command: process.execPath, args: ["--import", "tsx", "src/cli.ts"], cwd, stderr: "pipe",
});
const elapsed = start => Math.round(performance.now() - start);
async function listing() {
  validatorMs = 0;
  schemas = 0;
  const cpu = process.cpuUsage(), start = performance.now();
  const result = await client.listTools();
  const ms = elapsed(start);
  const { user, system } = process.cpuUsage(cpu);
  assert.ok(result.tools.length > 0);
  assert.equal(schemas, result.tools.length);
  return { result, metrics: {
    ms, clientCpuMs: Math.round((user + system) / 1000), validatorMs: Math.round(validatorMs), schemas,
    bytes: Buffer.byteLength(JSON.stringify(result)),
  } };
}
const started = performance.now();
try {
  await client.connect(transport);
  const connectMs = elapsed(started);
  const first = await listing();
  const repeat = await listing();
  assert.deepEqual(repeat.result, first.result);
  const name = "sentry_release_issue_delta_snapshot";
  const scope = { scopeAlias: "sample", windowStart: 100, windowEnd: 200, selectionState: "complete",
    basis: "supplied_comparable_distinct_issue_observation_counts" };
  const call = row => client.callTool({ name, arguments: { ...scope, rows: [{ alias: "a", ...row }] } });
  const scored = await call({ state: "complete", newIssues: 7, resolvedIssues: 6 });
  assert.equal(scored.structuredContent?.findings.totals.netDelta, 1);
  const unscored = await call({ state: "unavailable", newIssues: null, resolvedIssues: null });
  assert.equal(unscored.isError, true);
  assert.equal(unscored.structuredContent?.error, "insufficient_evidence");
  console.log(JSON.stringify({ node: process.version, connectMs, first: first.metrics, repeat: repeat.metrics }));
} finally {
  await client.close();
}
