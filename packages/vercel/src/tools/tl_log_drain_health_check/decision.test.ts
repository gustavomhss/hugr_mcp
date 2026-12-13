import { expect, it } from "vitest";
import { analyze, answer, input, source } from "./decision.js";

const query = { project: "shop", drain: "logs", start: 0, end: 30, graceSeconds: 5 };
const a = { id: "one", event: "A", at: 11 };
const data = {
  project: "shop", drain: "logs", from: 0, through: 40, probe: "positive",
  originCoverage: "complete", destinationCoverage: "complete",
  emissions: [{ event: "A", at: 10 }, { event: "B", at: 20 }, { event: "C", at: 30 }],
  receipts: [a, { ...a, id: "two", at: 12 }, { id: "three", event: "C", at: 31 }],
};
const run = (patch: Partial<typeof data> = {}) => answer.parse(analyze(query, source.parse({ ...data, ...patch })));
it("finds B despite probe success and counts distinct arrivals of A", () => {
  expect(run()).toMatchObject({ decision: "gaps", firstGapAt: 20 });
  expect(run().events[0]?.extraReceipts).toBe(1);
  expect(run({ receipts: [a, ...data.receipts].reverse() })).toEqual(run());
});
it("respects scope, grace, partial history, contradictory receipt IDs and clocks", () => {
  expect(run({ drain: "other" }).decision).toBe("wrong_scope");
  expect(run({ destinationCoverage: "partial" }).firstGapAt).toBeNull();
  expect(run({ through: 30, receipts: [] }).events[2]?.status).toBe("waiting");
  expect(run({ through: 35, receipts: [] }).events[2]?.status).toBe("missing");
  expect(run({ receipts: [a, { ...a, event: "B" }] }).events[1]?.status).toBe("conflict");
  expect(run({ receipts: [{ ...a, at: 9 }] }).events[0]?.status).toBe("conflict");
  expect(input.safeParse({ ...query, graceSeconds: -1 }).success).toBe(false);
});
