import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { compareSentry } from "./compare-sentry.js";

const path = new URL("../../../../evidence/agent-utility/models/sentry.jsonl", import.meta.url);
const rows = readFileSync(path, "utf8").trim().split("\n").map(line => JSON.parse(line));

it("replays every recorded input and accounts for all successful and failed turns", async () => {
  const report = await compareSentry(rows);
  const attempts = rows.slice(1);
  expect(attempts).toHaveLength(18);
  for (const mode of ["single", "batch", "composite"] as const) {
    const tasks = attempts.filter(t => t.mode === mode);
    const tokens = tasks.flatMap(t => t.usage).reduce((s, u) => s + u.input + u.output, 0);
    expect(report[mode].total).toBe(tokens);
    expect(report[mode].attempts).toBe(6);
    expect(report[mode].solved).toBe(tasks.filter(t => t.solved).length);
  }
  expect(report.misses.length).toBe(attempts.filter(t => !t.solved).length);
  console.info("HUGR_SENTRY_MODEL", JSON.stringify(report));
});

it("rejects partial, duplicated, repriced and fabricated receipts", async () => {
  for (const mutate of [
    () => rows.slice(0, -1),
    () => [rows[0], rows[1], ...rows.slice(1, -1)],
    ...[
      (r: typeof rows) => r[0].options.max_tokens++,
      (r: typeof rows) => r[1].routes[0].provider = "other",
      (r: typeof rows) => r[1].routes[0].cost = 1,
      (r: typeof rows) => r[1].inputs[0].args.issueId = "61",
      (r: typeof rows) => r[1].calls[0].turn++,
      (r: typeof rows) => r[1].coverage.reads++,
      (r: typeof rows) => r[1].total++,
      (r: typeof rows) => r[1].usage[0].input++,
      (r: typeof rows) => r[1].usage[0].cached = r[1].usage[0].input + 1,
      (r: typeof rows) => r[1].answer = "guessed",
      (r: typeof rows) => r[1].solved = !r[1].solved,
    ].map(change => () => { const copy = structuredClone(rows); change(copy); return copy; }),
  ]) await expect(compareSentry(mutate())).rejects.toThrow();
});
