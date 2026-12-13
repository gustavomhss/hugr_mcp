// Optional, synthetic benchmark. Only talks to a local Ollama server.
// Run from packages/runtime with node --import tsx test/utility/local-model.mjs
import { trials } from "./model-tasks.ts";
import { pairs, pairedFixture } from "./paired.ts";
import { checkOperatorModel, operatorDigest, withMinistralFormat } from "./operator-models.mjs";
import { operatorCases } from "./operator-cases.ts";
import { batchSession } from "./operator.ts";
import { evaluate } from "./model-run.ts";

const port = Number(process.env.HUGR_EVAL_PORT ?? 11434);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error("Invalid port");
const model = process.argv[2] ?? "qwen3:0.6b";
const paired = process.argv[3] === "--paired";
const summary = process.argv[3] === "--operator-summary";
const operator = summary || process.argv[3] === "--operator";
const formatHint = process.argv[4] === "--ministral-format";
if (process.argv.length > 5 || (process.argv[4] && (!formatHint || !operator || model !== "ministral-3:14b"))) {
  throw Error("Invalid evaluation flags");
}
const matrix = operator ? operatorCases.map(task => ({ task, arm: "revised" }))
  : paired ? pairs : trials.map(task => ({ task }));
if (operator) operatorDigest(model);
else if (paired ? model !== "qwen3:4b-instruct" : !["qwen3:0.6b", "qwen3:1.7b"].includes(model)) {
  throw Error("Unsupported local evaluation model");
}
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
// Some 4B tags resolve to Thinking-only weights even when the API accepts think=false.
const variant = paired || operator ? (await request("show", { model })).model_info?.["general.finetune"] : undefined;
if (operator) checkOperatorModel({ model, digest: info.digest, variant });
if (paired && variant?.toLowerCase() !== "instruct") throw Error("Expected Instruct weights");
console.log(JSON.stringify({ model, variant, digest: info.digest, ollama: (await request("version")).version,
  ...(operator ? { experiment: "operator" } : {}), ...(summary ? { presentation: "summary" } : {}),
  ...(formatHint ? { formatHint: "ministral" } : {}), options, think: false, trials: matrix.length }));
const skip = Number(process.env.HUGR_EVAL_COMPLETED ?? 0);
if (!Number.isInteger(skip) || skip < 0 || skip >= matrix.length) throw Error("Invalid offset");
for (const { task, arm } of matrix.slice(skip)) {
  const view = operator ? batchSession() : undefined;
  const reports = [];
  const capture = result => {
    const data = result.structuredContent;
    const fields = result.isError ? JSON.parse(result.content[0].text).fields : undefined;
    reports.push({ answer: data?.answer ?? null, fields,
      ...(data && task.mode === "batch" ? { stages: Object.fromEntries(
        Object.entries(data.evidence).map(([k, v]) => [k, v.state])) } : {}) });
  };
  const start = performance.now();
  const result = await evaluate(task, async prompt => {
    const input = formatHint ? withMinistralFormat(prompt) : prompt;
    const r = await request("chat", { model, ...input, options, stream: false, think: false });
    if (r.model !== model) throw Error("Model changed");
    return r;
  }, paired || operator ? pairedFixture(task, arm) : undefined, paired ? capture : view?.capture,
  summary ? view.modelText : undefined);
  if (view) {
    const display = view.current();
    console.log(JSON.stringify({ ...result, display, ...(summary ? { projections: view.projections() } : {}),
      displaySolved: result.complete && display.answer === task.expected,
      elapsedMs: Math.round(performance.now() - start) }));
    continue;
  }
  console.log(JSON.stringify({ ...result, ...(paired ? { arm, reports } : {}), elapsedMs: Math.round(performance.now() - start) }));
}
