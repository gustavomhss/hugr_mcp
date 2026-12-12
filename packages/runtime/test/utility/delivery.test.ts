import { expect, it } from "vitest";
import { deploymentPilot, groupingPilot } from "./delivery.js";
import { checkReads, target } from "./check-cases.js";
import { cases, pairedFixture, pairs } from "./paired.js";
import { deliver } from "./operator.js";
import { trials } from "./model-tasks.js";
import { groupingReads } from "./grouping.js";
import { ReadFailure, replay } from "./replay.js";
import { qualifiedTools } from "../../src/qualified.js";

const signal = new AbortController().signal;
const { projectId, branch, required, deploymentId, alias } = target;
const policy = { projectId, branch, required };
const args = { deploymentId, alias };

it.each([...trials, ...cases].filter(t => t.mode === "composite"))("delivers $id over MCP, independently of the key", async t => {
  const result = await deliver({ ...t, expected: "unrelated", id: "changed" });
  expect(result.report.answer).toEqual(t.expected);
  expect(result.coverage).toEqual({ reads: t.reads.length, distinct: t.reads.length, required: t.reads.length });
  expect(qualifiedTools.some(tool => tool.descriptor.name === result.name)).toBe(false);
});

it("keeps the original and revised catalogs paired and includes the same distractor", () => {
  expect(pairs).toHaveLength(16);
  for (const { task, arm } of pairs) {
    const { tools } = pairedFixture(task, arm);
    expect(tools).toHaveLength(2);
    expect(tools[1]!.descriptor.name).toBe("lookup_invoice");
    expect(tools.map(t => t.descriptor.name)).toEqual(pairedFixture(task, "original").tools.map(t => t.descriptor.name));
  }
});

it.each([
  [{ deploymentId }, "alias", "missing"],
  [{ ...args, alias: ["private"] }, "alias", "wrong_type"],
  [{ ...args, alias: "private..invalid" }, "alias", "invalid_format"],
  [{ ...args, deploymentId: "private/other" }, "deploymentId", "invalid_format"],
  [{ ...args, privateField: "private" }, null, "unexpected_field"],
  [{ ...args, projectId: "private" }, null, "unexpected_field"],
] as const)("rejects bad inputs without echoing names or values (%#)", async (raw, field, problem) => {
  const source = replay([]);
  const tool = deploymentPilot(source, policy, "composite");
  expect(tool.descriptor.inputSchema.required).toEqual(["deploymentId", "alias"]);
  const result = await tool.invoke(raw, signal);
  expect(result.isError).toBe(true);
  expect(result.content).toEqual([{ type: "text", text: JSON.stringify({
    error: "invalid_arguments", fields: [{ field, problem }],
  }) }]);
  expect(source.verify()).toBe(0);
});

it("requires an explicit policy and isolates it from caller mutation", async () => {
  const source = replay(checkReads("succeeded"));
  expect(() => deploymentPilot(source, {}, "composite")).toThrow();
  const copy = structuredClone(policy);
  const tool = deploymentPilot(source, copy, "composite");
  copy.required.push("lint");
  const r = await tool.invoke(args, signal);
  expect(r.structuredContent?.answer).toBe("PASS/other");
  expect(source.verify()).toBe(3);
});

it.each(["batch", "composite"] as const)("stops on an out-of-scope deployment in %s", async mode => {
  const [d] = checkReads("succeeded");
  const source = replay([{ ...d!, result: { ...d!.result as object, projectId: "outside" } }]);
  const r = await deploymentPilot(source, policy, mode).invoke(args, signal);
  expect(r.structuredContent?.answer).toBeNull();
  expect(JSON.stringify(r)).not.toContain("outside");
  expect(JSON.stringify(r)).toContain("identity_mismatch");
  expect(source.verify()).toBe(1);
});

it.each(["batch", "composite"] as const)("preserves passed checks on a failed alias in %s without claiming PASS", async mode => {
  const reads = checkReads("succeeded");
  reads[2]!.result = new ReadFailure("timeout");
  const source = replay(reads);
  const r = await deploymentPilot(source, policy, mode).invoke(args, signal);
  expect(r.structuredContent).toMatchObject({ answer: null, evidence: mode === "batch"
    ? { deployment: { state: "observed" }, checks: { state: "observed", value: reads[1]!.result }, alias: { state: "timeout" } }
    : { passed: ["tests"], routing: "timeout", verdict: "UNKNOWN" } });
  expect(source.verify()).toBe(3);
});

it("preserves routing when checks fail, strips unknown fields and propagates cancellation", async () => {
  const reads = checkReads("failed");
  reads[1]!.result = new ReadFailure("unavailable");
  reads[2]!.result = { ...reads[2]!.result as object, extra: "private" };
  const source = replay(reads);
  const tool = deploymentPilot(source, policy, "batch");
  await expect(tool.invoke(args, AbortSignal.abort())).rejects.toThrow();
  const r = await tool.invoke(args, signal);
  expect(r.structuredContent).toMatchObject({ answer: null, evidence: {
    checks: { state: "unavailable" }, alias: { state: "observed", value: { deploymentId: "d0" } },
  } });
  expect(JSON.stringify(r)).not.toContain("private");
  expect(source.verify()).toBe(3);
});

it("drops the wrong alias identity while retaining check evidence", async () => {
  const reads = checkReads("failed");
  reads[2]!.result = { ...reads[2]!.result as object, alias: "private.invalid" };
  const source = replay(reads);
  const r = await deploymentPilot(source, policy, "batch").invoke(args, signal);
  expect(r.structuredContent).toMatchObject({ evidence: {
    checks: { state: "observed" }, alias: { state: "identity_mismatch" },
  } });
  expect(JSON.stringify(r)).not.toContain("private");
  expect(source.verify()).toBe(3);
});

it.each(["time", "intelligent"])("does not invent a window for %s", async type => {
  const reads = groupingReads("configured").filter(r => r.path !== "/services/s1");
  const ref = { id: "t1", service: { id: "s1" }, type };
  reads[1]!.result = { alert_grouping_settings: [ref], more: false };
  reads[2]!.result = { alert_grouping_setting: { ...ref, config: { time_window: type === "time" ? null : 60 } } };
  const source = replay(reads);
  const r = await groupingPilot(source).invoke({ serviceName: "Checkout" }, signal);
  expect(r.structuredContent).toMatchObject({ answer: null, evidence: { state: "configured" } });
  expect(source.verify()).toBe(3);
});

it.each(cases.filter(t => t.mode === "batch"))("keeps the synthetic comparison batch $id unscored", async t => {
  const { name, report, coverage } = await deliver(t);
  expect(qualifiedTools.some(tool => tool.descriptor.name === name)).toBe(false);
  expect(report).toMatchObject({ answer: null, evidence: {
    deployment: { state: "observed", value: t.reads[0]!.result },
    checks: { state: "observed", value: t.reads[1]!.result },
    alias: { state: "timeout" },
  } });
  expect(coverage).toEqual({ reads: 3, distinct: 3, required: 3 });
});

it("returns partial observations for malformed checks, without raw payloads", async () => {
  const reads = checkReads("succeeded");
  reads[1]!.result = { complete: "unknown", checks: ["private"] };
  const source = replay(reads);
  const result = await deploymentPilot(source, policy, "batch").invoke(args, signal);
  expect(result.structuredContent).toMatchObject({ answer: null, evidence: {
    deployment: { state: "observed" }, checks: { state: "malformed" }, alias: { state: "observed" },
  } });
  expect(JSON.stringify(result)).not.toContain("private");
  expect(source.verify()).toBe(3);
});
