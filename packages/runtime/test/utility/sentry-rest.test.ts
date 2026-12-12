import { expect, it } from "vitest";
import { qualifiedTools } from "../../src/qualified.js";
import { releaseHealthPilot } from "./delivery.js";
import { operatorView } from "./operator-view.js";
import { replay } from "./replay.js";
import { args, cases, policy, replayHealth } from "./sentry-rest.js";

it.each([
  ["traffic", "same_crash_rate"], ["highActivity", "same_crash_rate"],
  ["higher", "higher_crash_rate"], ["lower", "lower_crash_rate"],
  ["missingVersion", "sessions_incomplete"], ["gap", "sessions_window_mismatch"],
  ["noTraffic", "rate_unavailable"], ["linksTimeout", "higher_crash_rate"],
  ["statsTimeout", "sessions_timeout"], ["absent", "release_not_found"], ["unavailable", "release_timeout"],
] as const)("checks both SDK paths against the expected observation for %s", async (key, answer) => {
  const composite = await replayHealth(cases[key], "composite");
  const batch = await replayHealth(cases[key], "batch");
  for (const { result, display, reads } of [composite, batch]) {
    expect(reads).toBe(key === "absent" || key === "unavailable" ? 1 : 3);
    expect(display).toMatchObject({ status: "supported", answer });
    expect(JSON.stringify(result)).not.toContain("private");
    expect(result.content).toEqual([{ type: "text", text: JSON.stringify(result.structuredContent) }]);
    if (key === "highActivity" || key === "traffic") {
      const count = key === "traffic" ? 1 : 10_000;
      expect(display).toMatchObject({ issues: { newGroups: count, resolutionLinks: { state: "observed", count } },
        rates: { baseline: { sessions: 100 }, candidate: { sessions: 1000 } }, changePercentagePoints: 0 });
    }
    if (key === "linksTimeout") expect(display).toMatchObject({ issues: { resolutionLinks: { state: "timeout" } } });
    if (key === "statsTimeout") expect(display).toMatchObject({ issues: { newGroups: 1 }, rates: null });
    if (key === "missingVersion") expect(display).toMatchObject({
      rates: null, available: { baseline: { sessions: 100, crashRate: 0.01 } },
    });
    if (key === "higher") expect(display).toMatchObject({ changePercentagePoints: 2 });
    if (key === "lower") expect(display).toMatchObject({ changePercentagePoints: -0.5 });
  }
  expect(composite.result.structuredContent?.answer).toBe(answer);
  expect(batch.result.structuredContent?.answer).toBeNull();
  expect(composite.result.structuredContent?.evidence).toEqual(batch.result.structuredContent?.evidence);
  expect(composite.display).toEqual(batch.display);
});

it("rejects forged comparisons and never exposes scope controls in the catalog", async () => {
  const { result } = await replayHealth(cases.gap, "composite");
  const name = "compare_release_health";
  result.structuredContent!.answer = "lower_crash_rate";
  const view = operatorView({ name, args, policy });
  view.capture(result, name, args);
  expect(view.current()).toEqual({ status: "withheld", answer: null });
  const source = replay([]);
  for (const mode of ["batch", "composite"] as const) {
    const tool = releaseHealthPilot(source, policy, mode);
    expect(qualifiedTools.some(t => t.descriptor.name === tool.descriptor.name)).toBe(false);
    expect(tool.descriptor.inputSchema.required).toEqual(["baseline", "version"]);
    const out = await tool.invoke({ ...args, project: "other" }, new AbortController().signal);
    expect(out.isError).toBe(true);
  }
  expect(source.verify()).toBe(0);
});
