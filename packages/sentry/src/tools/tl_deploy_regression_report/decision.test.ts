import { expect, it } from "vitest";
import { analyze, answer, input, source } from "./decision.js";

const query = { environment: "prod", release: "v2" };
const deployment = { ...query, previous: "v1", start: 100, end: 200 };
const current = { route: "checkout", start: 100, end: 200, version: "v2", requests: 1000, withError: 20 };
const old = { ...current, version: "v1", withError: 10 };
const unassigned = { ...current, version: null, requests: 100, withError: 5 };
type Row = Omit<typeof current, "version"> & { version: string | null };
function run(counters: Row[], coverage = "complete", environment = "prod") {
  const data = source.parse({ deployment, traffic: { environment, counters, coverage } });
  return answer.parse(analyze(input.parse(query), data));
}

it("compares simultaneous served versions without assigning unknown requests by time", () => {
  const rows = [old, unassigned, current];
  const result = run(rows);
  expect(result).toEqual({
    state: "observed", outsideWindow: 0, duplicates: 0,
    windows: [{
      route: "checkout", start: 100, end: 200,
      release: { requests: 1000, withError: 20, ratePercent: 2 },
      previous: { requests: 1000, withError: 10, ratePercent: 1 },
      unknownVersionRequests: 100, unknownVersionWithError: 5, otherVersionRequests: 0,
      deltaPercentagePoints: 1, assignedRate: "higher",
    }],
  });
  expect(run(rows.reverse())).toEqual(result);
});

it("never pools traffic across routes, intervals or unrelated releases", () => {
  const rows = [{ ...old, route: "orders" }, { ...old, end: 150 }, { ...current, start: 150 },
    { ...old, start: 150, version: "v0" }, { ...old, end: 100, start: 1 }, { ...old, start: 200, end: 201 }];
  const result = run(rows);
  expect(result.state).toBe("no_pair");
  expect(result.outsideWindow).toBe(2);
  expect(result.windows.map(w => [w.route, w.start, w.otherVersionRequests, w.deltaPercentagePoints])).toEqual([
    ["checkout", 100, 0, null], ["checkout", 150, 1000, null], ["orders", 100, 0, null],
  ]);
  expect(run(rows.reverse())).toEqual(result);
});

it("distinguishes incomplete evidence, empty exports, environment mismatch and zero traffic", () => {
  expect(run([current, old], "partial")).toMatchObject({
    state: "partial", windows: [{ deltaPercentagePoints: null, assignedRate: "inconclusive" }],
  });
  expect(run([]).state).toBe("no_data");
  expect(run([], "unavailable").state).toBe("unavailable");
  expect(run([current, old], "complete", "stage").state).toBe("scope_mismatch");
  expect(run([current, { ...old, requests: 0, withError: 0 }])).toMatchObject({
    state: "no_pair", windows: [{ previous: { ratePercent: null }, assignedRate: "inconclusive" }],
  });
});

it("deduplicates exact exports and rejects ambiguous partitions in either order", () => {
  expect(run([old, current, old])).toEqual({ ...run([current, old]), duplicates: 1 });
  for (const row of [{ ...current, withError: 1 }, { ...old, end: 180 }, { ...old, start: 99 }]) {
    expect(run([current, row])).toMatchObject({ state: "conflict", windows: [] });
    expect(run([row, current]).state).toBe("conflict");
  }
});

it("computes the signed difference before rounding at maximum volume", () => {
  const a = { ...current, requests: 999999, withError: 999998 };
  const b = { ...old, requests: 1000000, withError: 999999 };
  expect(run([a, b]).windows[0]).toMatchObject({ assignedRate: "lower", deltaPercentagePoints: -100 / 999999000000 });
  expect(run([current, { ...old, requests: 500 }]).windows[0]?.assignedRate).toBe("equal");
});

it("bounds host records, enforces valid counts and forbids caller-supplied evidence", () => {
  expect(input.safeParse({ ...query, counters: [] }).success).toBe(false);
  expect(input.safeParse({ ...query, release: "/path" }).success).toBe(false);
  expect(() => run(Array(25).fill(old))).toThrow();
  expect(() => run([old], "unavailable")).toThrow();
  for (const changes of [{ withError: 1001 }, { start: 200 }, { requests: 1000001 }, { withError: 0.5 }])
    expect(() => run([{ ...old, ...changes }])).toThrow();
});
