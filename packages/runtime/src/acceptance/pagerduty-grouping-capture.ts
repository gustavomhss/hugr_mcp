import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { chmod, mkdir, open, readFile, rmdir, unlink, type FileHandle } from "node:fs/promises";
import { resolve } from "node:path";
import type { Stream } from "node:stream";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { isDeepStrictEqual } from "node:util";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { getDefaultEnvironment, StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { prepareObservationEnvelope } from "@hugr-datadog/shared/protocol/observation";
import { createPagerDutyGroupingObservationContext, pagerDutyGroupingFindingsSchema } from "@hugr/pagerduty/grouping-observation-pilot";
import { createPagerDutyGroupingCandidate } from "../candidates/pagerduty-grouping-observation.js";

const variables = ["HUGR_PAGERDUTY_API_TOKEN", "HUGR_PAGERDUTY_REGION", "HUGR_PAGERDUTY_SERVICE_ID", "HUGR_PAGERDUTY_SERVICE_NAME"] as const;
const toolName = "pd_service_grouping_observation";
const marker = "HUGR_PAGERDUTY_HTTP_ATTEMPT ";
const deadlineMs = 40_000;
const sourceRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const hostLauncher = fileURLToPath(new URL("../../bin/pagerduty-grouping-live.mjs", import.meta.url));
type Env = Readonly<Record<string, string | undefined>>;
type Source = { commit: string | null; tree: string | null; dirty: boolean | null };

function selectedEnvironment(env: Env): Record<string, string> {
  return Object.fromEntries(variables.filter(key => env[key] !== undefined).map(key => [key, env[key]!]));
}

/** Configuration validation only: constructing and closing a session performs no read. */
export function preflightPagerDutyGrouping(env: Env) {
  const selected = selectedEnvironment(env);
  const missingVariables = variables.filter(key => selected[key] === undefined || selected[key] === "");
  let status: "ready" | "missing" | "invalid" = missingVariables.length ? "missing" : "invalid";
  try {
    const context = createPagerDutyGroupingObservationContext(selected);
    if (context) { context.session.close(); status = "ready"; }
  } catch { /* Return only fixed classifications, never configuration values. */ }
  return { schemaVersion: 1, status: "not_run" as const, configuration: { status, missingVariables },
    liveAcceptance: "not_run" as const, utility: "not_measured" as const };
}

async function sourceIdentity(): Promise<Source> {
  try {
    const run = promisify(execFile);
    const options = { cwd: sourceRoot, env: getDefaultEnvironment(), timeout: 3_000, maxBuffer: 1_048_576 };
    const identity = (await run("git", ["rev-parse", "HEAD", "HEAD^{tree}"], options)).stdout.trim().split(/\r?\n/);
    if (identity.length !== 2 || identity.some(value => !/^[a-f0-9]{40}$/.test(value))) throw Error("unknown_source");
    const dirty = (await run("git", ["status", "--porcelain=v1", "--untracked-files=normal"], options)).stdout.length > 0;
    return { commit: identity[0]!, tree: identity[1]!, dirty };
  } catch { return { commit: null, tree: null, dirty: null }; }
}

async function sdkVersion(): Promise<string | null> {
  try {
    const manifest = JSON.parse(await readFile(new URL("../../../package.json", import.meta.resolve("@modelcontextprotocol/sdk/client/index.js")), "utf8"));
    return manifest.name === "@modelcontextprotocol/sdk" && typeof manifest.version === "string" ? manifest.version : null;
  } catch { return null; }
}

// Own the new destination and both filenames before connecting to a host.
async function reserveOutput(outputDir: string) {
  if (!outputDir || outputDir.includes("\0")) throw Error("invalid_destination");
  const directory = resolve(outputDir);
  await mkdir(directory, { mode: 0o700 });
  let result: FileHandle | undefined, receipt: FileHandle | undefined;
  try {
    await chmod(directory, 0o700);
    result = await open(resolve(directory, "result.json"), "wx", 0o600);
    await result.chmod(0o600);
    receipt = await open(resolve(directory, "receipt.json"), "wx", 0o600);
    await receipt.chmod(0o600);
    return { directory, result, receipt };
  } catch {
    await result?.close(); await receipt?.close();
    if (result) await unlink(resolve(directory, "result.json")).catch(() => {});
    if (receipt) await unlink(resolve(directory, "receipt.json")).catch(() => {});
    await rmdir(directory).catch(() => {});
    throw Error("invalid_destination");
  }
}

export interface CaptureOptions {
  env: Env;
  outputDir: string;
  signal?: AbortSignal;
  /** Test-only transport injection. Its presence always labels the capture synthetic. */
  testTransport?: () => { transport: Transport; stderr: Stream; close?: () => Promise<void> };
}

export async function capturePagerDutyGrouping(options: CaptureOptions) {
  const selected = selectedEnvironment(options.env);
  if (preflightPagerDutyGrouping(selected).configuration.status !== "ready") throw Error("not_configured");
  if (options.signal?.aborted) throw Error("cancelled");
  const startedAt = new Date().toISOString();
  const [source, mcpSdk] = await Promise.all([sourceIdentity(), sdkVersion()]);
  const files = await reserveOutput(options.outputDir);
  const execution = options.testTransport ? "synthetic" as const : "live" as const;
  const controller = new AbortController();
  const cancel = () => controller.abort();
  options.signal?.addEventListener("abort", cancel, { once: true });
  if (options.signal?.aborted) cancel();
  const timer = setTimeout(cancel, deadlineMs);
  const client = new Client({ name: "hugr-pagerduty-grouping-capture", version: "0.1.0" });
  let transport: Transport | undefined, cleanup: (() => Promise<void>) | undefined, stderr: Stream | undefined;
  let pending = "", invalidTrace = false, httpAttempts = 0;
  const onStderr = (chunk: Buffer | string) => {
    pending += chunk.toString();
    if (pending.length > 4096) { invalidTrace = true; pending = ""; return; }
    for (let end = pending.indexOf("\n"); end !== -1; end = pending.indexOf("\n")) {
      const line = pending.slice(0, end); pending = pending.slice(end + 1);
      try {
        if (!line.startsWith(marker)) throw Error("invalid_trace");
        const value: unknown = JSON.parse(line.slice(marker.length));
        if (typeof value !== "object" || value === null || Object.keys(value).length !== 1
            || !("attempt" in value) || value.attempt !== httpAttempts + 1 || httpAttempts >= 6) throw Error("invalid_trace");
        httpAttempts++;
      } catch { invalidTrace = true; }
    }
  };
  let resultJson: string | undefined;
  let status: "observation" | "mcp_error" | "failed" = "failed";
  let answerState: string | null = null, canonicalBytes: number | null = null;
  let observations: { resource: string; state: string }[] = [];
  let rejectAborted!: () => void;
  const aborted = new Promise<never>((_, reject) => { rejectAborted = () => reject(Error("cancelled")); });
  // A test transport can synchronously abort and throw before Promise.race.
  void aborted.catch(() => {});
  controller.signal.addEventListener("abort", rejectAborted, { once: true });
  try {
    if (options.testTransport) {
      const test = options.testTransport(); transport = test.transport; stderr = test.stderr; cleanup = test.close;
    } else {
      const child = new StdioClientTransport({ command: process.execPath, args: [hostLauncher, "--live"],
        cwd: files.directory, env: selected, stderr: "pipe" });
      transport = child; stderr = child.stderr ?? undefined;
    }
    if (!stderr || controller.signal.aborted) throw Error("capture_unavailable");
    stderr.on("data", onStderr);
    const run = async () => {
      const request = { signal: controller.signal, timeout: deadlineMs, maxTotalTimeout: deadlineMs };
      await client.connect(transport!, request);
      controller.signal.throwIfAborted();
      const discovery = await client.listTools(undefined, request);
      if (discovery.tools.length !== 1 || discovery.nextCursor !== undefined
          || !isDeepStrictEqual(discovery.tools[0], createPagerDutyGroupingCandidate(null).descriptor)) throw Error("unexpected_discovery");
      controller.signal.throwIfAborted();
      // Observe the complete parsed SDK response before its output-schema
      // validation and our canonical/text checks. Validation remains enabled.
      const captureResultSchema = CallToolResultSchema.superRefine(result => { resultJson = JSON.stringify(result); });
      const result = CallToolResultSchema.parse(await client.callTool({ name: toolName, arguments: {} }, captureResultSchema, request));
      if (result.isError === true) {
        if (result.structuredContent !== undefined || result.content.length !== 1 || result.content[0]?.type !== "text") throw Error("invalid_error_result");
        const error = JSON.parse(result.content[0].text);
        if (typeof error !== "object" || error === null || Object.keys(error).length !== 1 || typeof error.error !== "string") throw Error("invalid_error_result");
        status = "mcp_error";
      } else {
        const verified = prepareObservationEnvelope(toolName, result.structuredContent, pagerDutyGroupingFindingsSchema);
        if (!verified.ok || result.content.length !== 1 || result.content[0]?.type !== "text"
            || !isDeepStrictEqual(JSON.parse(result.content[0].text), verified.envelope)) throw Error("invalid_observation");
        const findings = pagerDutyGroupingFindingsSchema.parse(verified.envelope.findings);
        if (findings.scope.id !== selected.HUGR_PAGERDUTY_SERVICE_ID || findings.scope.name !== selected.HUGR_PAGERDUTY_SERVICE_NAME) throw Error("scope_mismatch");
        canonicalBytes = Buffer.byteLength(verified.json, "utf8");
        answerState = findings.answer.state;
        observations = findings.observations.map(row => ({ resource: row.resource, state: row.outcome.state }));
        status = "observation";
      }
    };
    await Promise.race([run(), aborted]);
  } catch { status = "failed"; }
  finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", cancel);
    controller.signal.removeEventListener("abort", rejectAborted);
    try { await client.close(); } catch { status = "failed"; }
    try { await transport?.close(); } catch { status = "failed"; }
    try { await cleanup?.(); } catch { status = "failed"; }
    stderr?.removeListener("data", onStderr);
    if (pending.length || invalidTrace || controller.signal.aborted
        || (canonicalBytes !== null && httpAttempts !== observations.length)) status = "failed";
  }
  const resultBytes = resultJson === undefined ? 0 : Buffer.byteLength(resultJson, "utf8");
  const receipt = {
    schemaVersion: 1, execution, startedAt, finishedAt: new Date().toISOString(), source,
    runtime: { node: process.versions.node, mcpSdk }, region: selected.HUGR_PAGERDUTY_REGION,
    status, answerState, observations, httpAttempts, canonicalBytes, resultBytes,
    resultSha256: resultJson === undefined ? null : createHash("sha256").update(resultJson, "utf8").digest("hex"),
    liveAcceptance: execution === "live" ? "not_assessed" as const : "not_run" as const,
    utility: "not_measured" as const,
  };
  try {
    if (resultJson !== undefined) await files.result.writeFile(resultJson, "utf8");
    await files.receipt.writeFile(JSON.stringify(receipt) + "\n", "utf8");
  } finally {
    await files.result.close(); await files.receipt.close();
    if (resultJson === undefined) await unlink(resolve(files.directory, "result.json"));
  }
  return receipt;
}

export async function pagerDutyGroupingAcceptanceMain() {
  const args = process.argv.slice(2);
  const preflight = preflightPagerDutyGrouping(process.env);
  if (!args.length || (args.length === 1 && args[0] === "--preflight")) {
    process.stdout.write(JSON.stringify(preflight) + "\n");
    if (preflight.configuration.status === "invalid") process.exitCode = 1;
    return;
  }
  if (args.length !== 3 || args[0] !== "--live" || args[1] !== "--output-dir" || !args[2] || args[2].startsWith("--")) {
    process.stdout.write(JSON.stringify({ schemaVersion: 1, status: "not_run", error: "invalid_arguments", liveAcceptance: "not_run", utility: "not_measured" }) + "\n");
    process.exitCode = 1; return;
  }
  if (preflight.configuration.status !== "ready") {
    process.stdout.write(JSON.stringify(preflight) + "\n"); process.exitCode = 1; return;
  }
  const controller = new AbortController();
  const cancel = () => controller.abort();
  process.once("SIGINT", cancel); process.once("SIGTERM", cancel);
  try {
    const receipt = await capturePagerDutyGrouping({ env: process.env, outputDir: args[2], signal: controller.signal });
    process.stdout.write(JSON.stringify({ status: receipt.status, execution: receipt.execution, httpAttempts: receipt.httpAttempts,
      resultBytes: receipt.resultBytes, liveAcceptance: receipt.liveAcceptance, utility: receipt.utility }) + "\n");
    if (receipt.status === "failed") process.exitCode = 1;
  } catch {
    process.stdout.write(JSON.stringify({ status: "failed", execution: "live", liveAcceptance: "not_assessed", utility: "not_measured" }) + "\n");
    process.exitCode = 1;
  } finally { process.removeListener("SIGINT", cancel); process.removeListener("SIGTERM", cancel); }
}
