import { expect, it } from "vitest";
import { evaluate } from "./model-run.js";
import { workflows, workflowFixture, workflowOrder } from "./workflows.js";

const call = (name: string, args: object) => ({ function: { name, arguments: args } });
const reply = (tool_calls: ReturnType<typeof call>[], content = "") => ({
  done: true, done_reason: "stop", prompt_eval_count: 10, eval_count: 5,
  message: { role: "assistant", content, tool_calls },
});

it.each(workflows)("exercises the frozen reads for $id ($mode)", async task => {
  const setup = workflowFixture(task);
  const grouping = task.reads[0]!.path === "/services";
  const individual = task.mode === "single";
  const deploymentId = task.id;
  const alias = "store.invalid";
  const script = !individual ? [[grouping ? call("inspect_grouping", { serviceName: task.id })
    : call(task.mode === "batch" ? "read_deployment_bundle" : "inspect_checks", { deploymentId, alias })]]
    : grouping ? [[call("find_service", { name: task.id })],
      [call("list_settings", { serviceId: task.reads[1]!.query!["service_ids[]"] })],
      [call("setting_detail", { settingId: task.reads[2]?.path.split("/").at(-1) })]].slice(0, task.reads.length)
      : [[call("get_checks", { deploymentId }), call("get_alias", { alias }), call("get_deployment", { deploymentId })]];
  const row = await evaluate(task, async ({ messages }) => {
    const next = script.shift();
    if (next) return reply(next);
    const result = JSON.parse((messages.at(-1) as { content: string }).content);
    if (task.mode === "composite") expect(result.answer).toBe(task.expected);
    if (task.mode === "batch") expect(result.answer).toBeNull();
    // Keep the simulated model deliberately wrong. Coverage alone cannot earn a pass.
    return reply([], "wrong");
  }, setup);
  expect(row.complete).toBe(true);
  expect(row.solved).toBe(false);
  expect(row.coverage.reads).toBe(task.reads.length);
  expect(row.calls).toHaveLength(individual ? task.reads.length : 1);
  expect(row.usage).toHaveLength(individual && grouping ? task.reads.length + 1 : 2);
});

it("uses identical evidence and prompts across the catalog conditions", () => {
  const ids = new Set(workflows.map(t => t.id));
  expect(ids.size).toBe(8);
  for (const id of ids) {
    const rows = workflows.filter(t => t.id === id);
    expect(new Set(rows.map(t => t.question)).size).toBe(1);
    expect(new Set(rows.map(t => t.reads)).size).toBe(1);
    expect(new Set(rows.map(t => t.expected)).size).toBe(1);
    const modes = rows.map(t => t.mode).sort();
    expect(modes).toEqual(rows[0]!.reads[0]!.path === "/services"
      ? ["composite", "single"] : ["batch", "composite", "single"]);
  }
});

it("rotates all five passes without changing a question, answer or reader", () => {
  expect(workflowOrder(1)).toEqual(workflows);
  const passes = [1, 2, 3, 4, 5].map(workflowOrder);
  for (const pass of passes) {
    expect(pass).toHaveLength(workflows.length);
    expect(new Set(pass)).toEqual(new Set(workflows));
  }
  for (const { id } of workflows) {
    const first = passes.map(pass => pass.find(row => row.id === id)!.mode);
    expect(new Set(first)).toEqual(new Set(workflows.filter(t => t.id === id).map(t => t.mode)));
  }
  expect(() => workflowOrder(6)).toThrow();
});
