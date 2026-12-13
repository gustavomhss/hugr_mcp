import { expect, it } from "vitest";
import { qualifiedTools } from "../../src/qualified.js";
import { operatorView } from "./operator-view.js";
import { runScenario, scenarios } from "./pagerduty-rest.js";

it.each([
  ["fixed", 3, "time:600", { windowSeconds: 600 }],
  ["resolution", 3, "until_resolved", { strategy: "time" }],
  ["shared", 3, "strategy_only", { strategy: "content_based" }],
  ["empty", 2, "absent", { state: "absent" }],
  ["unknown", 2, "list_incomplete", { reason: "coverage_unknown" }],
  ["paged", 3, "multiple_settings", { settingIds: ["T1", "T2"] }],
] as const)("delivers %s through the SDK in one invocation", async (scenario, count, answer, evidence) => {
  const { result, display, reads } = await runScenario(scenarios[scenario]!);
  expect(reads).toBe(count);
  expect(display).toMatchObject({ status: "supported", answer });
  expect(result.structuredContent?.evidence).toMatchObject(evidence);
  expect(result.content).toEqual([{ type: "text", text: JSON.stringify(result.structuredContent) }]);
  expect(JSON.stringify(result)).not.toContain("private");
  expect(qualifiedTools.some(t => t.descriptor.name === "inspect_grouping")).toBe(false);
  if (scenario === "shared") expect(display).toMatchObject({ strategy: "content_based" });
  if (scenario !== "fixed") expect(result.structuredContent?.evidence).not.toHaveProperty("windowSeconds");
});

it("withholds a fabricated zero-second window for an until-resolution setting", async () => {
  const { result } = await runScenario(scenarios.resolution!);
  const args = { serviceName: "Checkout" };
  const view = operatorView({ name: "inspect_grouping", args });
  result.structuredContent!.answer = "time:0";
  view.capture(result, "inspect_grouping", args);
  expect(view.current()).toEqual({ status: "withheld", answer: null });
});

it("withholds a zero-second fixed answer even if the number agrees with the text", () => {
  const args = { serviceName: "Checkout" };
  const view = operatorView({ name: "inspect_grouping", args });
  view.capture({ content: [], structuredContent: { answer: "time:0", evidence: {
    state: "configured", serviceId: "S1", settingId: "T1", strategy: "time", windowSeconds: 0,
  } } }, "inspect_grouping", args);
  expect(view.current()).toEqual({ status: "withheld", answer: null });
});
