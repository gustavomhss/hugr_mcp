import { expect, it } from "vitest";
import { qualifiedTools } from "../../src/qualified.js";
import { replay } from "./replay.js";
import { incidentArgs, mapping, runTimeline, timelineCases } from "./timeline-cases.js";
import { reviewTimeline, timelinePilot } from "./timeline.js";

it.each([
  ["later", "elevated_hour_after_change"], ["earlier", "elevated_hour_before_change"],
  ["sameHour", "timing_overlaps"], ["skew", "timing_overlaps"], ["concurrent", "multiple_changes"],
  ["trafficOnly", "no_threshold_crossing"], ["noTraffic", "sessions_incomplete"],
  ["noChange", "no_change_in_window"], ["sessionsTimeout", "sessions_incomplete"],
  ["changesTimeout", "incident_incomplete"],
] as const)("delivers the expected temporal observation in %s over both SDK paths", async (key, answer) => {
  const [a, b] = await Promise.all([runTimeline(timelineCases[key], "composite"), runTimeline(timelineCases[key], "batch")]);
  for (const { display, result, reads } of [a, b]) {
    expect(reads).toBe(3);
    expect(display.answer).toBe(answer);
    expect(result.content).toEqual([{ type: "text", text: JSON.stringify(result.structuredContent) }]);
    expect(JSON.stringify(result)).not.toContain("private");
    if (key === "concurrent") expect(display).toMatchObject({ changeCount: 2 });
    if (key === "noTraffic") expect(display.stages.sentry).toBe("no_traffic");
    if (key === "later") expect(display).toMatchObject({
      firstQualifyingHour: { sessions: 1000, crashRate: 0.03 }, incidentMinusChangeSeconds: 6300,
    });
    if (key === "changesTimeout") expect(display.stages).toEqual({ pagerduty: "timeout", sentry: "observed" });
    if (key === "sessionsTimeout") expect(display).toMatchObject({ changeCount: 1, stages: { sentry: "timeout" } });
  }
  expect(a.display).toEqual(b.display);
  expect(a.result.structuredContent?.evidence).toEqual(b.result.structuredContent?.evidence);
});

it("does not mix evidence from a different incident, policy or project", async () => {
  const { result } = await runTimeline(timelineCases.later, "batch");
  const data = result.structuredContent!.evidence;
  expect(reviewTimeline(mapping, { incidentId: "other" }, data)).toBeNull();
  expect(reviewTimeline({ ...mapping, threshold: 0.5 }, incidentArgs, data)).toBeNull();
  const copy = structuredClone(data) as { sessions: { scope: { projectId: number } } };
  copy.sessions.scope.projectId++;
  expect(reviewTimeline(mapping, incidentArgs, copy)).toBeNull();
});

it("keeps the mapping and threshold under host control and both pilots outside discovery", async () => {
  const source = replay([]);
  for (const mode of ["batch", "composite"] as const) {
    const tool = timelinePilot(source, source, mapping, mode);
    expect(qualifiedTools.some(t => t.descriptor.name === tool.descriptor.name)).toBe(false);
    const out = await tool.invoke({ ...incidentArgs, threshold: 0.1 }, new AbortController().signal);
    expect(out.isError).toBe(true);
  }
  expect(source.verify()).toBe(0);
});

it("starts both independent reads before either source returns", async () => {
  const pd = replay(timelineCases.later.pd), sentry = replay(timelineCases.later.sentry);
  const started: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const wrap = (key: string, source: typeof pd) => ({
    async get(...args: Parameters<typeof source.get>) {
      started.push(key);
      await gate;
      return source.get(...args);
    },
  });
  const tool = timelinePilot(wrap("pd", pd), wrap("sentry", sentry), mapping, "composite");
  const pending = tool.invoke(incidentArgs, new AbortController().signal);
  const before = [...started];
  release();
  await pending;
  expect(before.sort()).toEqual(["pd", "sentry"]);
  expect(pd.verify() + sentry.verify()).toBe(3);
});
