import { describe, expect, it } from "vitest";
import { analyze, source } from "./decision";

const query = { group: "api", start: 100, end: 140 };
const first = { instance: "node1", at: 100, state: "running", system: "failed", guest: null, storage: null } as const;
const third = { ...first, at: 120 };
const fourth = { ...first, at: 130, system: "ok" } as const;
const data = source.parse({
  scopeAlias: "west", group: "api", coverage: "complete", periodSeconds: 10,
  gridStart: 100, gridEnd: 140, instances: ["node1"], checks: ["system"], readings: [fourth, third, first],
});

describe("sampled instance check runs", () => {
  it("splits failures across missing slots and requires an adjacent success for recovery", () => {
    expect(analyze(query, data)).toMatchObject({ status: "partial", lines: [{
      latest: "ok", lastFailure: 120, recoveries: [130],
      timeline: ["failed", "missing", "failed", "ok"],
      runs: [{ first: 100, last: 100, samples: 1 }, { first: 120, last: 120, samples: 1 }],
    }] });
    expect(analyze(query, { ...data, readings: [first, fourth] }).lines[0]?.recoveries).toEqual([]);
  });
  it("breaks runs across stops and ranks active runs separately for each check", () => {
    const result = analyze(query, { ...data, checks: ["guest", "system"], readings: [
      first, { ...first, at: 110, state: "stopped" }, { ...third, guest: "failed" }, { ...fourth, guest: "failed" },
    ] });
    expect(result.lines[0]).toMatchObject({ check: "guest", latest: "failed", runs: [{ samples: 2 }] });
    expect(result.lines[1]?.timeline).toEqual(["failed", "stopped", "failed", "ok"]);
  });
  it("does not resolve conflicting readings by order or inflate duplicates", () => {
    expect(analyze(query, { ...data, readings: [first, third, third, fourth] })).toEqual(analyze(query, data));
    const conflict = analyze(query, { ...data, readings: [...data.readings, { ...fourth, system: "failed" }] });
    expect(conflict).toMatchObject({ status: "conflict", lines: [{ latest: "conflict", recoveries: [] }] });
  });
  it("bounds simultaneous failures by instance and excludes stopped and departed members", () => {
    const grouped = source.parse({ ...data, instances: ["node1", "node2", "node3"], checks: ["system", "guest"],
      intervals: [{ instance: "node1", start: 100, end: 140 }, { instance: "node2", start: 110, end: 140 },
        { instance: "node3", start: 100, end: 120 }], selectedAt: 140,
      readings: [first, { ...first, at: 110, state: "stopped" }, { ...third, guest: "failed" }, fourth,
        { ...third, instance: "node2" }, { ...first, instance: "node3" }] });
    expect(analyze(query, grouped).fleetPeak).toEqual({ firstAt: 100, instances: ["node1", "node3"], possiblePeak: 2 });
    expect(analyze(query, { ...grouped, coverage: "partial" }).fleetPeak?.possiblePeak).toBeNull();
    expect(analyze(query, { ...grouped, readings: [first] }).fleetPeak)
      .toEqual({ firstAt: 100, instances: ["node1"], possiblePeak: 3 });
    expect(analyze(query, { ...data, readings: [] }).fleetPeak)
      .toEqual({ firstAt: null, instances: [], possiblePeak: 1 });
  });
  it("rejects misaligned samples, wrong selectors and out-of-range windows", () => {
    expect(source.safeParse({ ...data, readings: [{ ...first, at: 101 }] }).success).toBe(false);
    expect(analyze({ ...query, end: 141 }, data).status).toBe("invalid_window");
    expect(analyze({ ...query, group: "beta" }, data).status).toBe("group_mismatch");
    expect(analyze(query, { ...data, instances: [], readings: [] }).status).toBe("empty");
  });
});
