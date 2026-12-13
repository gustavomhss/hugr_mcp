import test from "node:test";
import assert from "node:assert/strict";
import { analyze, answer, input, source } from "@hugr/vercel/decision/log_drain_health_check";

const scope = { project: "app", drain: "logs" };
const query = input.parse({ ...scope, start: 0, end: 30, graceSeconds: 60 });
const emissions = [{ event: "A", at: 30 }, { event: "Z", at: 20 }, { event: "B", at: 10 }];
const receipts = [
  { event: "A", id: "a", at: 130 }, { event: "Z", id: "z", at: 85 },
  { event: "B", id: "b2", at: 190 }, { event: "B", id: "b", at: 70 },
];
const read = patch => answer.parse(analyze(query, source.parse({
  ...scope, from: 0, through: 200, originCoverage: "complete", destinationCoverage: "complete",
  probe: "positive", emissions, receipts, ...patch,
})));

test("log delivery counts first arrivals independently from deadline compliance", () => {
  const result = read();
  assert.equal(result.decision, "all_received");
  assert.equal(result.deliveredCount, 3);
  assert.deepEqual(result.deadline, { status: "missed", lateCount: 2, firstLateEvent: "Z", maxExcessSeconds: 40 });
  assert.deepEqual(read({ receipts: [...receipts].reverse() }), result);
  const partial = read({ destinationCoverage: "partial" });
  assert.equal(partial.deliveredCount, 3);
  assert.deepEqual(partial.deadline, { status: "inconclusive", lateCount: 0, firstLateEvent: null, maxExcessSeconds: null });
  assert.equal(read({ receipts: [] }).deadline.status, "missed");
  assert.equal(read({ receipts: [], through: 40 }).deadline.status, "inconclusive");
  assert.equal(read({ emissions: [emissions[2]] }).deadline.status, "met");
  assert.equal(read({ emissions: [] }).deadline.status, "empty");
  assert.equal(read({ receipts: [...receipts, { id: "z", event: "A", at: 100 }] }).deliveredCount, 1);
});
