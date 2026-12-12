// Replay verifies recorded observations, not a new model decision or utility run.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { bytes, digest, json, readSession, executeOperation, loadBlob } from "./consumer.mjs";

export function comparableResult(value) {
  const copy = JSON.parse(json(value));
  const normalizeEnvelope = envelope => {
    if (envelope?.protocol !== "hugr/1") return;
    assert.equal(typeof envelope.generated_at, "string");
    assert.equal(new Date(envelope.generated_at).toISOString(), envelope.generated_at);
    envelope.generated_at = "<runtime-clock>";
  };
  normalizeEnvelope(copy.structuredContent);
  if (Array.isArray(copy.content)) for (const item of copy.content) {
    if (item.type !== "text") continue;
    let data;
    try { data = JSON.parse(item.text); } catch { continue; }
    if (data?.protocol === "hugr/1") { normalizeEnvelope(data); item.text = json(data); }
  }
  return copy;
}

export async function verifySession(session, { replay = true, overrides = {} } = {}) {
  const { config, events } = await readSession(session, overrides);
  assert.ok(["conventional", "hugr"].includes(config.arm));
  assert.ok(events.length && events.at(-1).request.operation === "submit" && events.at(-1).outcome === "success", "completed submission required");
  assert.equal(events[0].request.operation, "discover", "consumer must start with discovery");
  assert.equal(events.filter(e => e.request.operation === "submit" && e.outcome === "success").length, 1);
  assert.ok(events.some(e => e.request.operation === "discover" && e.outcome === "success"), "discovery required");
  const totals = { operations: 0, sourceCalls: 0, snapshotCalls: 0, calculations: 0, discoveries: 0,
    mcpErrorResults: 0, unscoredResults: 0, harnessErrors: 0, transportErrors: 0, repeatedOperations: 0,
    consumerRequestBytes: 0, presentedBytes: 0, mcpCallRequestBytes: 0, mcpCallResponseBytes: 0,
    discoveryRequestBytes: 0, discoveryResponseBytes: 0, discoveryPresentedBytes: 0,
    analysisConsumerRequestBytes: 0, analysisPresentedBytes: 0,
    snapshotArgumentBytes: 0, sourceArgumentBytes: 0, calculationInputBytes: 0, calculationCodeBytes: 0, answerBytes: 0 };
  const requests = new Set();
  for (const event of events) {
    assert.ok(["success", "mcp_error", "harness_error"].includes(event.outcome));
    assert.equal(new Date(event.recordedAt).toISOString(), event.recordedAt);
    assert.equal(event.metrics.consumerRequestBytes, bytes(event.request));
    assert.equal(event.metrics.presentedBytes, bytes(event.presented));
    const calls = [];
    for (const original of event.mcp) {
      assert.ok(["response", "transport_error"].includes(original.status));
      if (original.status === "response") assert.ok(("result" in original) !== ("resultRef" in original), "exactly one result representation required");
      else {
        assert.ok(!("result" in original) && !("resultRef" in original));
        assert.equal(typeof original.transportError.name, "string");
        assert.equal(typeof original.transportError.message, "string");
        assert.equal(original.responseBytes, 0);
        totals.transportErrors++;
      }
      const call = { ...original, result: original.resultRef ? await loadBlob(config.blobDir, original.resultRef) : original.result };
      calls.push(call);
      assert.equal(call.requestBytes, bytes({ method: call.method, params: call.params }));
      if (call.status === "response") assert.equal(call.responseBytes, bytes(call.result));
      if (call.method === "tools/list") {
        assert.equal(event.request.operation, "discover");
        if (call.server === "product") { assert.equal(config.arm, "hugr"); if (call.status === "response") assert.equal(call.result.tools.length, 108); }
        totals.discoveryRequestBytes += call.requestBytes; totals.discoveryResponseBytes += call.responseBytes;
      } else {
        assert.equal(call.method, "tools/call");
        totals.mcpCallRequestBytes += call.requestBytes; totals.mcpCallResponseBytes += call.responseBytes;
        if (call.server === "sources") { totals.sourceCalls++; totals.sourceArgumentBytes += bytes(call.params.arguments); }
        else {
          assert.equal(call.server, "product"); assert.equal(config.arm, "hugr"); assert.equal(call.params.name, config.task.snapshotTool);
          totals.snapshotCalls++; totals.snapshotArgumentBytes += bytes(call.params.arguments);
        }
      }
    }
    assert.equal(event.metrics.mcpRequestBytes, calls.reduce((n, r) => n + r.requestBytes, 0));
    assert.equal(event.metrics.mcpResponseBytes, calls.reduce((n, r) => n + r.responseBytes, 0));
    if (event.request.operation === "submit" && event.outcome === "success") totals.answerBytes += bytes(event.presented.submitted);
    else {
      assert.equal(event.presented?.error === "session_budget_exhausted", totals.operations >= config.limits.maxOperations, "budget enforcement differs");
      totals.operations++;
      totals.consumerRequestBytes += event.metrics.consumerRequestBytes; totals.presentedBytes += event.metrics.presentedBytes;
      if (event.request.operation === "discover") { totals.discoveries++; totals.discoveryPresentedBytes += event.metrics.presentedBytes; }
      else { totals.analysisConsumerRequestBytes += event.metrics.consumerRequestBytes; totals.analysisPresentedBytes += event.metrics.presentedBytes; }
    }
    const requestKey = json(event.request);
    if (requests.has(requestKey)) totals.repeatedOperations++;
    requests.add(requestKey);
    if (event.request.operation === "calculate") {
      totals.calculations++;
      totals.calculationInputBytes += Buffer.byteLength(event.request.arguments[0] ?? "", "utf8");
      totals.calculationCodeBytes += Buffer.byteLength(event.request.arguments[1] ?? "", "utf8");
    }
    if (event.outcome === "mcp_error") totals.mcpErrorResults++;
    if (event.outcome === "harness_error") totals.harnessErrors++;
    if (event.presented?.structuredContent?.protocol === "hugr/unscored/1") totals.unscoredResults++;
    if (replay && event.presented?.error !== "session_budget_exhausted") {
      const actual = await executeOperation(config, session, event.request.operation, event.request.arguments, { persistBlobs: false });
      assert.equal(actual.outcome, event.outcome, "replay outcome differs");
      assert.deepEqual(comparableResult(actual.presented), comparableResult(event.presented), "replay presented result differs");
      assert.equal(actual.mcp.length, calls.length);
      for (let i = 0; i < actual.mcp.length; i++) {
        assert.equal(actual.mcp[i].server, calls[i].server);
        assert.equal(actual.mcp[i].method, calls[i].method);
        assert.equal(actual.mcp[i].status, calls[i].status);
        assert.deepEqual(actual.mcp[i].params, calls[i].params);
        if (calls[i].status === "response") assert.deepEqual(comparableResult(actual.mcp[i].result), comparableResult(calls[i].result), "replay MCP result differs");
        else assert.deepEqual(actual.mcp[i].transportError, calls[i].transportError, "replay transport error differs");
      }
    }
  }
  assert.ok(totals.operations <= config.limits.maxOperations, "consumer exceeded the frozen operation budget");
  return { caseId: config.caseId, arm: config.arm, consumerId: config.consumerId, manifestSha256: config.manifestSha256,
    archiveSha256: config.archiveSha256, events: events.length, eventChainHead: events.at(-1).hash,
    sessionSha256: digest(await readFile(join(session, "session.json"))), ledgerSha256: digest(await readFile(join(session, "events.jsonl"))),
    totals, submitted: events.at(-1).presented.submitted, replay: replay ? "PASS" : "NOT_RUN" };
}

async function main(args) {
  const overrides = {}, sessions = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--manifest") overrides.manifestPath = resolve(args[++i]);
    else if (args[i] === "--launcher") overrides.launcher = resolve(args[++i]);
    else if (args[i] === "--blobs") overrides.blobDir = resolve(args[++i]);
    else sessions.push(resolve(args[i]));
  }
  assert.ok(sessions.length, "pass one or more completed session directories");
  const reports = [];
  for (const path of sessions) reports.push(await verifySession(path, { overrides }));
  return { format: "utility48-replay/1", generatedAt: new Date().toISOString(), reports,
    caveat: "Replays recorded calls only; consumer decisions are not regenerated. Original bytes are retained. Only hugr/1 generated_at is normalized during comparison. Logical JSON bytes exclude transport handshakes." };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.stdout.write(json(await main(process.argv.slice(2))) + "\n"); }
  catch (error) { process.stderr.write(String(error.stack) + "\n"); process.exitCode = 1; }
}
