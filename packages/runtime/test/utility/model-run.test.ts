import { expect, it } from "vitest";
import { evaluate } from "./model-run.js";
import { cases, pairedFixture } from "./paired.js";
import { trials } from "./model-tasks.js";
import { target } from "./check-cases.js";

const call = (name: string, args: Record<string, unknown>) => ({ function: { name, arguments: args } });
const reply = (content: string, ...tool_calls: ReturnType<typeof call>[]) => ({
  message: { role: "assistant", content, tool_calls }, prompt_eval_count: 17, prompt_eval_cached_count: 11, eval_count: 3, done: true, done_reason: "stop",
});
const lookup = call("find_service", { name: "Checkout" });
const list = call("list_settings", { serviceId: "s1" });
const detail = call("setting_detail", { settingId: "t1" });
const { deploymentId, alias } = target;

it.each(trials)("resolves $id via $mode using the real in-memory MCP server", async t => {
  const grouping = "query" in t.reads[0]!;
  const calls = grouping
    ? t.mode === "single" ? [lookup, list, detail].slice(0, t.reads.length)
      : [call("inspect_grouping", { serviceName: "Checkout" })]
    : t.mode === "single" ? [call("get_checks", { deploymentId }), call("get_alias", { alias }),
        call("get_deployment", { deploymentId })]
      : t.mode === "batch" ? [call("read_deployment_bundle", { deploymentId, alias })] : [call("inspect_checks", target)];
  const script = [...calls.map(c => reply("", c)), reply(t.expected)];
  const row = await evaluate(t, async ({ messages, tools }) => {
    expect(messages[1]).toEqual({ role: "user", content: t.question });
    expect(tools.length).toBeGreaterThan(1);
    return script.shift();
  });
  expect(row.solved).toBe(true);
  expect(row.coverage).toEqual({ reads: t.reads.length, distinct: t.reads.length, required: t.reads.length });
  expect(row.calls).toHaveLength(calls.length);
  expect(row.total).toBe(20 * (calls.length + 1));
  expect(row.input).toBe(17 * (calls.length + 1));
  expect(row.output).toBe(3 * (calls.length + 1));
  expect(row.usage.every(turn => turn.cached === 11)).toBe(true);
});

const first = trials[0]!;
it("does not reward a correct guess or IDs invented within the same response", async () => {
  expect(await evaluate(first, async () => reply("time:300"))).toMatchObject({ matches: true, solved: false });
  const script = [reply("", lookup, list, detail), reply("time:300")];
  expect(await evaluate(first, async () => script.shift())).toMatchObject({ matches: true, solved: false });
});

it("keeps missing evidence distinct from an empty result and counts bad calls", async () => {
  const t = trials.find(t => t.id === "timeout" && t.mode === "single")!;
  const script = [reply("", call("missing", {})), reply("", lookup), reply("", list), reply("absent")];
  const row = await evaluate(t, async () => script.shift());
  expect(row).toMatchObject({ complete: true, matches: false, solved: false, total: 80 });
  expect(row.calls.map(c => c.error)).toEqual(["unknown_tool", null, "timeout"]);
});

it("stops runaway calls and charges the final generation", async () => {
  const row = await evaluate(first, async () => reply("", lookup));
  expect(row).toMatchObject({ stop: "call_limit", solved: false, total: 120 });
  expect(row.calls).toHaveLength(5);
});

it("rejects missing usage and retains a truncated response as a failure", async () => {
  await expect(evaluate(first, async () => ({ ...reply("absent"), prompt_eval_cached_count: 18 }))).rejects.toThrow();
  await expect(evaluate(first, async () => ({ ...reply("time:300"), eval_count: undefined }))).rejects.toThrow();
  expect(await evaluate(first, async () => ({ ...reply("time:300"), done_reason: "length" })))
    .toMatchObject({ stop: "length", solved: false, total: 20 });
});

it("keeps an interrupted round as a failure with unknown total usage", async () => {
  let index = 0;
  const result = await evaluate(first, async () => {
    if (index++ === 0) return reply("", lookup);
    throw new DOMException("inference interrupted", "TimeoutError");
  });
  expect(result).toMatchObject({ stop: "timeout", matches: false, solved: false, input: null, output: null, total: null });
  expect(result.usage).toEqual([{ input: 17, output: 3, cached: 11 }]);
  expect(result.calls).toHaveLength(1);
  await expect(evaluate(first, async () => { throw Error("transport error"); })).rejects.toThrow("transport error");
});

it("exposes a safe field correction and preserves a report when the model contradicts it", async () => {
  const task = cases.find(t => t.id === "failing_live")!;
  const script = [reply("", call("inspect_checks", { deploymentId })),
    reply("", call("inspect_checks", { deploymentId, alias })), reply("PASS/selected")];
  const reports: unknown[] = [];
  const row = await evaluate(task, async ({ messages }) => {
    if (messages.length === 4) {
      expect(messages[3]).toMatchObject({ role: "tool", content: JSON.stringify({
        error: "invalid_arguments", fields: [{ field: "alias", problem: "missing" }],
      }) });
    }
    return script.shift();
  }, pairedFixture(task, "revised"), result => reports.push(result.structuredContent?.answer));
  expect(reports).toEqual([undefined, "BLOCK/selected"]);
  expect(row).toMatchObject({ complete: true, solved: false, total: 60, coverage: { reads: 3 } });
  expect(row.calls.map(c => c.error)).toEqual(["invalid_arguments", null]);
});

it("distinguishes the original batch exception from a returned partial result", async () => {
  const task = cases.find(t => t.id === "batch_failure")!;
  for (const arm of ["original", "revised"]) {
    const script = [reply("", call("read_deployment_bundle", { deploymentId, alias })), reply("unknown")];
    const row = await evaluate(task, async () => script.shift(), pairedFixture(task, arm));
    expect(row.complete).toBe(true);
    expect(row.calls[0]?.error).toBe(arm === "original" ? "timeout" : null);
    expect(row.solved).toBe(false);
  }
});
