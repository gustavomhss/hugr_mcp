// Explicit, benchmark-only opt-in. No private selections or model settings
// come from the network. Never bundle this transport in the MCP runtime.
import { setTimeout as wait } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { compare } from "./compare.mjs";

const model = "meta/muse-ember-1.1:free";
export function freeAgentRequest(key, send = fetch, pause = wait, selected = model) {
  if (![model, "z-ai/glm-5.3:free"].includes(selected)) throw Error("Unsupported model");
  if (!key?.trim()) throw Error("OPENROUTER_API_KEY required");
  let next = 0, calls = 0;
  return async (_, init) => {
    if (++calls > 48) throw Error("Model call limit reached");
    const { messages, tools } = JSON.parse(init.body);
    await pause(Math.max(0, next - performance.now()));
    next = performance.now() + 3300;
    const response = await send("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(90000),
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
      body: JSON.stringify({ model: selected, temperature: 0, seed: 42, max_tokens: 2048,
        reasoning: { effort: "low" }, provider: { max_price: { prompt: 0, completion: 0 } },
        messages, tools }),
    });
    if (response.ok) {
      const packet = await response.json();
      if (packet.error || !packet.choices?.[0]?.message) throw Error("Missing model completion");
      return Response.json(packet);
    } else {
      const packet = await response.json().catch(() => null);
      const message = String(packet?.error?.message ?? "") + " " + String(packet?.error?.metadata?.raw ?? "");
      const reason = /per.day|daily|free-models-per-day/i.test(message) ? "daily_quota" :
        /temporarily|upstream|provider/i.test(message) ? "provider_capacity" : "rejected";
      // Abort the campaign for a persistent authorization or quota failure.
      if ([401,402,403,404,429].includes(response.status)) calls = 48;
      console.error("Inference HTTP", response.status, reason);
    }
    return response;
  };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  if (process.argv.length > 3) throw Error("This benchmark accepts no files");
  const selected = process.argv[2] ?? model;
  const request = freeAgentRequest(process.env.OPENROUTER_API_KEY, fetch, wait, selected);
  delete process.env.OPENROUTER_API_KEY;
  const result = await compare({ model: selected, unseen: true, agent: true, request, onPair: row =>
    console.error(row.template, row.scenario, row.diagnostics.outcome, row.smart.outcome) });
  console.log(JSON.stringify({ ...result, mode: "free-agent" }, null, 2));
  if (result.diagnostics.incomplete || result.smart.incomplete) process.exitCode = 1;
}
