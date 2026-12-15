// Optional benchmark transport. This module is never loaded by the MCP server.
import { z } from "zod";

export const muse = "meta/muse-ember-1.1:free";
export function museOptions(limit: number) {
  if (limit !== 128 && limit !== 2048 && limit !== 8192) throw Error("Unexpected Muse token budget");
  return {
    temperature: 0, seed: 42, max_tokens: limit, stream: false, reasoning: { effort: "low" },
    provider: { max_price: { prompt: 0, completion: 0 } },
  };
}
const call = z.object({
  id: z.string().min(1), type: z.literal("function"),
  function: z.object({ name: z.string().min(1), arguments: z.string() }),
});
export const route = z.object({
  model: z.enum([muse, "meta/muse-ember-1.1-20261208:free"]),
  provider: z.string().min(1), cost: z.literal(0), reasoningTokens: z.number().int().nonnegative().nullable(),
});
const response = z.object({
  model: route.shape.model, provider: route.shape.provider,
  choices: z.tuple([z.object({
    finish_reason: z.enum(["stop", "length", "tool_calls", "content_filter"]),
    message: z.object({ role: z.literal("assistant"), content: z.string().nullish(),
      reasoning_details: z.array(z.unknown()).nullish(), tool_calls: z.array(call).nullish() }),
  })]),
  usage: z.object({ cost: route.shape.cost, prompt_tokens: z.number(), completion_tokens: z.number(),
    completion_tokens_details: z.object({ reasoning_tokens: z.number().nullish() }).nullish(),
    prompt_tokens_details: z.object({ cached_tokens: z.number().nullish() }).nullish() }),
});

// Retain the native assistant messages and link each tool reply to its request ID.
// Only the in-memory fixture ever handles calls. Plain assistant text stays text.
export function museSession(send: (payload: object) => Promise<unknown>, limit: number) {
  const options = museOptions(limit);
  const history: unknown[] = [];
  const routes: z.infer<typeof route>[] = [];
  async function chat({ messages, tools }: { messages: unknown[]; tools: unknown[] }) {
    if (!history.length) history.push(...messages);
    else {
      const last = history.at(-1) as { tool_calls: z.infer<typeof call>[] };
      const replies = messages.slice(history.length);
      if (last.tool_calls.length !== replies.length) throw Error("Missing tool reply");
      for (const [i, msg] of replies.entries()) {
        const reply = msg as { role: string; tool_name: string; content: string };
        const request = last.tool_calls[i]!;
        if (reply.role !== "tool" || request.function.name !== reply.tool_name) throw Error("Unexpected tool reply");
        history.push({ role: "tool", tool_call_id: request.id, content: reply.content });
      }
    }
    const result = response.safeParse(await send({ model: muse, ...options, messages: [...history], tools }));
    if (!result.success) throw Error("Invalid OpenRouter response, model or cost");
    const { usage, choices: [choice], provider, model } = result.data;
    const { message, finish_reason } = choice;
    routes.push({ provider, model, cost: usage.cost, reasoningTokens: usage.completion_tokens_details?.reasoning_tokens ?? null });
    history.push(message);
    const calls = message.tool_calls ?? [];
    if (finish_reason === "tool_calls" && !calls.length) throw Error("Missing native tool call");
    const done_reason = finish_reason === "tool_calls" ? "stop" : finish_reason;
    return {
      done: true, done_reason, prompt_eval_count: usage.prompt_tokens, eval_count: usage.completion_tokens,
      prompt_eval_cached_count: usage.prompt_tokens_details?.cached_tokens ?? undefined,
      message: { role: "assistant", content: message.content ?? "",
        tool_calls: done_reason === "stop" ? calls.map(({ function: fn }) => ({
          function: { name: fn.name, arguments: JSON.parse(fn.arguments) },
        })) : [] },
    };
  }
  return { chat, routes };
}
