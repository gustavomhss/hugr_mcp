import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { createLocalServer } from "../../src/server.js";
import { fixture, type Trial } from "./model-tasks.js";

export const instruction = "Use the tools to check the evidence before answering. Use only supplied IDs or IDs from previous results. Do not repeat a completed lookup. If a lookup failed, report that stage as unavailable. Return only the requested short answer, without explanation.";

const tokens = z.number().int().nonnegative().safe();
const response = z.object({
  prompt_eval_count: tokens.positive(), prompt_eval_cached_count: tokens.optional(),
  eval_count: tokens, done: z.literal(true),
  done_reason: z.string(),
  message: z.object({
    role: z.literal("assistant"), content: z.string(),
    tool_calls: z.array(z.object({
      function: z.object({ name: z.string(), arguments: z.record(z.string(), z.unknown()) }).passthrough(),
    }).passthrough()).optional(),
  }),
});
type Chat = (request: { messages: unknown[]; tools: unknown[] }) => Promise<unknown>;

export async function evaluate(t: Trial, chat: Chat, setup = fixture(t),
  onResult?: (result: z.output<typeof CallToolResultSchema>, name: string, args: unknown) => void,
  modelText?: (name: string) => string | undefined) {
  const server = createLocalServer(new Map(setup.tools.map(x => [x.descriptor.name, x])));
  const client = new Client({ name: "offline-model-test", version: "1" });
  const [local, remote] = InMemoryTransport.createLinkedPair();
  const messages: unknown[] = [{ role: "system", content: instruction }, { role: "user", content: t.question }];
  const calls: { name: string; turn: number; error: string | null }[] = [];
  const usage: { input: number; output: number; cached: number | null }[] = [];
  let answer = "", stop = "call_limit";
  try {
    await server.connect(remote);
    await client.connect(local);
    const catalog = await client.listTools();
    const tools = catalog.tools.map(t => ({
      type: "function", function: { name: t.name, description: t.description, parameters: t.inputSchema },
    }));
    turns: for (let turn = 1; turn <= 6; turn++) {
      let raw: unknown;
      try {
        raw = await chat({ messages, tools });
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "TimeoutError")) throw error;
        stop = "timeout";
        break;
      }
      const r = response.parse(raw);
      const cached = r.prompt_eval_cached_count ?? null;
      if (cached !== null && cached > r.prompt_eval_count) throw Error("invalid cached token count");
      usage.push({ input: r.prompt_eval_count, output: r.eval_count, cached });
      if (r.done_reason !== "stop") { stop = r.done_reason; break; }
      const message = r.message;
      if (!message.tool_calls?.length) {
        answer = message.content.trim();
        stop = "answer";
        break;
      }
      messages.push(message);
      for (const { function: fn } of message.tool_calls) {
        if (calls.length === 5) break turns;
        const result = CallToolResultSchema.parse(await client.callTool({ name: fn.name, arguments: fn.arguments }));
        onResult?.(result, fn.name, fn.arguments);
        const first = result.content[0];
        if (first?.type !== "text") throw Error("missing fixture output");
        const error = result.isError ? JSON.parse(first.text).error : null;
        if (error === "tool_failed") throw Error("fixture failed");
        calls.push({ name: fn.name, turn, error });
        // Optional client-side presentation. Errors always retain the original tool text.
        const content = result.isError ? first.text : modelText?.(fn.name) ?? first.text;
        messages.push({ role: "tool", tool_name: fn.name, content });
      }
    }
    const coverage = setup.coverage();
    const matches = answer.replace(/\.$/, "").toLowerCase() === t.expected.toLowerCase();
    // A guessed dependent ID in a parallel call is not derived from a prior result.
    let lastTurn = 0;
    const linked = t.mode !== "single" || !catalog.tools.some(tool => tool.name === "find_service") ||
      ["find_service", "list_settings", "setting_detail"].slice(0, coverage.required).every(name => {
        const next = calls.find(c => c.turn > lastTurn && c.name === name &&
          (c.error === null || c.error === "timeout" || c.error === "unavailable"));
        if (!next) return false;
        lastTurn = next.turn;
        return true;
      });
    const complete = coverage.distinct === coverage.required && linked;
    const input = stop === "timeout" ? null : usage.reduce((sum, u) => sum + u.input, 0);
    const output = stop === "timeout" ? null : usage.reduce((sum, u) => sum + u.output, 0);
    return { id: t.id, mode: t.mode, expected: t.expected, answer, stop, matches, complete,
      solved: matches && complete, coverage, calls, usage, input, output, total: input === null || output === null ? null : input + output };
  } finally {
    await client.close();
    await server.close();
  }
}
