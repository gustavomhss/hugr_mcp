import { expect, it } from "vitest";
import { analyze, source } from "./decision.js";

const query = { feature: "f", asOf: 100 };
const period = { plan: "p", start: 100, end: null };
const grants = [{ ...period, feature: "f", id: "g" }];
const rows = ["A", "A", "B", "C"].map((recipient, i) => ({ ...period, id: "s" + i, recipient }));
const lookups = ["present", "confirmed_absent", "timeout"].map((result, i) => ({
  feature: "f", recipient: "ABC"[i], at: 100, result,
}));
const data = source.parse({
  account: "shop", through: 100, grants: { coverage: "complete", rows: grants },
  subscriptions: { coverage: "complete", rows }, observations: { coverage: "complete", rows: lookups },
});
it("deduplicates recipients while preserving separate subscriptions and inconclusive lookups", () => {
  expect(analyze(query, data)).toEqual({
    status: "partial", issues: ["unresolved_recipient"], eligible: 3, confirmedAbsent: ["B"], unknown: ["C"],
    absenceBounds: { minRecipients: 1, maxRecipients: 2, minSubscriptions: 1, maxSubscriptions: 2,
      minPercentOfEligible: 100 / 3, maxPercentOfEligible: 200 / 3, recheckBySubscriptionCount: ["C"] },
    comparable: 2, absentPercentOfComparable: 50, recipients: [
      { recipient: "A", subscriptionIds: ["s0", "s1"], result: "present", reason: "observed" },
      { recipient: "B", subscriptionIds: ["s2"], result: "confirmed_absent", reason: "observed" },
      { recipient: "C", subscriptionIds: ["s3"], result: "unknown", reason: "inconclusive" },
    ],
  });
});
it("respects the end boundary, selection, duplicate rows and missing lookups", () => {
  const copy = structuredClone(data);
  copy.subscriptions.rows.reverse().push(copy.subscriptions.rows[0]!, { ...period, id: "ended", recipient: "D", start: 1, end: 100 });
  copy.grants.rows.push(copy.grants.rows[0]!);
  copy.observations.rows.push(copy.observations.rows[1]!);
  expect(analyze(query, copy)).toEqual(analyze(query, data));
  expect(analyze({ ...query, feature: "other" }, copy).eligible).toBe(0);
  copy.observations.rows = [{ recipient: "B", feature: "f", at: 99, result: "confirmed_absent" }];
  expect(analyze(query, copy)).toMatchObject({ unknown: ["A", "B", "C"], confirmedAbsent: [], absentPercentOfComparable: null });
});
it("isolates contradictory observations and withholds partial eligibility", () => {
  const copy = structuredClone(data);
  copy.observations.rows.push({ ...copy.observations.rows[1]!, result: "present" });
  expect(analyze(query, copy)).toMatchObject({ confirmedAbsent: [], unknown: ["B", "C"] });
  copy.grants.coverage = "partial";
  expect(analyze(query, copy).eligible).toBeNull();
  copy.grants.coverage = "complete";
  copy.subscriptions.rows.push({ ...copy.subscriptions.rows[0]!, recipient: "D" });
  expect(analyze(query, copy).issues).toEqual(["identity_conflict"]);
});
it("flags malformed validity and stale coverage", () => {
  const copy = structuredClone(data);
  copy.grants.rows[0]!.end = 100;
  copy.through = 99;
  expect(analyze(query, copy).issues).toEqual(["invalid_interval", "stale"]);
  expect(source.safeParse({ ...data, account: "invalid path" }).success).toBe(false);
});
