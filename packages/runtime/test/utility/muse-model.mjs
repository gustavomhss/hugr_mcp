// Explicit opt-in only. Use node --import tsx test/utility/muse-model.mjs OUTPUT_DIR 128|2048|holdout|workflows [PASS]
import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { evaluate } from "./model-run.ts";
import { muse, museSession, museOptions } from "./muse.ts";
import { operatorCases } from "./operator-cases.ts";
import { batchSession } from "./operator.ts";
import { pairedFixture } from "./paired.ts";

const dir = process.argv[2];
const reserved = process.argv[3] === "holdout";
const workflow = reserved || process.argv[3] === "workflows";
const limit = workflow ? 2048 : Number(process.argv[3]);
const options = museOptions(limit);
if (!dir || (process.argv.length !== 4 && !(workflow && !reserved && process.argv.length === 5))) throw Error("Supply a new directory for both receipts");
const key = process.env.OPENROUTER_API_KEY?.trim();
if (!key) throw Error("Set OPENROUTER_API_KEY for the optional Muse benchmark");
mkdirSync(dir, { mode: 0o700 });
let next = 0;
async function send(payload, attempt = 0) {
  // Stay below the free tier's 20 requests/minute. Do not retry failed generations.
  await sleep(Math.max(0, next - performance.now()));
  next = performance.now() + 3200;
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(240_000),
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const failure = await res.json().catch(() => null);
    const reason = String(failure?.error?.message ?? "").replaceAll(key, "[redacted]").slice(0, 240);
    if (workflow && res.status === 429) {
      const seconds = res.headers.get("retry-after");
      const upstream = String(failure?.error?.metadata?.raw ?? "").includes("temporarily rate-limited upstream");
      const wait = seconds === null ? 30 * (attempt + 1) : Number(seconds);
      const retry = upstream && attempt < 2 && Number.isFinite(wait) && wait >= 0 && wait <= 90;
      const event = { status: 429, upstream, attempt, retrySeconds: retry ? wait : null };
      appendFileSync(join(dir, "transport.jsonl"), JSON.stringify(event) + "\n", { mode: 0o600 });
      console.error(event);
      if (retry) {
        await sleep(wait * 1000);
        return send(payload, attempt + 1);
      }
    }
    throw Error("OpenRouter HTTP " + res.status + " " + reason);
  }
  return res.json();
}

if (workflow) {
  const { workflowOrder, workflowFixture } = await import("./workflows.ts");
  const pass = Number(process.argv[4] ?? 1);
  const workflows = reserved ? (await import("./holdout.ts")).holdout : workflowOrder(pass);
  const experiment = reserved ? "holdout" : "workflows";
  const save = row => appendFileSync(join(dir, experiment + ".jsonl"), JSON.stringify(row) + "\n", { mode: 0o600 });
  const provider = { ...options.provider, only: ["meta"] };
  save({ model: muse, transport: "openrouter", experiment, ...(pass === 1 ? {} : { pass }), options: { ...options, provider }, trials: workflows.length });
  for (const task of workflows) {
    const { chat, routes } = museSession(payload => send({ ...payload, provider }), limit);
    const start = performance.now();
    const result = await evaluate(task, chat, workflowFixture(task));
    save({ ...result, routes, elapsedMs: Math.round(performance.now() - start) });
    console.log(result.id, result.mode, result.stop, result.solved, result.total);
  }
} else for (const summary of [false, true]) {
  const path = join(dir, summary ? "muse-summary.jsonl" : "muse-raw.jsonl");
  const save = row => appendFileSync(path, JSON.stringify(row) + "\n", { mode: 0o600 });
  save({ model: muse, transport: "openrouter", experiment: "operator", options, trials: operatorCases.length,
    ...(summary ? { presentation: "summary" } : {}) });
  for (const task of operatorCases) {
    const view = batchSession();
    const { chat, routes } = museSession(send, limit);
    const start = performance.now();
    const result = await evaluate(task, chat, pairedFixture(task, "revised"), view.capture,
      summary ? view.modelText : undefined);
    const display = view.current();
    save({ ...result, routes, display, ...(summary ? { projections: view.projections() } : {}),
      displaySolved: result.complete && display.answer === task.expected,
      elapsedMs: Math.round(performance.now() - start) });
    console.log(summary ? "summary" : "raw", result.id, result.stop, result.solved, result.total);
  }
}
