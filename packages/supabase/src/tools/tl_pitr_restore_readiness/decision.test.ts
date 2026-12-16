import { expect, it } from "vitest";
import { analyze, source } from "./decision.js";

const query = { project: "p", incidentAt: 37080, toleranceSeconds: 300 };
const data = source.parse({
  project: "p", capturedAt: 37800, through: 37800, coverage: "complete",
  intervals: [{ id: "b", start: 37200, end: 37800 }, { id: "a", start: 36000, end: 36600 }],
});
it("measures eight minutes before the gap and withholds a verdict for partial exports", () => {
  expect(analyze(query, data)).toMatchObject({ decision: "exceeds", candidateAt: 36600, distanceSeconds: 480 });
  expect(analyze(query, { ...data, coverage: "partial" })).toMatchObject({ decision: "unknown", candidateAt: 36600 });
  expect(analyze({ ...query, toleranceSeconds: 480 }, data).decision).toBe("within");
});
it("merges overlaps and ignores duplicate intervals at inclusive endpoints", () => {
  const intervals = [...data.intervals, ...data.intervals, { id: "c", start: 36599, end: 37200 }];
  expect(analyze(query, { ...data, intervals })).toMatchObject({
    decision: "within", candidateAt: 37080, merged: [{ start: 36000, end: 37800 }],
  });
});
it("excludes conflicting identities, wrong projects, stale or empty reports", () => {
  const intervals = [...data.intervals, { id: "a", start: 1, end: 2 }];
  expect(analyze(query, { ...data, intervals })).toMatchObject({ candidateAt: null, issues: ["conflict"] });
  expect(analyze({ ...query, project: "q" }, data).issues).toEqual(["scope"]);
  expect(analyze({ ...query, incidentAt: 38000 }, data).issues).toEqual(["stale"]);
  expect(analyze(query, { ...data, intervals: [] }).decision).toBe("no_reported_point");
  expect(source.safeParse({ ...data, through: 37799 }).success).toBe(false);
});

it("clips disjoint inclusive windows at both policy boundaries and excludes unreliable ranges", () => {
  const q = { ...query, incidentAt: 37600, marginSeconds: 400, toleranceSeconds: 1000 };
  expect(analyze(q, data).toleranceWindow).toEqual({
    eligible: [{ start: 36600, end: 36600 }, { start: 37200, end: 37200 }],
    status: "available", extraToleranceSeconds: 0, maxMarginSeconds: 1000,
  });
  expect(analyze({ ...q, marginSeconds: 1001 }, data).toleranceWindow).toMatchObject({
    status: "margin_exceeds_tolerance", eligible: [], extraToleranceSeconds: 1,
  });
  expect(analyze({ ...q, incidentAt: 100 }, data).toleranceWindow).toMatchObject({
    status: "before_epoch", extraToleranceSeconds: null, maxMarginSeconds: null,
  });
  expect(analyze(q, { ...data, coverage: "partial" }).toleranceWindow).toBeNull();
  expect(analyze({ ...q, incidentAt: 38000 }, data).toleranceWindow).toBeNull();
});
