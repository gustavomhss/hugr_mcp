import { expect, it } from "vitest";
import { holdout } from "./holdout.js";
import { evaluate } from "./model-run.js";
import { operatorView } from "./operator-view.js";
import { workflowFixture, workflows } from "./workflows.js";

const policy = { projectId: "store", branch: "main", required: ["tests"] };

it("keeps unseen questions separate and compares the same reads on every path", () => {
  const ids = new Set(holdout.map(t => t.id));
  expect(ids.size).toBe(12);
  expect(holdout).toHaveLength(30);
  expect(workflows.some(t => ids.has(t.id))).toBe(false);
  for (const id of ids) {
    const cases = holdout.filter(t => t.id === id);
    const first = cases[0]!;
    const grouping = first.reads[0]!.path === "/services";
    expect(cases.map(t => t.mode).sort()).toEqual(grouping ? ["composite", "single"] : ["batch", "composite", "single"]);
    for (const t of cases) {
      expect(t.question).toBe(first.question);
      expect(t.expected).toBe(first.expected);
      expect(t.reads).toEqual(first.reads);
    }
  }
});

it.each(holdout.filter(t => t.mode !== "single"))("shows the supported result for $id ($mode) through MCP", async t => {
  const request = t.reads[0]!.path === "/services"
    ? { name: "inspect_grouping" as const, args: { serviceName: t.id } }
    : { name: t.mode === "batch" ? "read_deployment_bundle" as const : "inspect_checks" as const,
        args: { deploymentId: t.id, alias: "api.invalid" }, policy };
  const view = operatorView(request);
  const setup = workflowFixture(t);
  const row = await evaluate({ ...t, expected: "not sent" }, async ({ messages }) => ({
    done: true, done_reason: "stop", prompt_eval_count: 10, eval_count: 5,
    message: messages.length === 2
      ? { role: "assistant", content: "", tool_calls: [{ function: { name: request.name, arguments: request.args } }] }
      : { role: "assistant", content: "unrelated" },
  }), setup, view.capture);
  expect(row.solved).toBe(false);
  expect(row.complete).toBe(true);
  expect(row.calls).toHaveLength(1);
  expect(row.coverage.reads).toBe(t.reads.length);
  expect(view.current()).toMatchObject({ status: "supported", answer: t.expected });
  if (t.expected === "list_incomplete") expect(view.current()).toMatchObject({ reason: "coverage_unknown" });
});

const request = { name: "inspect_grouping" as const, args: { serviceName: "Example" } };
it.each([
  { state: "multiple_settings", serviceId: "s", settingIds: ["a"] },
  { state: "multiple_settings", serviceId: "s", settingIds: ["a", "a"] },
  { state: "service_ambiguous", serviceId: "injected" },
  { state: "list_incomplete", serviceId: "s", settingIds: [], reason: "unrecognized" },
  { state: "detail_mismatch", serviceId: "s" },
  { state: "reference_mismatch", serviceId: "" },
])("withholds malformed grouping explanations ($state)", evidence => {
  const view = operatorView(request);
  view.capture({ content: [], structuredContent: { answer: null, evidence } }, request.name, request.args);
  expect(view.current()).toEqual({ status: "withheld", answer: null });
});

it("rejects an absence claim attached to incomplete observations", () => {
  const view = operatorView(request);
  view.capture({ content: [], structuredContent: { answer: "absent", evidence: {
    state: "list_incomplete", serviceId: "s", reason: "coverage_unknown", settingIds: [],
  } } }, request.name, request.args);
  expect(view.current()).toEqual({ status: "withheld", answer: null });
});
