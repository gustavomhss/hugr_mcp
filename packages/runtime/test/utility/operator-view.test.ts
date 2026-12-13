import { expect, it } from "vitest";
import { deploymentPilot } from "./delivery.js";
import { checkReads, target } from "./check-cases.js";
import { evaluate } from "./model-run.js";
import { deliver, viewFor } from "./operator.js";
import { operatorCases } from "./operator-cases.js";
import { cases, pairedFixture } from "./paired.js";
import { ReadFailure, replay } from "./replay.js";

const name = "read_deployment_bundle";
const { projectId, branch, required } = target;
const policy = { projectId, branch, required };
const withheld = { status: "withheld", answer: null };

it.each([...cases, ...operatorCases])("projects $id over MCP without a prompt key or extra reads", async t => {
  const result = await deliver({ ...t, id: "unrelated", expected: "invalid" }, true);
  expect(result.report).toMatchObject({ status: "supported", answer: t.expected });
  expect(result.coverage).toEqual({ reads: 3, distinct: 3, required: 3 });
});

it.each([
  ["batch_failure", "VERDICT/ROUTE: BLOCK/UNKNOWN", "BLOCK/unavailable"],
  ["batch_missing", "VERDICT/ROUTE: other", "UNKNOWN/unavailable"],
])("keeps the recorded model error separate in %s", async (id, answer, expected) => {
  const t = cases.find(t => t.id === id)!;
  const { args, view } = viewFor(name);
  const script = [
    { content: "", tool_calls: [{ function: { name, arguments: args } }] },
    { content: answer },
  ];
  const raw = await evaluate(t, async () => ({
    done: true, done_reason: "stop", message: { role: "assistant", ...script.shift() },
    prompt_eval_count: 100, eval_count: 10,
  }), pairedFixture(t, "revised"), view.capture);
  expect(raw).toMatchObject({ answer, solved: false, complete: true, total: 220 });
  expect(view.current()).toMatchObject({ answer: expected, stages: { alias: "timeout" } });
});

async function sample(mode: "batch" | "composite" = "batch", status = "succeeded", timeout = false) {
  const records = checkReads(status);
  if (timeout) records[2]!.result = new ReadFailure("timeout");
  const source = replay(records);
  const tool = deploymentPilot(source, policy, mode);
  const call = viewFor(tool.descriptor.name);
  const result = await tool.invoke(call.args, new AbortController().signal);
  expect(source.verify()).toBe(3);
  return { ...call, result };
}

it.each(["batch", "composite"] as const)("prevents PASS for %s when routing is unavailable", async mode => {
  const { view, result, args } = await sample(mode, "succeeded", true);
  view.capture(result, mode === "batch" ? name : "inspect_checks", args);
  expect(view.current()).toMatchObject({
    answer: "UNKNOWN/unavailable", stages: { alias: "timeout" }, assessment: { passed: ["tests"] },
  });
});

it("rejects mismatched arguments, unrelated tools, and model text alone", async () => {
  const { view, result, args } = await sample();
  view.capture(result, "lookup_invoice", args);
  expect(view.current()).toEqual(withheld);
  view.capture(result, name, { ...args, alias: "elsewhere.invalid" });
  expect(view.current()).toEqual(withheld);
  const fresh = viewFor(name).view;
  fresh.capture({ content: [{ type: "text", text: "PASS/other" }] }, name, args);
  expect(fresh.current()).toEqual(withheld);
});

it("withholds conflicting observations and a failed refresh, even with identical verdicts", async () => {
  const { view, result, args } = await sample();
  view.capture(result, name, args);
  expect(view.current().answer).toBe("PASS/other");
  const changed = structuredClone(result);
  const e = changed.structuredContent!.evidence as { alias: { value: { deploymentId: string } } };
  e.alias.value.deploymentId = "another";
  view.capture(changed, name, args);
  expect(view.current()).toEqual(withheld);
  const refresh = viewFor(name).view;
  refresh.capture(result, name, args);
  refresh.capture({ isError: true, content: [] }, name, args);
  expect(refresh.current()).toEqual(withheld);
});

it.each(["deployment", "alias"] as const)("checks %s identity again before displaying the batch", async stage => {
  const { view, result, args } = await sample();
  const e = result.structuredContent!.evidence as Record<string, { value: { projectId: string } }>;
  e[stage]!.value.projectId = "different";
  view.capture(result, name, args);
  expect(view.current()).toEqual(withheld);
});

it("does not copy a composite answer that contradicts the check list", async () => {
  const { view, result, args } = await sample("composite", "failed");
  result.structuredContent!.answer = "PASS/other";
  (result.structuredContent!.evidence as { verdict: string }).verdict = "PASS";
  view.capture(result, "inspect_checks", args);
  expect(view.current()).toEqual(withheld);
});

it("does not report absence from an unavailable detail or a missing grouping window", () => {
  const { view, args } = viewFor("inspect_grouping");
  view.capture({ content: [], structuredContent: { answer: "absent",
    evidence: { state: "detail_unavailable", serviceId: "s1", settingId: "t1", reason: "timeout" } } },
    "inspect_grouping", args);
  expect(view.current()).toEqual(withheld);
  const other = viewFor("inspect_grouping").view;
  other.capture({ content: [], structuredContent: { answer: "time:0",
    evidence: { state: "configured", serviceId: "s1", settingId: "t1", strategy: "time", windowSeconds: null } } },
    "inspect_grouping", args);
  expect(other.current()).toEqual(withheld);
});
