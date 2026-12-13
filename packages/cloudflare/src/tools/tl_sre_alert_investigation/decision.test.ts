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
