import { expect, it } from "vitest";
import { analyze, input, source } from "./decision.js";

const query = { plan: "p", baselineStart: 10, recentStart: 20, duration: 10, minimumPopulation: 100, thresholdBps: 100 };
const rows = Array.from({ length: 103 }, (_, i) => ({ id: "s" + i, plan: "p", startedAt: i < 100 ? 1 : i < 102 ? 20 : 22 }));
const events = [10, 19, 20, 21, 29, 23].map((at, i) => ({
  event: "e" + i, subscription: "s" + (i === 5 ? 102 : i), at, reason: "cancelled",
}));
const data = source.parse({
  account: "a", through: 29, subscriptions: { coverage: "complete", rows },
  terminations: { coverage: "complete", rows: [...events, events[2], { ...events[2], event: "retry" }] },
});
it("compares starting cohorts, excluding entrants and duplicate cancellation events", () => {
  expect(analyze(query, data)).toMatchObject({
    decision: "threshold_met", deltaBps: 100,
    baseline: { population: 100, cancellations: 2, percent: 2 },
    recent: { population: 100, cancelled: ["s2", "s3", "s4"], excludedEntrants: ["s102"], percent: 3 },
  });
  expect(analyze({ ...query, thresholdBps: 101 }, data).decision).toBe("below_threshold");
  expect(analyze({ ...query, minimumPopulation: 101 }, data).decision).toBe("too_small");
});
it("uses only in-plan starts and effective terminations in half-open windows", () => {
  const copy = structuredClone(data);
  copy.subscriptions.rows.push({ id: "outside", plan: "q", startedAt: 3 });
  copy.terminations.rows.push({ event: "later", subscription: "s5", at: 30, reason: "cancelled" });
  copy.terminations.rows.reverse();
  expect(analyze(query, copy)).toEqual(analyze(query, data));
  expect(analyze({ ...query, plan: "missing" }, copy).recent?.percent).toBeNull();
});
it("withholds rates on incomplete, conflicting and unlinked history", () => {
  expect(analyze(query, { ...data, through: 28 }).decision).toBe("unknown");
  const copy = structuredClone(data);
  copy.terminations.coverage = "partial";
  expect(analyze(query, copy).issues).toEqual(["incomplete"]);
  copy.terminations.coverage = "complete";
  copy.terminations.rows.push({ ...copy.terminations.rows[0]!, subscription: "missing" });
  expect(analyze(query, copy).issues).toEqual(["conflicting_history", "unlinked_event"]);
});
it("rejects invalid and overlapping windows", () => {
  expect(analyze({ ...query, duration: 11 }, data).issues).toEqual(["invalid_windows"]);
  expect(input.safeParse({ ...query, thresholdBps: 0 }).success).toBe(false);
});

it("solves the integer trigger at unequal populations and isolates recent-only cancellations", () => {
  const d = source.parse({ account: "shop", through: 29,
    subscriptions: { coverage: "complete", rows: [1, 1, 1, 20, 20].map((startedAt, id) => ({ id: String(id), plan: "p", startedAt })) },
    terminations: { coverage: "complete", rows: [10, 20, 21].map((at, i) => ({
      event: String(i), subscription: ["0", "1", "3"][i], reason: "cancelled", at })) },
  });
  const audit = (thresholdBps: number) => analyze({ ...query, minimumPopulation: 1, thresholdBps }, d);
  expect(audit(1666).sensitivity).toEqual({ recentNeeded: 2, fewerToFallBelow: 1, moreToReach: null, bothStarts: 2,
    cancelledFromBoth: 1, cancelledFromRecentOnly: 1, stillMetWithoutRecentOnlyCancellations: false });
  expect(audit(1667).sensitivity).toMatchObject({ recentNeeded: 3, fewerToFallBelow: null, moreToReach: 1 });
  expect(audit(6667).sensitivity).toMatchObject({ recentNeeded: null, moreToReach: null });
  expect(analyze(query, d).sensitivity).toBeUndefined();
  d.terminations.coverage = "partial";
  expect(audit(1666).sensitivity).toBeUndefined();
});
