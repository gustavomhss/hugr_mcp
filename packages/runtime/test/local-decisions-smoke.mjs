// Also runs in the production-dependency-only workspace on Linux.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { readFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const file = path => fileURLToPath(new URL(path, import.meta.url));
const launcher = file("../bin/local-decisions.mjs");
const evidence = path => file("../../../evidence/operational-decisions/" + path + ".json");
const json = async path => JSON.parse(await readFile(path, "utf8"));
const catalog = await json(file("../../../catalog/inventory.json"));
const cases = await json(evidence("cases"));
const alternatives = await json(evidence("counterexamples"));
assert.equal(cases.length, 38);
assert.equal(new Set(cases.map(c => c.id)).size, 38);
assert.equal(new Set(cases.map(c => c.name)).size, 38);
assert.equal(alternatives.length, 30);
assert.deepEqual(alternatives.map(c => c.id), cases.slice(8).map(c => c.id));
for (const [index, other] of alternatives.entries()) {
  const original = cases[index + 8];
  assert.equal(other.name, original.name);
  assert.notDeepEqual(other.expected, original.expected, "Counterexample must change the answer for " + original.name);
}

async function verifyExamples(label, sources, examples) {
  const records = (await json(sources)).sources;
  assert.deepEqual(records.map(r => r.id), examples.map(c => c.id));
  const first = new Map();
  let invalidArguments = 0;
  for (const mode of ["json", "summary"]) {
    const client = new Client({ name: "decision-review", version: "1" });
    const transport = new StdioClientTransport({
      command: process.execPath, args: [launcher, sources], cwd: tmpdir(), stderr: "pipe",
      env: { HUGR_MCP_TEXT_MODE: mode },
    });
    let diagnostics = "";
    transport.stderr?.on("data", chunk => { diagnostics += chunk; });
    try {
      await client.connect(transport);
      const { tools } = await client.listTools();
      assert.deepEqual(tools.map(t => t.name).sort(), examples.map(c => c.name).sort());
      for (const { name, id, query, expected } of examples) {
        assert(catalog.tools.some(t => t.id === id && t.qualificationScope === "offline_snapshot"));
        assert(!catalog.tools.some(t => t.mcpName === name));
        const tool = tools.find(t => t.name === name);
        assert.deepEqual(tool.annotations, { readOnlyHint: true, destructiveHint: false, openWorldHint: false });
        assert.equal(tool.inputSchema.additionalProperties, false);
        assert(Object.keys(tool.inputSchema.properties).length > 0);
        assert(Object.values(tool.inputSchema.properties).every(p => ["integer", "string", "number"].includes(p.type)));
        const raw = records.find(r => r.id === id).data;
        const sourceSha256 = createHash("sha256").update(JSON.stringify(raw)).digest("hex");
        const result = await client.callTool({ name, arguments: query });
        assert.notEqual(result.isError, true, name);
        assert.deepEqual(result.structuredContent, {
          protocol: "hugr/observation/1", tool: name, findings: { query, sourceSha256, answer: expected },
        });
        assert.equal(result.content.length, 1);
        assert.equal(result.content[0].type, "text");
        assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
        assert(Buffer.byteLength(result.content[0].text) <= 20000);
        if (mode === "json") {
          first.set(name, result);
          console.log(JSON.stringify({ label, name, query, answer: result.structuredContent.findings.answer }));
        } else assert.deepEqual(result, first.get(name));
        const invalid = await client.callTool({ name, arguments: { ...query, path: "never_echo_this" } });
        assert.equal(invalid.isError, true);
        invalidArguments++;
        assert.deepEqual(invalid.content, [{ type: "text", text: '{"error":"invalid_arguments"}' }]);
      }
      assert.deepEqual((await client.listTools()).tools, tools);
    } finally {
      await client.close();
    }
    assert.equal(diagnostics, "");
  }
  assert.equal(first.size, examples.length);
  assert.equal(invalidArguments, examples.length * 2);
  console.log(JSON.stringify({ label, tools: examples.length, modes: 2, passed: first.size, invalidArguments }));
}

await verifyExamples("primary", evidence("sources"), cases);
await verifyExamples("counterexample", evidence("alternate-sources"), alternatives);

// Exercise real local binary inputs in an unrelated directory. The history
// comes from a different source and one stored digest deliberately differs.
async function verifyFiles(dir) {
  const ids = ["20260101000000", "20260102000000", "20260103000000"];
  const history = join(dir, "history.json");
  await writeFile(join(dir, ids[2] + "_third.sql"), "private_third");
  await writeFile(join(dir, ids[0] + "_first.sql"), "abc");
  await writeFile(join(dir, ids[1] + "_second.sql"), "private_second");
  const hash = { basis: "bytes", sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad" };
  await writeFile(history, JSON.stringify({
    environment: "stage", capturedAt: 1800000000, coverage: "complete",
    records: ids.map((id, i) => ({ id, state: "applied", hash: i === 2 ? null : hash })),
  }));
  const args = [launcher, "--migrations", dir, "v9", history];
  const client = new Client({ name: "file-review", version: "1" });
  try {
    await client.connect(new StdioClientTransport({ command: process.execPath, args, cwd: tmpdir() }));
    const name = "supabase_migration_integrity";
    assert.deepEqual((await client.listTools()).tools.map(t => t.name), [name]);
    const result = await client.callTool({ name, arguments: { revision: "v9", environment: "stage" } });
    const { answer } = result.structuredContent.findings;
    assert.equal(answer.firstObservedMismatch, ids[1]);
    assert.equal(answer.verifiedPrefix, 1);
    assert.deepEqual(answer.plan.map(p => p.content), ["match", "mismatch", "missing_history_hash"]);
    assert(!JSON.stringify(result).includes("private_"));
    assert(!JSON.stringify(result).includes(dir));
  } finally {
    await client.close();
  }
  await writeFile(join(dir, ids[0] + "_duplicate.sql"), "never_read_as_answer");
  await assert.rejects(promisify(execFile)(process.execPath, args), e =>
    e.code === 1 && !e.stdout && e.stderr.startsWith("Local decisions failed") && !e.stderr.includes(dir));
}
const folder = await mkdtemp(join(tmpdir(), "migration-check-"));
try {
  await verifyFiles(folder);
} finally {
  await rm(folder, { recursive: true, force: true });
}
console.log(JSON.stringify({ localFiles: 3, duplicateIdRejected: true }));
