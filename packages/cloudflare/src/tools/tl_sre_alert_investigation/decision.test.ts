import { expect, it } from "vitest";
import { analyze, answer, source } from "./decision.js";

const query = { policy: "p", start: 1, end: 5 };
const fixture = () => source.parse({ account: "acct", through: 15,
  triggers: { coverage: "complete", rows: [{ id: "t", policy: "p", at: 5, destinations: ["B", "A"] }] },
  attempts: { coverage: "complete", rows: [
    { id: "a2", trigger: "t", destination: "A", at: 10 },
    { id: "a1", trigger: "t", destination: "A", at: 6 },
    { id: "b", trigger: "t", destination: "B", at: 7 },
  ] },
  receipts: { coverage: "complete", rows: [{ id: "r", destination: "A", attempt: "a2", at: 12 }] },
});
it("attributes a receipt to the retry only and leaves B unconfirmed", () => {
  expect(answer.parse(analyze(query, fixture()))).toMatchObject({
    decision: "some_confirmed", confirmedDestinations: 1, traces: [
      { attempts: ["a1", "a2"], confirmations: [{ attempt: "a2", receipt: "r", latencySeconds: 2 }] },
      { destination: "B", stage: "attempted", confirmations: [] },
    ],
  });
});
it("rejects premature or mismatched receipts and conflicting identities", () => {
  for (const change of [{ at: 9 }, { destination: "B" }]) {
    const d = fixture();
    Object.assign(d.receipts.rows[0]!, change);
    expect(analyze(query, d)).toMatchObject({ issues: ["invalid_receipt"], confirmedDestinations: 0 });
  }
  const d = fixture();
  d.receipts.rows.push({ ...d.receipts.rows[0]!, at: 13 });
  expect(analyze(query, d)).toMatchObject({ issues: ["receipt_conflict"], confirmedDestinations: 0 });
});
it("counts one destination even with repeated attempts and duplicate receipts", () => {
  const d = fixture();
  d.receipts.rows.push(d.receipts.rows[0]!, { id: "r2", destination: "A", attempt: "a1", at: 8 });
  d.receipts.coverage = "partial";
  expect(analyze(query, d)).toMatchObject({ decision: "inconclusive", confirmedDestinations: 1 });
  expect(analyze(query, d).traces[0]?.confirmations).toHaveLength(2);
  expect(() => analyze({ ...query, end: 16 }, d)).toThrow();
  expect(() => analyze(query, { ...d, through: 11 })).toThrow();
});
it("attributes the first receipt across attempts and separates elapsed and open windows", () => {
  const d = fixture();
  d.receipts.rows.push({ id: "later", attempt: "a1", destination: "A", at: 13 });
  const review = (deadlineSeconds: number) => answer.parse(analyze(query, { ...d, deadlineSeconds })).traces;
  expect(review(3)[0]?.firstConfirmation).toEqual({ attempt: "a2", earlierSends: 1, sendSeconds: 5, transitSeconds: 2 });
  expect([0, 1, 5, 7].map(n => review(n)[0]?.deadlineStage)).toEqual(
    ["before_first_send", "before_confirming_send", "after_confirming_send", "met"]);
  expect(review(10)[1]?.deadlineStage).toBe("elapsed_unconfirmed");
  expect(review(10)[1]?.deadline?.state).toBe("unknown");
  expect(review(11)[1]?.deadlineStage).toBe("window_open");
  d.attempts.rows[1]!.at = 10;
  expect(review(5)[0]?.firstConfirmation?.earlierSends).toBe(0);
  d.receipts.coverage = "partial";
  expect(review(3).map(t => t.deadlineStage)).toEqual(["unknown", "unknown"]);
});
