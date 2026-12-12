// Optional, synthetic benchmark. Only talks to a local Ollama server.
// Run from packages/runtime with node --import tsx test/utility/local-model.mjs
import { trials } from "./model-tasks.ts";
import { evaluate } from "./model-run.ts";

const port = Number(process.env.HUGR_EVAL_PORT ?? 11434);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error("Invalid port");
const model = process.argv[2] ?? "qwen3:0.6b";
if (!["qwen3:0.6b", "qwen3:1.7b"].includes(model)) throw Error("Unsupported local evaluation model");
const options = { num_thread: 2, num_ctx: 4096, num_predict: 128, temperature: 0, seed: 42 };
async function request(path, body) {
  const res = await fetch("http://127.0.0.1:" + port + "/api/" + path, {
    redirect: "error", signal: AbortSignal.timeout(240_000),
    ...(body && { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  });
  if (!res.ok) throw Error("Local inference unavailable: HTTP " + res.status);
  return res.json();
}
const info = (await request("tags")).models.find(m => m.name === model);
if (!info?.digest) throw Error("Install " + model + " in a local Ollama instance first");
console.log(JSON.stringify({ model, digest: info.digest, ollama: (await request("version")).version,
  options, think: false, trials: trials.length }));
const skip = Number(process.env.HUGR_EVAL_COMPLETED ?? 0);
if (!Number.isInteger(skip) || skip < 0 || skip >= trials.length) throw Error("Invalid offset");
for (const task of trials.slice(skip)) {
  const start = performance.now();
  const result = await evaluate(task, async prompt => {
    const r = await request("chat", { model, ...prompt, options, stream: false, think: false });
    if (r.model !== model) throw Error("Model changed");
    return r;
  });
  console.log(JSON.stringify({ ...result, elapsedMs: Math.round(performance.now() - start) }));
}
