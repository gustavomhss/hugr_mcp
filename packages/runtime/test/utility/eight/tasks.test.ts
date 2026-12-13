import { expect, it } from "vitest";
import { compareTrials } from "../compare-trials.js";
import { evaluate } from "../model-run.js";
import { muse, museOptions } from "../muse.js";
import { pilots, setup, trials } from "./tasks.js";

const signal = new AbortController().signal;
it("pairs two new cases per distinct pilot without giving the answer to the model", () => {
  expect(new Set(pilots.map(p => p.id)).size).toBe(8);
  expect(trials).toHaveLength(48);
  expect(new Set(trials.map(t => t.id)).size).toBe(16);
  for (const pilot of pilots) {
    expect(pilot.cases).toHaveLength(2);
    expect(pilot.cases[0]!.expected).not.toEqual(pilot.cases[1]!.expected);
    for (const c of pilot.cases) {
      const group = trials.filter(t => t.id === pilot.id + "/" + c.name);
      expect(group.map(t => t.mode).sort()).toEqual(["batch", "composite", "single"]);
      expect(new Set(group.map(t => t.question)).size).toBe(1);
      expect(group[0]!.question).not.toContain(c.expected);
      expect(c.reads.length).toBeGreaterThanOrEqual(2);
      expect(c.reads.length).toBeLessThanOrEqual(5);
      expect(JSON.stringify(c.reads)).not.toContain("private-fixture");
      expect(JSON.parse(JSON.stringify(c.reads))).toStrictEqual(c.reads);
    }
  }
});

it.each(trials.filter(t => t.mode === "batch"))("keeps the batch and computed evidence identical for $id", async task => {
  const batch = setup(task);
  const composite = setup({ ...task, mode: "composite" });
  expect(batch.tools.map(t => t.descriptor)).toEqual(composite.tools.map(t => t.descriptor));
  for (const arm of [batch, composite]) {
    const error = await arm.tools[0]!.invoke({ answer: task.expected }, signal);
    expect(error.isError).toBe(true);
    expect(arm.coverage().reads).toBe(0);
  }
  const raw = await batch.tools[0]!.invoke({}, signal);
  const result = await composite.tools[0]!.invoke({}, signal);
  expect(result.content).toEqual([{ type: "text", text: task.expected }]);
  expect(raw.content).toEqual([{ type: "text", text: JSON.stringify(result.structuredContent) }]);
  for (const arm of [batch, composite]) {
    expect(arm.coverage()).toEqual({ reads: task.reads.length, distinct: task.reads.length, required: task.reads.length });
  }
});

it.each(trials.filter(t => t.mode === "single"))("prevents incomplete coverage and counts repeated reads for $id", async task => {
  const arm = setup(task);
  const source = arm.tools[0]!;
  for (const position of [0, task.reads.length + 1, 1.5]) {
    expect((await source.invoke({ position }, signal)).isError).toBe(true);
  }
  for (let i = 0; i < 2; ++i) {
    const result = await source.invoke({ position: 1 }, signal);
    expect(result.content).toEqual([{ type: "text", text: JSON.stringify(task.reads[0]!.result) }]);
  }
  expect(arm.coverage()).toMatchObject({ reads: 2, distinct: 1 });
  const guess = await evaluate(task, async () => ({ done: true, done_reason: "stop", prompt_eval_count: 1,
    eval_count: 1, message: { role: "assistant", content: task.expected } }), arm);
  expect(guess).toMatchObject({ matches: true, complete: false, solved: false });
});

// Deterministic client responses exercise the offline verifier in CI.
// No network, hosted measurements or assertions about real model skill.
it("replays parallel source calls, rejects tampering and charges every turn", async () => {
  const options = museOptions(2048);
  const header = { model: muse, transport: "openrouter", experiment: "eight", trials: trials.length,
    options: { ...options, provider: { ...options.provider, only: ["meta"] } } };
  const rows = [];
  for (const task of trials) {
    const arm = setup(task);
    const name = arm.tools[0]!.descriptor.name;
    const args = task.mode === "single" ? task.reads.map((_, i) => ({ position: i + 1 })) : [{}];
    const inputs = args.map(item => ({ name, args: item }));
    const result = await evaluate(task, async ({ messages }) => ({
      done: true, done_reason: "stop", prompt_eval_count: 10, eval_count: 5,
      message: messages.length === 2 ? { role: "assistant", content: "",
        tool_calls: inputs.map(call => ({ function: { name, arguments: call.args } })) }
        : { role: "assistant", content: task.expected },
    }), arm);
    const routes = result.usage.map(() => ({ provider: "Meta", model: muse, cost: 0, reasoningTokens: 1 }));
    rows.push({ ...result, inputs, routes, elapsedMs: 0 });
  }
  const check = (items: unknown[]) => compareTrials([header, ...items], "eight", trials, setup);
  const report = await check(rows);
  for (const mode of ["single", "batch", "composite"] as const) {
    expect(report[mode]).toMatchObject({ solved: 16, complete: 16, turns: 32, reads: 36, total: 480 });
  }
  expect(report.single.calls).toBe(36);
  expect(report.batch.calls).toBe(16);
  expect(report.composite.calls).toBe(16);
  await expect(check(rows.slice(1))).rejects.toThrow();
  const first = rows[0]!;
  await expect(check([{ ...first, total: 1 }, ...rows.slice(1)])).rejects.toThrow();
  first.inputs[0]!.args = { position: 2 };
  await expect(check(rows)).rejects.toThrow();
});
