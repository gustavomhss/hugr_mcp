// Explicit remote opt-in only. One shared rate limiter across all eight lanes.
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { evaluate } from "../model-run.ts";
import { muse, museSession, museOptions } from "../muse.ts";
import { pilots, setup, trials } from "./tasks.ts";

const key = process.env.OPENROUTER_API_KEY?.trim();
const dir = process.argv[2];
if (!key || !dir || process.argv.length !== 3) throw Error("Set OPENROUTER_API_KEY and supply a fresh directory");
mkdirSync(dir, { mode: 0o700 });
const log = (file, value) => appendFileSync(join(dir, file), JSON.stringify(value) + "\n", { mode: 0o600 });
const options = museOptions(2048);
const provider = { ...options.provider, only: ["meta"] };
const header = { model: muse, transport: "openrouter", experiment: "eight", options: { ...options, provider }, trials: trials.length };
log("progress.jsonl", header);
let next = 0;
let failed = false;
async function send(payload, index) {
  for (let attempt = 0; ; attempt++) {
    while (performance.now() < next) await sleep(next - performance.now());
    if (failed) throw Error("Stopped after transport failure");
    next = performance.now() + 3200;
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(120_000),
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
      body: JSON.stringify({ ...payload, provider }),
    });
    if (response.ok) return response.json();
    const seconds = Number(response.headers.get("retry-after") ?? (attempt + 1) * 30);
    const retry = response.status === 429 && attempt < 2 && Number.isFinite(seconds) && seconds >= 0 && seconds <= 90;
    log("transport.jsonl", { index, status: response.status, attempt, retrySeconds: retry ? seconds : null });
    if (!retry) throw Error("OpenRouter HTTP " + response.status);
    next = Math.max(next, performance.now() + seconds * 1000);
  }
}
const rows = new Array(trials.length);
await Promise.all(pilots.map(async pilot => {
  for (const [index, task] of trials.entries()) {
    if (!task.id.startsWith(pilot.id + "/")) continue;
    const start = performance.now();
    const { chat, routes } = museSession(payload => send(payload, index), 2048);
    const inputs = [];
    const result = await evaluate(task, chat, setup(task), (_, name, args) => inputs.push({ name, args }));
    rows[index] = { ...result, inputs, routes, elapsedMs: Math.round(performance.now() - start) };
    log("progress.jsonl", { index, ...rows[index] });
    console.log(index, task.id, task.mode, result.stop, result.solved, result.total);
  }
}).map(p => p.catch(error => { failed = true; throw error; })));
if (rows.includes(undefined)) throw Error("Missing trial");
writeFileSync(join(dir, "eight.jsonl"), [header, ...rows].map(row => JSON.stringify(row) + "\n").join(""), { mode: 0o600, flag: "wx" });
