import { expect, it } from "vitest";
import { analyze, source } from "./decision.js";

const query = { account: "shop" };
const a = { capability: "A", requirements: ["R"], coverage: "complete", deadline: 532000 };
const b = { ...a, capability: "B", requirements: ["R", "X"] };
const before = { account: "shop", at: 10, coverage: "complete", rows: [a, b] };
const now = { ...before, at: 100000, rows: [{ ...b, requirements: ["R"], coverage: "partial" }, { ...a, deadline: 272800 }] };
const compare = (current = now) => analyze(query, source.parse({ captures: [current, before] }));

it("groups by stable requirement and orders by earliest current deadline", () => {
  expect(compare()).toEqual({
    status: "partial", baselineAt: 10, currentAt: 100000, conflicts: [],
    workload: { byDeadline: [
      { deadline: 272800, secondsFromCapture: 172800, capabilities: ["A"], additionalRequirements: ["R"],
        cumulativeDistinct: 1, reusedLinks: 0 },
      { deadline: 532000, secondsFromCapture: 432000, capabilities: ["B"], additionalRequirements: [],
        cumulativeDistinct: 1, reusedLinks: 1 },
    ], undatedOnly: [], undatedCapabilities: [], incompleteCapabilities: ["B"], completeCurrentLists: false },
    requirements: [
      { requirement: "R", earliestObservedDeadline: 272800, links: [
        { capability: "A", previousDeadline: 532000, currentDeadline: 272800, change: "earlier" },
        { capability: "B", previousDeadline: 532000, currentDeadline: 532000, change: "unchanged" },
      ] },
      { requirement: "X", earliestObservedDeadline: null, links: [
        { capability: "B", previousDeadline: 532000, currentDeadline: null, change: "unconfirmed" },
      ] },
    ],
  });
});

it("collapses duplicates and withholds conflicts", () => {
  expect(compare({ ...now, rows: [...now.rows, ...now.rows] })).toEqual(compare());
  const result = compare({ ...now, rows: [...now.rows, a] });
  expect(result.conflicts).toEqual(["A"]);
  expect(result.requirements[0]?.earliestObservedDeadline).toBe(532000);
});
it("requires distinct captures in one account and a complete list for removal", () => {
  expect(compare(before).status).toBe("same_time");
  expect(compare({ ...now, account: "other" }).requirements).toEqual([]);
  expect(compare({ ...now, rows: [a, { ...b, requirements: [] }] }).requirements[1]?.links[0]?.change).toBe("no_longer_listed");
  expect(source.safeParse({ captures: [before] }).success).toBe(false);
});

it("accepts one capture only for current_due and withholds historical claims", () => {
  const single = { mode: "current_due", captures: [before] };
  expect(source.safeParse({ ...single, captures: [before, now] }).success).toBe(false);
  const data = source.parse(single);
  const result = analyze(query, data);
  expect(result).toMatchObject({ mode: "current_due", baselineAt: null, currentAt: 10, status: "complete" });
  expect(result.requirements[0]?.links.map(l => l.change)).toEqual(["unconfirmed", "unconfirmed"]);
  expect(analyze({ account: "other" }, data)).toMatchObject({
    status: "scope_mismatch", requirements: [], currentAt: null,
  });
});

it("counts tied shared requirements once and keeps undated-only work separate", () => {
  const rows = [{ ...a, deadline: 9 }, { ...b, deadline: 9 },
    { ...b, capability: "C", deadline: null, requirements: ["X", "Y", "Y"] }];
  const audit = () => analyze(query, source.parse({ mode: "current_due", captures: [{ ...before, rows }] }));
  const result = audit();
  expect(result.workload).toEqual({
    byDeadline: [{ deadline: 9, secondsFromCapture: -1, capabilities: ["A", "B"], additionalRequirements: ["R", "X"],
      cumulativeDistinct: 2, reusedLinks: 1 }],
    undatedOnly: ["Y"], undatedCapabilities: ["C"], incompleteCapabilities: [], completeCurrentLists: true,
  });
  rows.reverse();
  expect(audit()).toEqual(result);
  rows.push({ ...b, deadline: 11 });
  expect(audit().workload).toMatchObject({ incompleteCapabilities: ["B"], undatedOnly: ["X", "Y"] });
  expect(compare({ ...now, account: "other" }).workload).toBeUndefined();
});
