import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { executeOperation, storeBlob, loadBlob, bytes } from "./consumer.mjs";
import { comparableResult } from "./verify.mjs";

test("official MCP source paging and unknown cursors retain complete raw values", async () => {
  const dir = await mkdtemp(join(tmpdir(), "utility48-harness-"));
  try {
    await writeFile(join(dir, "sources.json"), JSON.stringify([{ id: "mini", pages: [
      { cursor: null, data: { values: [0, null, false], detail: "synthetic" } },
      { cursor: "next", data: { values: [3] } },
    ] }]));
    const first = await executeOperation({}, dir, "read", ["mini"]);
    assert.equal(first.outcome, "success");
    assert.deepEqual(first.presented.structuredContent, { sourceId: "mini", data: { values: [0, null, false], detail: "synthetic" }, nextCursor: "next" });
    assert.equal(first.mcp[0].responseBytes, bytes(first.presented));
    const second = await executeOperation({}, dir, "read", ["mini", "next"]);
    assert.equal(second.presented.structuredContent.nextCursor, null);
    const invalid = await executeOperation({}, dir, "read", ["mini", "missing"]);
    assert.equal(invalid.outcome, "mcp_error");
    assert.deepEqual(JSON.parse(invalid.presented.content[0].text), { error: "invalid_source_or_cursor" });
  } finally { await rm(dir, { recursive: true }); }
});

test("baseline cannot call snapshot and malformed input remains an explicit error", async () => {
  const denied = await executeOperation({ arm: "conventional" }, tmpdir(), "call", ["tool", "{}"]);
  assert.equal(denied.outcome, "harness_error");
  assert.equal(denied.mcp.length, 0);
  assert.match(denied.presented.error, /unavailable/);
  const invalid = await executeOperation({}, tmpdir(), "calculate", ["{", "return 1"]);
  assert.equal(invalid.outcome, "harness_error");
  assert.deepEqual(invalid.request.arguments, ["{", "return 1"]);
});

test("failed transport preserves the attempted call and request bytes without inventing a response", async () => {
  const result = await executeOperation({ arm: "hugr", launcher: "/nonexistent/utility48-launcher.mjs", task: { snapshotTool: "example" } }, tmpdir(), "call", ["example", '{"value":1}']);
  assert.equal(result.outcome, "harness_error");
  assert.equal(result.mcp.length, 1);
  assert.equal(result.mcp[0].status, "transport_error");
  assert.deepEqual(result.mcp[0].params, { name: "example", arguments: { value: 1 } });
  assert.ok(result.mcp[0].requestBytes > 0);
  assert.equal(result.mcp[0].responseBytes, 0);
  assert.ok(!("result" in result.mcp[0]));
  assert.equal(typeof result.mcp[0].transportError.message, "string");
});

test("same pure calculation supports arithmetic and retains code, with bounded execution", async () => {
  const args = ['{"items":[2,3,5]}', "return input.items.reduce((a,b)=>a+b,0)"];
  const conventional = await executeOperation({ arm: "conventional" }, tmpdir(), "calculate", args);
  const hugr = await executeOperation({ arm: "hugr" }, tmpdir(), "calculate", args);
  assert.deepEqual(hugr, conventional);
  assert.deepEqual(hugr.presented, { value: 10 });
  const timeout = await executeOperation({}, tmpdir(), "calculate", ["{}", "while(true){}"]);
  assert.equal(timeout.outcome, "harness_error");
  assert.match(timeout.presented.error, /timed out/);
  const asynchronous = await executeOperation({}, tmpdir(), "calculate", ["{}", "return Promise.resolve(1)"]);
  assert.equal(asynchronous.outcome, "harness_error");
  assert.match(asynchronous.presented.error, /async_not_supported/);
});

test("content addressed discovery blobs deduplicate exact JSON and reject altered bytes", async () => {
  const dir = await mkdtemp(join(tmpdir(), "utility48-blobs-"));
  try {
    const source = { tools: [{ name: "example", unicode: "São Paulo" }] };
    const ref = await storeBlob(dir, source);
    assert.deepEqual(await storeBlob(dir, source), ref);
    assert.deepEqual(await loadBlob(dir, ref), source);
    const path = join(dir, ref.sha256 + ".json"), stored = JSON.parse(await readFile(path, "utf8"));
    stored.bytes++;
    await writeFile(path, JSON.stringify(stored));
    await assert.rejects(loadBlob(dir, ref), /strictly equal/);
  } finally { await rm(dir, { recursive: true }); }
});

test("replay comparison only normalizes scored runtime clock, preserving findings and unscored", () => {
  const original = { structuredContent: { protocol: "hugr/1", generated_at: "2026-12-12T00:00:00.000Z", findings: { generated_at: "keep", value: 1 } }, content: [] };
  const expected = { structuredContent: { protocol: "hugr/1", generated_at: "<runtime-clock>", findings: { generated_at: "keep", value: 1 } }, content: [] };
  assert.deepEqual(comparableResult(original), expected);
  assert.equal(original.structuredContent.generated_at, "2026-12-12T00:00:00.000Z");
  assert.throws(() => comparableResult({ structuredContent: { protocol: "hugr/1", generated_at: "invalid" } }));
  const unscored = { isError: true, structuredContent: { protocol: "hugr/unscored/1", findings: { value: null } }, content: [{ type: "text", text: "evidence" }] };
  assert.deepEqual(comparableResult(unscored), unscored);
});
