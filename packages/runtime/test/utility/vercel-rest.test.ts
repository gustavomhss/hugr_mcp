import { expect, it } from "vitest";
import { qualifiedTools } from "../../src/qualified.js";
import { restDeploymentPilot } from "./delivery.js";
import { operatorView } from "./operator-view.js";
import { replay } from "./replay.js";
import { args, cases, policy, replayRuns } from "./vercel-rest.js";

it.each([
  ["assigned", "PASS/selected"], ["staged", "PASS/other"], ["sameName", "UNKNOWN/selected"],
  ["retry", "UNKNOWN/selected"], ["extraBlocker", "BLOCK/selected"], ["split", "UNKNOWN/unavailable"],
  ["redirect", "UNKNOWN/unavailable"], ["aliasTimeout", "BLOCK/unavailable"],
  ["checksTimeout", "UNKNOWN/selected"], ["wrongProject", "UNKNOWN/unavailable"],
] as const)("validates both SDK results independently for %s", async (key, answer) => {
  const composite = await replayRuns(cases[key], "composite");
  const batch = await replayRuns(cases[key], "batch");
  for (const result of [composite, batch]) {
    expect(result.reads).toBe(key === "wrongProject" ? 1 : 3);
    expect(result.display).toMatchObject({ status: "supported", answer });
    expect(JSON.stringify(result.result)).not.toContain("private");
    expect(result.result.content).toEqual([{ type: "text", text: JSON.stringify(result.result.structuredContent) }]);
  }
  if (key === "sameName") expect(composite.display).toMatchObject({
    assessment: { missing: ["chk_tests"], multipleRuns: [] },
  });
  if (key === "retry") expect(composite.display).toMatchObject({
    assessment: { missing: [], multipleRuns: ["chk_tests"] },
  });
  if (key === "extraBlocker") expect(composite.display).toMatchObject({
    assessment: { blocked: ["chk_lint"], passed: ["chk_tests"] },
  });
  expect(composite.result.structuredContent?.answer).toBe(answer);
  expect(batch.result.structuredContent?.answer).toBeNull();
  expect(composite.result.structuredContent?.evidence).toEqual(batch.result.structuredContent?.evidence);
  expect(composite.display).toEqual(batch.display);
});

it("refuses forged success and preserves host policy outside the model arguments", async () => {
  const name = "inspect_deployment_runs";
  const { result } = await replayRuns(cases.sameName, "composite");
  result.structuredContent!.answer = "PASS/selected";
  const view = operatorView({ name, policy, args });
  view.capture(result, name, args);
  expect(view.current()).toEqual({ status: "withheld", answer: null });
  const source = replay([]);
  for (const mode of ["batch", "composite"] as const) {
    const tool = restDeploymentPilot(source, policy, mode);
    expect(qualifiedTools.some(t => t.descriptor.name === tool.descriptor.name)).toBe(false);
    expect(tool.descriptor.inputSchema.required).toEqual(["deploymentId"]);
    const out = await tool.invoke({ ...args, requiredCheckIds: ["unrelated"] }, new AbortController().signal);
    expect(out.isError).toBe(true);
  }
  expect(source.verify()).toBe(0);
});
