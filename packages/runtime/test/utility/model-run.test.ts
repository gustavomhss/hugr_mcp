import { expect, it } from "vitest";
import { evaluate } from "./model-run.js";
import { trials } from "./model-tasks.js";
import { target } from "./check-cases.js";

const call = (name: string, args: Record<string, unknown>) => ({ function: { name, arguments: args } });
const reply = (content: string, ...tool_calls: ReturnType<typeof call>[]) => ({
  message: { role: "assistant", content, tool_calls }, prompt_eval_count: 17, eval_count: 3, done: true, done_reason: "stop",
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
  await expect(evaluate(first, async () => ({ ...reply("time:300"), eval_count: undefined }))).rejects.toThrow();
  expect(await evaluate(first, async () => ({ ...reply("time:300"), done_reason: "length" })))
    .toMatchObject({ stop: "length", solved: false, total: 20 });
});
