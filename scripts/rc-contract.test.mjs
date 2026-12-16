import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { contract, fingerprint } from "./rc-contract.mjs";
import { version } from "../packages/runtime/bin/release.mjs";
import { bindDecisions } from "../packages/runtime/src/candidates/operational-decisions.ts";
import { diagnostics } from "../packages/runtime/bin/configure-search.mjs";
import { tasks } from "../packages/runtime/providers/tasks/index.mjs";
import { createLocalServer } from "../packages/runtime/src/server.ts";

const runtime = createRequire(new URL("../packages/runtime/package.json", import.meta.url));
const { Client } = runtime("@modelcontextprotocol/sdk/client/index.js");
const { InMemoryTransport } = runtime("@modelcontextprotocol/sdk/inMemory.js");

test("public discovery, host inputs and representative answers match the reviewed 108 + 6", async () => {
  const baseline = JSON.parse(readFileSync(new URL("../catalog/rc-contract.json", import.meta.url)));
  const actual = await contract();
  for (const group of ["questions", "investigations"]) {
    assert.equal(actual[group].length, baseline[group].length);
    for (const [i, row] of actual[group].entries()) {
      assert.deepEqual(row, baseline[group][i], row.id + " changed. Review docs/public-contract.md");
    }
  }
  assert.deepEqual(actual, baseline);
});

test("field order is immaterial but nested constraints, enums and answer values are frozen", () => {
  const value = { type: "object", properties: { detail: { enum: ["summary", "evidence"] } } };
  assert.equal(fingerprint(value), fingerprint({ properties: value.properties, type: "object" }));
  for (const change of [
    { ...value, required: ["detail"] },
    { ...value, properties: { detail: { enum: ["summary"] } } },
    { ...value, properties: { detail: { enum: ["summary", "evidence"], default: "summary" } } },
  ]) assert.notEqual(fingerprint(value), fingerprint(change));
  assert.notEqual(fingerprint({ answer: { amount: 0 } }), fingerprint({ answer: { amount: null } }));
});

test("server returns bounded, redacted tool errors over MCP", async () => {
  const client = new Client({ name: "contract", version: "1" });
  const server = createLocalServer(new Map([["broken", {
    descriptor: { name: "broken", inputSchema: { type: "object" } },
    invoke() { throw Error("private failure"); },
  }]]));
  const [left, right] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(right);
    await client.connect(left);
    for (const [name, args, error] of [
      ["missing", {}, "unknown_tool"],
      ["broken", { text: "x".repeat(16384) }, "arguments_too_large"],
      ["broken", {}, "tool_failed"],
    ]) {
      assert.deepEqual(await client.callTool({ name, arguments: args }), {
        isError: true, content: [{ type: "text", text: JSON.stringify({ error }) }],
      });
    }
  } finally {
    await client.close();
    await server.close();
  }
});

test("the documented CLI still exposes its command forms and release version", () => {
  const launcher = fileURLToPath(new URL("../packages/runtime/bin/local-decisions.mjs", import.meta.url));
  const run = flag => execFileSync(process.execPath, [launcher, flag], { encoding: "utf8", env: {} });
  assert.equal(run("--version"), version + "\n");
  const help = run("--help").split("\n").map(line => line.trim().split(/\s{2,}/)[0]);
  assert.doesNotMatch(run("--help"), /studio|--compose|--query-|--ops-|--release-|--investigate-(ops|release)/i);
  for (const form of [
    "--version", "--investigation-plan /path/case.json", "--investigate /path/case.json",
    "--demo", "--migrations DIR REVISION HISTORY_PATH", "--init /path/selection.json", "--provider-schemas", "--preflight /path/selection.json",
    "--providers /path/selection.json", "--schemas", "/path/sources.json",
    "--evidence-templates /path/selection.json", "--collect-once /path/selection.json",
    "--replay /path/selection.json", "--upgrade-plan /path/selection.json [NEW_ABSOLUTE_DIR]",
  ]) assert(help.includes(form), form);
});

test("the decision guide points to a declared answer field and collection mode for every diagnostic", () => {
  const guide = new URL("../docs/diagnostics.md", import.meta.url);
  const rows = [...readFileSync(guide, "utf8").matchAll(
    /^\| \[(\w+)\]\(([^)]+)\) · `(\w+)` \| (API mode|Local only) \|/gm,
  )];
  const entries = diagnostics();
  assert.deepEqual(rows.map(row => row[1]).sort(), entries.map(entry => entry.name).sort());
  const sources = new URL("../evidence/operational-decisions/sources.json", import.meta.url);
  const local = bindDecisions(JSON.parse(readFileSync(sources, "utf8")));
  function declares(schema, field) {
    if (!schema || typeof schema !== "object") return false;
    return Object.hasOwn(schema.properties ?? {}, field) ||
      Object.values(schema).some(child => declares(child, field));
  }
  for (const [, name, path, field, mode] of rows) {
    const { id, kind, modes = [kind] } = entries.find(entry => entry.name === name);
    assert.equal(mode, modes.every(m => m === "local") ? "Local only" : "API mode", name);
    const answer = tasks.get(id)?.answer.toJSONSchema() ??
      local.get(name).descriptor.outputSchema.properties.findings.properties.answer;
    assert.ok(declares(answer, field), name + " has no answer field " + field);
    assert.ok(readFileSync(new URL(path, guide), "utf8").includes(field), name + " guide omits " + field);
  }
});

test("the collection guide distinguishes direct reads from required host evidence", async () => {
  const guide = new URL("../docs/automatic-collection.md", import.meta.url);
  const text = readFileSync(guide, "utf8");
  const rows = [...text.matchAll(/^\| \[(\w+)\]\(([^)]+)\) \| (Direct|Hybrid) \| `([^\x60]+)` \|/gm)];
  assert.equal(rows.length, 26);
  assert.equal(new Set(rows.map(row => row[1])).size, rows.length);
  const entries = diagnostics();
  for (const [, name, path, mode, field] of rows) {
    const entry = entries.find(e => e.name === name);
    assert.equal(entry.kind, "local", name);
    assert(entry.modes.includes("local") && entry.modes.includes(mode.toLowerCase()), name);
    assert.equal(entry.modes.includes("direct"), mode === "Direct", name);
    const options = JSON.stringify(entry.options);
    for (const part of field.split(/[.=]/)) assert(options.includes(JSON.stringify(part)), name + ' lacks ' + part);
    assert.ok(readFileSync(new URL(path, guide), "utf8").length > 0, name);
  }
  const { preflight } = await import("../packages/runtime/providers/session.mjs");
  const selection = JSON.parse(text.split("```json")[1].split("```")[0]);
  const deny = () => assert.fail("preflight must not read any account");
  const result = await preflight(selection, { env: { VERCEL_TOKEN: "synthetic" }, fetchImpl: deny, run: deny });
  assert.equal(result.providerAccess, "not_checked");
  assert.equal(result.sources[0].kind, "direct");
  await assert.rejects(preflight(selection, { env: {}, fetchImpl: deny, run: deny }), { code: "not_configured" });
});
