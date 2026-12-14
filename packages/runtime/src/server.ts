import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { ListToolsRequestSchema, CallToolRequestSchema, type CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { errorResult, type LocalTool } from "./registry.js";
import { compactResultText, type ResultTextMode } from "./result-text.js";

export const DEFAULT_TIMEOUT_MS = 30_000;
export const DEFAULT_MAX_ACTIVE = 4;
export const MAX_ARGUMENT_BYTES = 16_384;

export interface RuntimeOptions {
  instructions?: string;
  serverInfo?: { name: string; version: string };
  timeoutMs?: number;
  maxActive?: number;
  textMode?: ResultTextMode;
}

/** One stdio session; no HTTP listener, external auth, telemetry or provider
 * credential loading. Limits bound admission and response time. A timed-out
 * call retains its slot until it actually settles; cancellation is cooperative,
 * not a promise that arbitrary provider code can be forcibly stopped.
 */
export function createLocalServer(registry: ReadonlyMap<string, LocalTool>, options: RuntimeOptions = {}) {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxActive = options.maxActive ?? DEFAULT_MAX_ACTIVE;
  const textMode = options.textMode ?? "json";
  if (textMode !== "json" && textMode !== "summary") throw new Error("invalid_result_text_mode");
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > DEFAULT_TIMEOUT_MS
    || !Number.isSafeInteger(maxActive) || maxActive < 1 || maxActive > DEFAULT_MAX_ACTIVE) {
    throw new Error("invalid runtime limits");
  }
  const tools = new Map(registry);
  // Match by instance so a different snapshot with the same tool name never
  // inherits a routing hint. Keep shared descriptors unchanged for other sessions.
  const coveredBy = new Map<LocalTool, string[]>();
  for (const query of tools.values()) {
    for (const diagnostic of query.diagnostics ?? []) {
      const names = coveredBy.get(diagnostic) ?? [];
      names.push(query.descriptor.name);
      coveredBy.set(diagnostic, names);
    }
  }
  const descriptors = [...tools.values()].map(tool => {
    const queries = coveredBy.get(tool);
    if (!queries) return tool.descriptor;
    return { ...tool.descriptor, description:
      `Detail only. For a matching combined question, call ${queries.join(" or ")} alone first. ` +
      (tool.descriptor.description ?? "") };
  }).sort((a,b) => a.name.localeCompare(b.name));
  const server = new Server(options.serverInfo ?? { name: "hugr-mcp", version: "0.1.0" }, {
    capabilities: { tools: {} }, ...(options.instructions && { instructions: options.instructions }),
  });
  let active = 0;
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: descriptors,
  }));
  server.setRequestHandler(CallToolRequestSchema, async (request, extra): Promise<CallToolResult> => {
    const tool = tools.get(request.params.name);
    if (!tool) return errorResult("unknown_tool");
    const args = request.params.arguments ?? {};
    if (new TextEncoder().encode(JSON.stringify(args)).byteLength > MAX_ARGUMENT_BYTES) return errorResult("arguments_too_large");
    if (extra.signal.aborted) return errorResult("cancelled");
    if (active >= maxActive) return errorResult("busy");
    active++;
    const controller = new AbortController();
    let finish!: (r: CallToolResult) => void;
    const interrupted = new Promise<CallToolResult>(resolve => { finish = resolve; });
    const stop = (reason: "cancelled" | "timeout") => {
      finish(errorResult(reason));
      controller.abort(reason);
    };
    const onAbort = () => stop("cancelled");
    extra.signal.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(() => stop("timeout"), timeoutMs);
    if (extra.signal.aborted) onAbort();
    const work = Promise.resolve()
      .then(() => tool.invoke(args, controller.signal))
      .catch(() => errorResult("tool_failed"))
      .finally(() => { active--; });
    try {
      return compactResultText(await Promise.race([work, interrupted]), textMode);
    } finally {
      clearTimeout(timer);
      extra.signal.removeEventListener("abort", onAbort);
    }
  });
  return server;
}
