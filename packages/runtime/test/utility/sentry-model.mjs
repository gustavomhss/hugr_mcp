// Opt-in only. A new directory keeps failed and incomplete runs separate.
import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { evaluate } from "./model-run.ts";
import { muse, museSession, museOptions } from "./muse.ts";
import { sentryFixture, sentryTrials } from "./sentry-tasks.ts";

const key = process.env.OPENROUTER_API_KEY?.trim();
const dir = process.argv[2];
if (!key || !dir || process.argv.length !== 3) throw Error("Set OPENROUTER_API_KEY and supply a new output directory");
mkdirSync(dir, { mode: 0o700 });
const save = (file, row) => appendFileSync(join(dir, file + ".jsonl"), JSON.stringify(row) + "\n", { mode: 0o600 });
const options = museOptions(2048);
const provider = { ...options.provider, only: ["meta"] };
save("sentry", { model: muse, transport: "openrouter", experiment: "sentry", options: { ...options, provider }, trials: sentryTrials.length });
let next = 0;
for (const task of sentryTrials) {
  const start = performance.now();
  const { chat, routes } = museSession(async payload => {
    for (let attempt = 0; ; attempt++) {
      await sleep(Math.max(0, next - performance.now()));
      next = performance.now() + 3200;
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(120_000),
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
        body: JSON.stringify({ ...payload, provider }),
      });
      if (res.ok) return res.json();
      const wait = Number(res.headers.get("retry-after") ?? 30 * (attempt + 1));
      const retry = res.status === 429 && attempt < 2 && Number.isFinite(wait) && wait >= 0 && wait <= 90;
      save("transport", { id: task.id, mode: task.mode, status: res.status, attempt, retrySeconds: retry ? wait : null });
      if (!retry) throw Error("OpenRouter HTTP " + res.status);
      await sleep(wait * 1000);
    }
  }, 2048);
  const inputs = [];
  const result = await evaluate(task, chat, sentryFixture(task), (_, name, args) => inputs.push({ name, args }));
  save("sentry", { ...result, inputs, routes, elapsedMs: Math.round(performance.now() - start) });
  console.log(result.id, result.mode, result.stop, result.solved, result.total);
}
