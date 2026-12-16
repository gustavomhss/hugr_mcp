import { expect, it } from "vitest";
import { analyze, answer, source } from "./decision.js";

const query = { zone: "z", plan: "p" };
const item = (target: string) => ({ owner: "Web", type: "A" as const, target });
const fixture = () => source.parse({ ...query, desired: [item("B"), item("A")], records: { coverage: "complete",
  rows: [{ id: "2", ...item("C") }, { id: "1", ...item("b") }] } });
it("preserves extras under partial coverage and withholds unsupported absence", () => {
  const d = fixture();
  expect(answer.parse(analyze(query, d)).sets[0]).toMatchObject({ matched: ["b"], extra: ["c"], missing: ["a"], uncertain: [] });
  d.records.coverage = "partial";
  expect(analyze(query, d).sets[0]).toMatchObject({ extra: ["c"], missing: [], uncertain: ["a"] });
});
it("ignores identical copies and quarantines conflicts across keys", () => {
  const d = fixture();
  d.records.rows.push({ id: "2", ...item("c"), owner: "web" });
  expect(analyze(query, d)).toEqual(analyze(query, fixture()));
  d.records.rows.push({ id: "2", ...item("A"), type: "AAAA" });
  expect(analyze(query, d)).toMatchObject({ decision: "inconclusive", sets: [{ unresolvedRecords: ["2"], extra: [], uncertain: ["a"] }] });
});
it("distinguishes an empty inventory from an unknown target and validates scope", () => {
  const d = fixture();
  d.records.rows = [];
  expect(analyze(query, d).sets[0]?.missing).toEqual(["a", "b"]);
  d.records.rows.push({ id: "x", ...item("t"), target: null });
  expect(analyze(query, d).sets[0]?.uncertain).toEqual(["a", "b"]);
  expect(() => analyze({ ...query, zone: "other" }, d)).toThrow();
  expect(() => analyze(query, { ...d, desired: [] })).toThrow();
});
it("proves a plan shortfall without naming a missing target or spending the same ID twice", () => {
  const d = fixture();
  d.desired[1]!.owner = "api";
  d.records.rows = d.desired.map(r => ({ ...r, id: "one", target: null }));
  const result = answer.parse(analyze(query, d));
  expect(result.decision).toBe("inconclusive");
  expect(result.sets.map(s => s.missing)).toEqual([[], []]);
  expect(result.targetGap).toEqual({ verdict: "missing_proven", minimumMissing: 1, maximumMissing: 2 });
  d.records.coverage = "partial";
  expect(analyze(query, d).targetGap).toEqual({ verdict: "uncertain", minimumMissing: 0, maximumMissing: 2 });
  d.records.coverage = "complete";
  // First lexical match for api would consume web's sole candidate. Reassign api to the second ID.
  d.records.rows.push({ ...d.records.rows[1]!, id: "two" });
  expect(analyze(query, d).targetGap).toEqual({ verdict: "uncertain", minimumMissing: 0, maximumMissing: 2 });
  d.records.rows.reverse();
  expect(analyze(query, d).targetGap?.minimumMissing).toBe(0);
});
