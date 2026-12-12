// Test-only bridge for independent model consumers. This is not a security sandbox.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFile, writeFile, appendFile, mkdir, open, rm, readdir } from "node:fs/promises";
import { dirname, resolve, relative, join, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { gzipSync, gunzipSync } from "node:zlib";
import vm from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));
const runtimeRequire = createRequire(new URL("../../packages/runtime/package.json", import.meta.url));
const { Client } = await import(runtimeRequire.resolve("@modelcontextprotocol/sdk/client/index.js"));
const { StdioClientTransport } = await import(runtimeRequire.resolve("@modelcontextprotocol/sdk/client/stdio.js"));
export const json = v => JSON.stringify(v);
export const bytes = v => Buffer.byteLength(json(v), "utf8");
export const digest = v => createHash("sha256").update(v).digest("hex");
export const readJSON = async p => JSON.parse(await readFile(p, "utf8"));
const scripts = ["consumer.mjs", "source-server.mjs", "verify.mjs", "harness.test.mjs", "grade.mjs", "grade.test.mjs", "report.mjs", "report.test.mjs",
  "PROTOCOL.md", "CASE_REVIEW.md", "CONSUMER.md", "order.json", "private/oracles.json", "private/AUTHORING.md"];
const packagePaths = ["LICENSE", "README.md", "THIRD_PARTY_LICENSES.md", "bin/hugr-mcp.mjs", "catalog/inventory.json", "package.json", "packages/runtime/src/cli.mjs"];
const safePath = (root, path) => {
  assert.equal(typeof path, "string");
  const target = resolve(root, path);
  assert.ok(!isAbsolute(path) && !relative(root, target).startsWith(".."), "path must stay within its root");
  return target;
};
const fileRecord = async (root, path) => {
  const data = await readFile(safePath(root, path));
  return { path, sha256: digest(data), bytes: data.length };
};
const writeJSON = (path, value) => writeFile(path, json(value) + "\n", { flag: "wx" });

export async function verifyFreeze(path, launcher) {
  const manifest = await readJSON(path), base = dirname(path);
  assert.equal(manifest.format, "utility48-freeze/1");
  assert.equal(manifest.limits.maxOperations, 24);
  for (const item of manifest.inputs) assert.deepEqual(await fileRecord(base, item.path), item, "frozen input changed: " + item.path);
  if (launcher) {
    assert.ok(isAbsolute(launcher));
    const product = dirname(dirname(launcher));
    for (const item of manifest.product.files) assert.deepEqual(await fileRecord(product, item.path), item, "product changed: " + item.path);
  }
  return manifest;
}

export async function freeze({ archive, launcher, output, baselineCommit }) {
  assert.equal(dirname(resolve(output)), here, "freeze manifest must sit alongside the harness");
  const cases = await readJSON(join(here, "public/cases.json"));
  assert.ok(Array.isArray(cases) && cases.length === 7, "exactly seven preregistered cases required");
  assert.equal(new Set(cases.map(c => c.id)).size, cases.length);
  const paths = new Set(["public/cases.json", ...scripts]);
  for (const c of cases) {
    assert.match(c.id, /^[a-z0-9_-]+$/);
    assert.ok(c.prompt && c.snapshotTool && c.answerSchema && Array.isArray(c.sources) && c.sources.length);
    for (const s of c.sources) {
      const path = "public/" + s.file;
      const source = await readJSON(safePath(here, path));
      assert.equal(source.id, s.id);
      assert.ok(Array.isArray(source.pages) && source.pages.length && source.pages[0].cursor === null);
      assert.equal(new Set(source.pages.map(p => p.cursor)).size, source.pages.length);
      paths.add(path);
    }
  }
  const archiveData = await readFile(archive), product = dirname(dirname(resolve(launcher)));
  const manifest = {
    format: "utility48-freeze/1", baselineCommit,
    limits: { maxOperations: 24, maxCalculationInputBytes: 32768, maxCalculationOutputBytes: 32768, maxCalculationCodeBytes: 16384, calculationTimeoutMs: 500 },
    textMode: "summary", measurement: "JSON UTF-8 logical payloads; not wire bytes, tokens, latency or model cost",
    inputs: await Promise.all([...paths].sort().map(path => fileRecord(here, path))),
    product: { archiveName: "hugr-mcp-0.1.0.tgz", archiveSha256: digest(archiveData), archiveBytes: archiveData.length,
      files: await Promise.all(packagePaths.map(path => fileRecord(product, path))) },
  };
  await writeJSON(output, manifest);
  return { manifestSha256: digest(await readFile(output)), ...manifest };
}

export async function initSession({ manifestPath, caseId, arm, session, launcher, consumerId, blobDir }) {
  assert.ok(["conventional", "hugr"].includes(arm));
  const manifest = await verifyFreeze(manifestPath, launcher);
  const cases = await readJSON(join(dirname(manifestPath), "public/cases.json"));
  const task = cases.find(c => c.id === caseId);
  assert.ok(task, "unknown case");
  await mkdir(session, { recursive: true });
  assert.deepEqual(await readdir(session), [], "session directory must be empty");
  await mkdir(blobDir, { recursive: true });
  const sources = await Promise.all(task.sources.map(s => readJSON(safePath(join(dirname(manifestPath), "public"), s.file))));
  await writeJSON(join(session, "sources.json"), sources);
  const config = {
    format: "utility48-session/1", id: randomUUID(), caseId, arm, consumerId,
    createdAt: new Date().toISOString(), manifestPath: resolve(manifestPath), manifestSha256: digest(await readFile(manifestPath)),
    launcher: resolve(launcher), blobDir: resolve(blobDir), archiveSha256: manifest.product.archiveSha256,
    limits: manifest.limits, task, sourcesSha256: digest(await readFile(join(session, "sources.json"))),
  };
  await writeJSON(join(session, "session.json"), config);
  await writeFile(join(session, "events.jsonl"), "", { flag: "wx" });
  return { session: resolve(session), task: { id: task.id, title: task.title, prompt: task.prompt, answerSchema: task.answerSchema }, arm, limits: config.limits };
}

export async function readSession(session, overrides = {}) {
  const configBytes = await readFile(join(session, "session.json"));
  const original = JSON.parse(configBytes.toString());
  assert.equal(original.format, "utility48-session/1");
  assert.ok(Object.keys(overrides).every(k => ["manifestPath", "launcher", "blobDir"].includes(k)), "only location overrides are permitted");
  const config = { ...original, ...overrides };
  assert.equal(digest(await readFile(config.manifestPath)), config.manifestSha256);
  const manifest = await verifyFreeze(config.manifestPath, config.launcher);
  assert.deepEqual(config.limits, manifest.limits);
  assert.equal(config.archiveSha256, manifest.product.archiveSha256);
  assert.equal(digest(await readFile(join(session, "sources.json"))), config.sourcesSha256);
  const manifestCases = await readJSON(join(dirname(config.manifestPath), "public/cases.json"));
  assert.deepEqual(config.task, manifestCases.find(c => c.id === config.caseId));
  const expectedSources = await Promise.all(config.task.sources.map(s => readJSON(safePath(join(dirname(config.manifestPath), "public"), s.file))));
  assert.deepEqual(await readJSON(join(session, "sources.json")), expectedSources);
  const text = await readFile(join(session, "events.jsonl"), "utf8");
  const events = text ? text.trimEnd().split("\n").map(JSON.parse) : [];
  let previous = digest(configBytes);
  for (const [i, event] of events.entries()) {
    const { hash, ...body } = event;
    assert.equal(body.index, i);
    assert.equal(body.previous, previous);
    assert.equal(hash, digest(json(body)), "event hash mismatch");
    previous = hash;
  }
  return { config, events, previous };
}

export async function storeBlob(blobDir, value) {
  const data = Buffer.from(json(value)), hash = digest(data);
  const path = join(blobDir, hash + ".json");
  const ref = { sha256: hash, bytes: data.length };
  try { await writeJSON(path, { encoding: "gzip+base64", ...ref, data: gzipSync(data, { level: 9 }).toString("base64") }); }
  catch (error) { if (error.code !== "EEXIST") throw error; await loadBlob(blobDir, ref); }
  return ref;
}
export async function loadBlob(blobDir, ref) {
  assert.match(ref.sha256, /^[a-f0-9]{64}$/);
  const stored = await readJSON(join(blobDir, ref.sha256 + ".json"));
  assert.equal(stored.encoding, "gzip+base64");
  assert.equal(stored.sha256, ref.sha256);
  assert.equal(stored.bytes, ref.bytes);
  const data = gunzipSync(Buffer.from(stored.data, "base64"));
  assert.equal(data.length, ref.bytes);
  assert.equal(digest(data), ref.sha256);
  return JSON.parse(data.toString());
}

async function withClient(commandArgs, cwd, fn, mode) {
  const client = new Client({ name: "utility48-consumer", version: "1.0.0" });
  const transport = new StdioClientTransport({ command: process.execPath, args: commandArgs, cwd, stderr: "pipe",
    env: mode ? { HUGR_MCP_TEXT_MODE: mode } : {} });
  try { await client.connect(transport); return await fn(client); }
  finally { await client.close(); }
}

export async function executeOperation(config, session, operation, rawArgs, { persistBlobs = true } = {}) {
  const mcp = [];
  const request = { operation, arguments: rawArgs };
  const invoke = async (server, method, params) => {
    const args = server === "sources" ? [join(here, "source-server.mjs"), join(session, "sources.json")] : [config.launcher];
    const record = { server, method, params, requestBytes: bytes({ method, params }), responseBytes: 0, status: "pending" };
    mcp.push(record);
    let result;
    try {
      result = await withClient(args, session, client => method === "tools/list" ? client.listTools() : client.callTool(params), server === "product" ? "summary" : undefined);
    } catch (error) {
      record.status = "transport_error";
      record.transportError = { name: String(error.name), message: String(error.message).slice(0, 2000) };
      throw error;
    }
    record.responseBytes = bytes(result); record.status = "response"; record.result = result;
    if (method === "tools/list" && server === "product" && persistBlobs) {
      record.resultRef = await storeBlob(config.blobDir, result);
      delete record.result;
    }
    return result;
  };
  let presented, outcome = "success";
  try {
    if (operation === "discover") {
      assert.equal(rawArgs.length, 0);
      const sourceList = await invoke("sources", "tools/list", {});
      const tools = [...sourceList.tools];
      if (config.arm === "hugr") {
        const productList = await invoke("product", "tools/list", {});
        assert.equal(productList.tools.length, 108);
        const tool = productList.tools.find(t => t.name === config.task.snapshotTool);
        assert.ok(tool, "selected published tool not found");
        tools.push(tool);
      }
      presented = { task: { id: config.task.id, prompt: config.task.prompt, answerSchema: config.task.answerSchema },
        sources: config.task.sources.map(({ id, title, description }) => ({ id, title, description })),
        tools: tools.map(({ name, description, inputSchema, annotations }) => ({ name, description, inputSchema, annotations })),
        localCalculation: { command: "calculate '<JSON input>' '<JavaScript function body returning JSON>'", timeoutMs: 500, maxInputBytes: 32768, maxOutputBytes: 32768, maxCodeBytes: 16384,
          description: "Optional pure local calculation available identically in both arms. Use input; return a JSON value. No process, require, filesystem, network or async operations. Every code/input/output is recorded." },
        submission: "submit '<JSON object matching the task answerSchema>'", limits: config.limits };
    } else if (operation === "read") {
      assert.ok(rawArgs.length >= 1 && rawArgs.length <= 2);
      presented = await invoke("sources", "tools/call", { name: "source_read", arguments: { sourceId: rawArgs[0], cursor: rawArgs[1] ?? null } });
    } else if (operation === "call") {
      assert.equal(config.arm, "hugr", "snapshot unavailable in conventional arm");
      assert.equal(rawArgs.length, 2);
      assert.equal(rawArgs[0], config.task.snapshotTool, "only the preselected task tool is exposed");
      presented = await invoke("product", "tools/call", { name: rawArgs[0], arguments: JSON.parse(rawArgs[1]) });
    } else if (operation === "calculate") {
      assert.equal(rawArgs.length, 2);
      const input = JSON.parse(rawArgs[0]), code = rawArgs[1];
      assert.ok(bytes(input) <= 32768 && Buffer.byteLength(code, "utf8") <= 16384, "calculation input too large");
      const context = vm.createContext(Object.create(null), { codeGeneration: { strings: false, wasm: false } });
      const output = vm.runInContext(`"use strict"; const input=JSON.parse(${json(json(input))}); const value=(function(){${code}\n})(); if(value && typeof value.then === "function") throw new Error("async_not_supported"); JSON.stringify(value);`, context, { timeout: 500 });
      assert.equal(typeof output, "string", "calculation must return JSON");
      assert.ok(Buffer.byteLength(output, "utf8") <= 32768, "calculation output too large");
      presented = { value: JSON.parse(output) };
    } else if (operation === "submit") {
      assert.equal(rawArgs.length, 1);
      const answer = JSON.parse(rawArgs[0]);
      assert.ok(answer && typeof answer === "object" && !Array.isArray(answer) && bytes(answer) <= 32768, "submission must be a bounded JSON object");
      presented = { submitted: answer };
    } else throw new Error("unknown_operation");
    if (presented?.isError) outcome = "mcp_error";
  } catch (error) {
    presented = { error: String(error.message).slice(0, 2000) };
    outcome = "harness_error";
  }
  return { request, mcp, presented, outcome, metrics: {
    consumerRequestBytes: bytes(request), presentedBytes: bytes(presented),
    mcpRequestBytes: mcp.reduce((n, r) => n + r.requestBytes, 0), mcpResponseBytes: mcp.reduce((n, r) => n + r.responseBytes, 0),
  } };
}

export async function recordOperation(session, operation, rawArgs) {
  const lockPath = join(session, ".operation-lock"), lock = await open(lockPath, "wx");
  try {
    const { config, events, previous } = await readSession(session);
    assert.ok(!events.some(e => e.request.operation === "submit" && e.outcome === "success"), "session already submitted");
    const used = events.filter(e => !(e.request.operation === "submit" && e.outcome === "success")).length;
    let result;
    if (operation !== "submit" && used >= config.limits.maxOperations) {
      const request = { operation, arguments: rawArgs }, presented = { error: "session_budget_exhausted" };
      result = { request, mcp: [], presented, outcome: "harness_error", metrics: { consumerRequestBytes: bytes(request), presentedBytes: bytes(presented), mcpRequestBytes: 0, mcpResponseBytes: 0 } };
    } else {
      result = await executeOperation(config, session, operation, rawArgs);
      if (operation === "submit" && result.outcome !== "success" && used >= config.limits.maxOperations) {
        result.presented = { error: "session_budget_exhausted", attemptError: result.presented };
        result.metrics.presentedBytes = bytes(result.presented);
      }
    }
    const body = { index: events.length, previous, recordedAt: new Date().toISOString(), ...result };
    const event = { ...body, hash: digest(json(body)) };
    await appendFile(join(session, "events.jsonl"), json(event) + "\n");
    return result.presented;
  } finally { await lock.close(); await rm(lockPath); }
}

function flags(args) {
  assert.equal(args.length % 2, 0, "expected --name value pairs");
  const result = {};
  for (let i = 0; i < args.length; i += 2) { assert.match(args[i], /^--[a-z-]+$/); assert.ok(!(args[i].slice(2) in result)); result[args[i].slice(2)] = args[i + 1]; }
  return result;
}
async function main(args) {
  if (args[0] === "freeze") {
    const f = flags(args.slice(1));
    return freeze({ archive: f.archive, launcher: f.launcher, output: resolve(f.output), baselineCommit: f["baseline-commit"] });
  }
  if (args[0] === "init") {
    const f = flags(args.slice(1));
    return initSession({ manifestPath: resolve(f.manifest), caseId: f.case, arm: f.arm, session: resolve(f.session), launcher: resolve(f.launcher), consumerId: f["consumer-id"], blobDir: resolve(f.blobs) });
  }
  assert.equal(args[0], "--session", "use --session PATH discover|read|call|calculate|submit ...");
  return recordOperation(resolve(args[1]), args[2], args.slice(3));
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.stdout.write(json(await main(process.argv.slice(2))) + "\n"); }
  catch (error) { process.stderr.write(String(error.message) + "\n"); process.exitCode = 1; }
}
