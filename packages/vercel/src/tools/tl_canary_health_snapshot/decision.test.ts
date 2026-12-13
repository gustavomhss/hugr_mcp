import { describe, expect, it } from "vitest";
import { analyze, answer, input, source } from "./decision.js";

const scope = { project: "shop", stage: "trial" };
const query = input.parse({ ...scope, minimumRequests: 100 });
const window = { start: 100, end: 160 };
const canary = { ...scope, ...window, role: "canary", deployment: "new" };
const stable = { ...scope, ...window, role: "stable", deployment: "old" };
const a = { ...window, project: "shop", deployment: "new", requests: 5, errors: 1 };
const b = { ...window, project: "shop", deployment: "old", requests: 1000, errors: 10 };
const check = { ...scope, deployment: "new", check: "unit", state: "passed" };
const data = {
  releasesComplete: true, trafficComplete: true, checksComplete: true,
  releases: [stable, canary], traffic: [b, a], checks: [check, { ...check, check: "smoke" }],
};
function evaluate(overrides: Partial<typeof data> = {}, minimumRequests = 100) {
  return answer.parse(analyze({ ...query, minimumRequests }, source.parse({ ...data, ...overrides })));
}

describe("stage request errors", () => {
  it("preserves both observed rates despite a small sample and passing checks", () => {
    expect(evaluate()).toEqual({
      comparison: "inconclusive", reasons: ["canary_below_minimum"], alignedWindows: 1,
      canary: { deployment: "new", requests: 5, errors: 1, errorPercent: 20 },
      stable: { deployment: "old", requests: 1000, errors: 10, errorPercent: 1 },
      windows: [{ ...window, canaryRequests: 5, stableRequests: 1000, differencePoints: 19 }],
      adjustedDifferencePoints: null, adjustedComparison: "inconclusive", reversal: null,
      differencePoints: 19, canaryChecks: { passed: 2, failed: 0, unresolved: 0, complete: true },
    });
  });
  it("includes the threshold and compares pooled counts independent of bucket order", () => {
    const traffic = [{ ...b, end: 120 }, { ...a, start: 120, requests: 195, errors: 0 },
      { ...a, end: 120 }, { ...b, start: 120 }];
    const result = evaluate({ traffic }, 200);
    expect(result).toMatchObject({ comparison: "canary_lower", differencePoints: -0.5, alignedWindows: 2 });
    expect(evaluate({ traffic: traffic.reverse(), releases: [canary, stable] }, 200)).toEqual(result);
    expect(evaluate({}, 5).comparison).toBe("canary_higher");
    expect(evaluate({ traffic: [{ ...a, requests: 100 }, b] }).comparison).toBe("equal");
  });
  it("does not mix deployments, projects or stage instances", () => {
    for (const releases of [[stable], [canary, canary], [stable, { ...canary, deployment: "old" }],
      [stable, { ...canary, stage: "another" }], [stable, canary, canary]]) {
      expect(evaluate({ releases }, 1)).toMatchObject({ comparison: "inconclusive", canary: null });
    }
    expect(evaluate({ traffic: [b, { ...a, project: "other" }] }, 1).reasons).toEqual(["scope_mismatch"]);
    expect(evaluate({ traffic: [b, { ...a, deployment: "other" }] }, 1).reasons).toEqual(["scope_mismatch"]);
  });
  it("does not compare unmatched, overlapping, missing or partial windows", () => {
    expect(evaluate({ traffic: [a, { ...b, end: 150 }] }, 1).reasons).toEqual(["window_mismatch"]);
    expect(evaluate({ traffic: [a, b, a, b] }, 1).reasons).toEqual(["overlapping_windows"]);
    expect(evaluate({ traffic: [] }, 1).reasons).toEqual(["coverage_gap"]);
    expect(evaluate({ traffic: [a, b].map(r => ({ ...r, start: 110 })) }, 1)).toMatchObject({
      comparison: "inconclusive", reasons: ["coverage_gap"], differencePoints: 19,
    });
    expect(evaluate({ releasesComplete: false, trafficComplete: false }, 1)).toMatchObject({
      comparison: "inconclusive", reasons: ["partial_releases", "partial_traffic"],
    });
  });
  it("keeps zero traffic distinct from no errors and handles conflicting checks separately", () => {
    expect(evaluate({ traffic: [a, { ...b, requests: 0, errors: 0 }] }, 5)).toMatchObject({
      reasons: ["stable_below_minimum"], stable: { errorPercent: null }, differencePoints: null,
    });
    expect(evaluate({ checks: [check, { ...check, state: "failed" }, { ...check, stage: "other" }] }, 5))
      .toMatchObject({ comparison: "canary_higher", canaryChecks: { complete: false, passed: 0, unresolved: 1 } });
  });
  it("rejects invalid clocks, counts, oversized lists and arbitrary selector strings", () => {
    for (const row of [{ ...a, errors: 6 }, { ...a, requests: 1.5 }, { ...a, start: 160 }]) {
      expect(source.safeParse({ ...data, traffic: [row] }).success).toBe(false);
    }
    expect(source.safeParse({ ...data, traffic: Array(33).fill(a) }).success).toBe(false);
    expect(input.safeParse({ ...query, project: "../shop" }).success).toBe(false);
    expect(input.safeParse({ ...query, minimumRequests: 0 }).success).toBe(false);
  });
});
