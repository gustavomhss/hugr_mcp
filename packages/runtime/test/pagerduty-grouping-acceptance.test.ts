import { expect, it, vi } from "vitest";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { CallToolRequestSchema, ListToolsRequestSchema, type CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { capturePagerDutyGrouping, preflightPagerDutyGrouping } from "../src/acceptance/pagerduty-grouping-capture.js";
import { createPagerDutyGroupingCandidate } from "../src/candidates/pagerduty-grouping-observation.js";
import { runPagerDutyGroupingAcceptanceInstallSmoke } from "./pagerduty-grouping-acceptance-install-smoke.mjs";

const env = { HUGR_PAGERDUTY_API_TOKEN: "test_only_private_token", HUGR_PAGERDUTY_REGION: "us",
  HUGR_PAGERDUTY_SERVICE_ID: "S1", HUGR_PAGERDUTY_SERVICE_NAME: "Checkout" };

it("preflight constructs no client or HTTP read and never exposes configuration values", () => {
  const fetch = vi.spyOn(globalThis, "fetch").mockRejectedValue(Error("must_not_fetch"));
  try {
    expect(preflightPagerDutyGrouping({}).configuration).toMatchObject({ status: "missing" });
    expect(preflightPagerDutyGrouping(env).configuration).toEqual({ status: "ready", missingVariables: [] });
    const invalid = preflightPagerDutyGrouping({ ...env, HUGR_PAGERDUTY_REGION: "private_invalid_value" });
    expect(invalid.configuration.status).toBe("invalid");
    expect(JSON.stringify(invalid)).not.toMatch(/private_invalid_value|test_only_private_token|Checkout|S1/);
    expect(fetch).not.toHaveBeenCalled();
  } finally { fetch.mockRestore(); }
});

it("captures three existing synthetic source cases with the installed command boundaries", async () => {
  console.info("HUGR_PAGERDUTY_ACCEPTANCE_STDIO", JSON.stringify(await runPagerDutyGroupingAcceptanceInstallSmoke()));
}, 40_000);

function testHost(result: CallToolResult | Promise<CallToolResult>, beforeCall?: () => void) {
  const server = new Server({ name: "capture-negative-fixture", version: "1" }, { capabilities: { tools: {} } });
  const [transport, peer] = InMemoryTransport.createLinkedPair();
  const stderr = new PassThrough();
  let listed = 0, called = 0, closed = false;
  server.setRequestHandler(ListToolsRequestSchema, async () => {
    listed++; return { tools: [createPagerDutyGroupingCandidate(null).descriptor] };
  });
  server.setRequestHandler(CallToolRequestSchema, async request => {
    called++; expect(request.params.arguments).toEqual({}); beforeCall?.();
    return result;
  });
  const start = transport.start.bind(transport);
  transport.start = async () => { await server.connect(peer); await start(); };
  return { transport, stderr, counts: () => ({ listed, called, closed }), close: async () => { closed = true; await server.close(); } };
}

it("retains the complete SDK response when later output validation fails", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "pagerduty-capture-invalid-"));
  const result: CallToolResult = { content: [{ type: "text", text: '{"unexpected":true}' }], structuredContent: { unexpected: true } };
  const host = testHost(result);
  try {
    const receipt = await capturePagerDutyGrouping({ env, outputDir: join(cwd, "capture"), testTransport: () => host });
    expect(receipt).toMatchObject({ status: "failed", execution: "synthetic", liveAcceptance: "not_run", canonicalBytes: null, httpAttempts: 0 });
    expect(JSON.parse(await readFile(join(cwd, "capture/result.json"), "utf8"))).toEqual(result);
    expect(host.counts()).toEqual({ listed: 1, called: 1, closed: true });
  } finally { await rm(cwd, { recursive: true, force: true }); }
});

it("observes abort rejection before a test transport throws during setup", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "pagerduty-capture-setup-"));
  const controller = new AbortController();
  try {
    const receipt = await capturePagerDutyGrouping({ env, outputDir: join(cwd, "capture"), signal: controller.signal,
      testTransport: () => { controller.abort(); throw Error(env.HUGR_PAGERDUTY_API_TOKEN); } });
    expect(receipt).toMatchObject({ status: "failed", resultBytes: 0, resultSha256: null, httpAttempts: 0 });
    expect(JSON.stringify(receipt)).not.toContain(env.HUGR_PAGERDUTY_API_TOKEN);
    expect(await readdir(join(cwd, "capture"))).toEqual(["receipt.json"]);
  } finally { await rm(cwd, { recursive: true, force: true }); }
});

it("closes an interrupted request and records failure without inventing an MCP response", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "pagerduty-capture-abort-"));
  const controller = new AbortController();
  const host = testHost(new Promise(() => {}), () => controller.abort());
  try {
    const receipt = await capturePagerDutyGrouping({ env, outputDir: join(cwd, "capture"), signal: controller.signal, testTransport: () => host });
    expect(receipt).toMatchObject({ status: "failed", execution: "synthetic", resultBytes: 0, resultSha256: null, canonicalBytes: null });
    expect(await readdir(join(cwd, "capture"))).toEqual(["receipt.json"]);
    expect(host.counts()).toEqual({ listed: 1, called: 1, closed: true });
  } finally { await rm(cwd, { recursive: true, force: true }); }
});

it("rejects malformed HTTP trace accounting without discarding a real MCP error", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "pagerduty-capture-trace-"));
  const result: CallToolResult = { isError: true, content: [{ type: "text", text: '{"error":"timeout"}' }] };
  const host = testHost(result, () => host.stderr.write('HUGR_PAGERDUTY_HTTP_ATTEMPT {"attempt":2}\n'));
  try {
    const receipt = await capturePagerDutyGrouping({ env, outputDir: join(cwd, "capture"), testTransport: () => host });
    expect(receipt).toMatchObject({ status: "failed", httpAttempts: 0, canonicalBytes: null });
    expect(JSON.parse(await readFile(join(cwd, "capture/result.json"), "utf8"))).toEqual(result);
  } finally { await rm(cwd, { recursive: true, force: true }); }
});

it("enforces the fixed capture deadline and closes a nonresponding transport", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "pagerduty-capture-deadline-"));
  let called!: () => void;
  const invocation = new Promise<void>(resolve => { called = resolve; });
  const host = testHost(new Promise(() => {}), called);
  vi.useFakeTimers();
  try {
    const capture = capturePagerDutyGrouping({ env, outputDir: join(cwd, "capture"), testTransport: () => host });
    await invocation;
    await vi.advanceTimersByTimeAsync(40_000);
    const receipt = await capture;
    expect(receipt).toMatchObject({ status: "failed", resultBytes: 0, resultSha256: null, httpAttempts: 0 });
    expect(host.counts()).toEqual({ listed: 1, called: 1, closed: true });
  } finally { vi.useRealTimers(); await rm(cwd, { recursive: true, force: true }); }
});
