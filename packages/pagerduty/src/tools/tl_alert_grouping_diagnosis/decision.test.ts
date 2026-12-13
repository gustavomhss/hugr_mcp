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
