import { expect, it } from "vitest";
import { evaluate } from "./model-run.js";
import { sentryFixture, sentryTrials } from "./sentry-tasks.js";

const reply = (content: string, name?: string, args?: object) => ({
  prompt_eval_count: 20, eval_count: 5, done: true, done_reason: "stop",
  message: { role: "assistant", content, tool_calls: name ? [{ function: { name, arguments: args } }] : [] },
});

it.each(sentryTrials)("checks $id via $mode with the complete source history", async task => {
  const setup = sentryFixture(task);
  const { eventIds } = task.reads[0]!.result as { eventIds: string[] };
  const args = { issueId: "60", sampleSize: eventIds.length };
  let turn = 0;
  const result = await evaluate(task, async ({ messages }) => {
    expect(JSON.stringify(messages)).not.toContain("private-fixture");
    if (!turn++) return reply("", setup.tools[0]!.descriptor.name, args);
    if (task.mode === "single" && turn <= task.reads.length - 1) return reply("", "read_event", { position: turn - 1 });
    return reply(task.expected);
  }, setup);
  expect(result.solved).toBe(true);
  expect(result.coverage).toEqual({ distinct: task.reads.length, reads: task.reads.length, required: task.reads.length });
  expect(result.total).toBe(turn * 25);
});

it("keeps the same task and grouped schema, and preserves all evidence across presentations", async () => {
  const signal = new AbortController().signal;
  const ids = new Set(sentryTrials.map(t => t.id));
  expect(ids.size).toBe(6);
  for (const id of ids) {
    const group = sentryTrials.filter(t => t.id === id);
    expect(group.map(t => t.mode).sort()).toEqual(["batch", "composite", "single"]);
    const [first] = group;
    const args = { issueId: "60", sampleSize: (first!.reads[0]!.result as {eventIds:string[]}).eventIds.length };
    for (const t of group) {
      expect(t.question).toBe(first!.question);
      expect(t.question).not.toContain(t.expected);
      expect(t.reads).toStrictEqual(first!.reads);
    }
    const tool = (mode: string) => sentryFixture(group.find(t => t.mode === mode)!).tools[0]!;
    const batch = tool("batch"), split = tool("composite");
    expect(batch.descriptor).toEqual(split.descriptor);
    const raw = await batch.invoke(args, signal), computed = await split.invoke(args, signal);
    expect(computed.content).toEqual([{ type: "text", text: first!.expected }]);
    expect(raw.content).toEqual([{ type: "text", text: JSON.stringify(computed.structuredContent) }]);
  }
});

it.each(sentryTrials)("does not credit a guess or accept cross-scope input for $id via $mode", async task => {
  const setup = sentryFixture(task);
  const signal = new AbortController().signal;
  for (const tool of setup.tools.slice(0, -1)) {
    const args = tool.descriptor.name === "read_event" ? { position: 1 } : { issueId: "61", sampleSize: 1 };
    expect((await tool.invoke(args, signal)).isError).toBe(true);
  }
  expect(setup.coverage().reads).toBe(0);
  expect(await evaluate(task, async () => reply(task.expected), setup)).toMatchObject({
    matches: true, complete: false, solved: false,
  });
});
