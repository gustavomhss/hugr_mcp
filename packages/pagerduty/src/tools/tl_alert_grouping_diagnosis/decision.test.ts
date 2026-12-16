import { expect, it } from "vitest";
import { analyze, answer, source, input } from "./decision.js";
const q = input.parse({ service: "s", start: 0, end: 8 });
const versions = [{ version: "old", start: 0, end: 4 }, { version: "new", start: 4, end: 8 }];
const alerts = Array.from("11223344", (group, at) => ({ alert: String(at), at, group }));
const reviews = Array.from("AABBABAB", (problem, at) => ({ alert: String(at), problem }));
function run(changes = {}) {
  const d = source.parse({ ...q, account: "a", versionsComplete: true, alertsComplete: true, reviewsComplete: true,
    alerts, reviews, versions, ...changes });
  return answer.parse(analyze(q, d));
}
it("distinguishes AA BB from AB AB despite equal group counts", () => {
  expect(run({ alerts: [...alerts, ...alerts].reverse(), versions: [...versions].reverse() })).toMatchObject({
    status: "compared", before: { mixed: [], groupCount: 2, alertCount: 4 },
    after: { mixed: ["3","4"], groupCount: 2, alertCount: 4 },
  });
});
it("does not count missing or conflicting labels as agreement", () => {
  expect(run({ reviews: [...reviews.slice(1), { alert: "4", problem: "B" }] })).toMatchObject({
    status: "partial", before: { unresolved: ["1"], unreviewedAlerts: ["0"] },
    after: { conflictingReviews: ["4"], unresolved: ["3"], mixed: ["4"] },
  });
  expect(run({ alertsComplete: false }).before?.homogeneous).toEqual([]);
  expect(run({ alerts: [] }).status).toBe("empty");
});
it("rejects ambiguous alert identities and configuration windows", () => {
  expect(run({ alerts: [...alerts, { alert: "1", at: 7, group: "4" }] }).status).toBe("alert_conflict");
  expect(run({ versions: [...versions, { version: "v", start: 1, end: 2 }] }).status).toBe("configuration_unresolved");
  expect(run({ start: 1 }).status).toBe("window_uncovered");
  expect(() => input.parse({ ...q, end: 0 })).toThrow();
});

it("bounds all pairs jointly, excluding a spanning incident and singletons", () => {
  const rows = Array.from("11112223", (group, at) => ({ alert: String(at), at, group }));
  const known = Array.from("AAB-ABC-", (problem, at) => ({ alert: String(at), problem })).filter(r => r.problem !== "-");
  // AAB? has at least three disagreements, even though only two pairs are known different.
  const expected = { before: { pairs: 6, minimumDifferent: 3, maximumDifferent: 5 },
    after: { pairs: 3, minimumDifferent: 3, maximumDifferent: 3 }, direction: "higher" };
  expect(run({ alerts: rows, reviews: known }).pairComparison).toEqual(expected);
  expect(run({ alerts: rows, reviews: known.slice(0, -1) }).pairComparison?.direction).toBe("overlap");
  expect(run({ alerts: rows, reviews: known, reviewsComplete: false }).pairComparison?.direction).toBe("incomplete");
  expect(run({ alerts: rows, reviews: known, alertsComplete: false }).pairComparison?.direction).toBe("incomplete");
  rows[7]!.group = "1";
  expect(run({ alerts: rows, reviews: known }).pairComparison).toMatchObject({
    before: { pairs: 0 }, after: { pairs: 3 }, direction: "no_pairs",
  });
});

it("checks the bounds against exhaustive label assignments and preserves exact ratios", () => {
  const rows = alerts.map(r => ({ ...r, group: r.at < 4 ? "first" : "last" }));
  for (const prefix of ["", "A", "AA", "AB", "AAA", "AAB", "ABC", "ABCD"]) {
    let possibilities = [prefix];
    for (let i = prefix.length; i < 4; i++) possibilities = possibilities.flatMap(s => [..."ABCD"].map(c => s+c));
    const counts = possibilities.map(s => [...s].reduce((n,c,i) => n + [...s.slice(i+1)].filter(d => d !== c).length, 0));
    const labels = [...prefix].map((problem, i) => ({ problem, alert: String(i) }));
    const value = run({ alerts: rows, reviews: labels }).pairComparison!;
    expect(value.before).toEqual({ pairs: 6, minimumDifferent: Math.min(...counts), maximumDifferent: Math.max(...counts) });
  }
  expect(run({ alerts: rows }).pairComparison?.direction).toBe("equal");
});
