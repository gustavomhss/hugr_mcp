import { describe, expect, it } from "vitest";
import { analyze, answer, input, source } from "./decision.js";

const query = { windowStart: 100, windowEnd: 200, cutoff: 250 };
const a = { order: "A", createdAt: 100 };
const b = { order: "B", createdAt: 105 };
const failed = { event: "e1", attempt: "a1", order: "A", at: 110, state: "failed" } as const;
const paid = { event: "e3", attempt: "a3", order: "A", at: 250, state: "succeeded" } as const;
const pending = { event: "e5", attempt: "b2", order: "B", at: 140, state: "pending" } as const;
const data = { coveredFrom: 100, coveredThrough: 260, ordersComplete: true, eventsComplete: true,
  orders: [a], events: [failed] };

describe("payment recovery by order", () => {
  it("counts unique resolved attempts separately from orders after retries", () => {
    const events = [failed, { ...failed, event: "e2", attempt: "a2", at: 120 }, paid,
      { ...failed, event: "e4", attempt: "b1", order: "B", at: 130 }, pending, failed];
    const result = analyze(query, { ...data, orders: [b, a, a], events });
    expect(answer.parse(result)).toEqual({
      coverage: "complete", duplicateEvents: 1, unlinkedAttempts: 0, conflictingAttempts: 0,
      failedAttempts: 3, resolvedAttempts: 4, pendingAttempts: 1,
      recovered: 1, failedOnly: 0, succeededWithoutPriorFailure: 0, inconclusive: 1,
      retryReview: { unit: "intent", repeatedSuccesses: [], recovered: [
        { order: "A", firstFailureAt: 110, firstSuccessAt: 250, elapsedSeconds: 140, failedOnlyIntents: [] },
      ] },
      orders: [
        { order: "A", outcome: "recovered", failed: 2, succeeded: 1, pending: 0 },
        { order: "B", outcome: "pending", failed: 1, succeeded: 0, pending: 1 },
      ],
    });
    expect(analyze(query, { ...data, orders: [a, b], events: [...events].reverse() })).toEqual(result);
  });

  it("excludes the creation end and recovery after cutoff, including it at the next cutoff", () => {
    const history = { ...data, orders: [a, { ...b, createdAt: 200 }], events: [failed, { ...paid, at: 251 }] };
    expect(analyze(query, history)).toMatchObject({ failedOnly: 1, recovered: 0, inconclusive: 0 });
    expect(analyze({ ...query, cutoff: 251 }, history).recovered).toBe(1);
  });

  it("folds pending and repeated terminal notifications by attempt", () => {
    const events = [{ ...paid, event: "e6", state: "pending" as const, at: 120 }, paid, { ...paid, event: "e7" }];
    expect(analyze(query, { ...data, events })).toMatchObject({
      resolvedAttempts: 1, pendingAttempts: 0, succeededWithoutPriorFailure: 1,
    });
  });

  it("does not infer recovery from tied terminal timestamps or a prior success", () => {
    const outcome = (at: number) => analyze(query, { ...data, events: [failed, { ...paid, at }] }).orders[0]?.outcome;
    expect(outcome(110)).toBe("ambiguousSequence");
    expect(outcome(109)).toBe("succeededWithoutPriorFailure");
  });

  it.each([{ ordersComplete: false }, { eventsComplete: false }, { coveredFrom: 101 }, { coveredThrough: 249 }])(
    "withholds conclusions for missing coverage %o", gap => {
      expect(analyze(query, { ...data, ...gap })).toMatchObject({ coverage: "partial", failedOnly: 0, inconclusive: 1 });
    });

  it.each([null, "missing"])("does not infer failure with an unmatched success %s", order => {
    expect(analyze(query, { ...data, events: [failed, { ...paid, order }] })).toMatchObject({
      coverage: "unlinked", unlinkedAttempts: 1, inconclusive: 1, failedOnly: 0,
    });
  });

  it.each([
    [failed, { ...paid, attempt: "a1" }],
    [failed, { ...paid, attempt: "a1", order: "B" }],
    [failed, { ...paid, event: "e1" }],
    [failed, { ...failed, event: "e9", at: 130, state: "pending" as const }],
  ])("rejects contradictory notifications %o %o", (left, right) => {
    const result = analyze(query, { ...data, orders: [a,b], events: [left, right] });
    expect(result).toMatchObject({ coverage: "conflict", resolvedAttempts: 0, inconclusive: 2 });
    expect(result.conflictingAttempts).toBe(left.attempt === right.attempt ? 1 : 2);
    expect(analyze(query, { ...data, orders: [b,a], events: [right, left] })).toEqual(result);
  });

  it("identifies contradictory creation times and pre-creation attempts", () => {
    for (const orders of [[a, { ...a, createdAt: 205 }], [{ ...a, createdAt: 111 }]]) {
      expect(analyze(query, { ...data, orders })).toMatchObject({ coverage: "conflict", failedOnly: 0 });
    }
  });

  it("distinguishes no orders from orders with no attempts", () => {
    expect(analyze(query, { ...data, orders: [], events: [] }).orders).toEqual([]);
    expect(analyze(query, { ...data, events: [] }).orders[0]?.outcome).toBe("noAttempts");
  });

  it("rejects invalid windows, aliases, unexpected selectors and overflow", () => {
    for (const patch of [{ windowEnd: 100 }, { cutoff: 199 }, { cutoff: 250.5 }, { account: "B" }]) {
      expect(input.safeParse({ ...query, ...patch }).success).toBe(false);
    }
    for (const patch of [{ orders: [{ ...a, order: "https://invalid" }] }, { coveredThrough: 99 },
      { events: Array(65).fill(failed) }, { orders: Array(25).fill(a) }]) {
      expect(source.safeParse({ ...data, ...patch }).success).toBe(false);
    }
  });
});
