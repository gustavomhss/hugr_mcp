import { expect, it, vi } from "vitest";
import { read, review } from "./collection-pilot.js";

const args = { scopeAlias: "sample" };
const host = { ...args, capturedAt: 180 };
const source = "fixture:pitr_restore_readiness";
const targets = [{ alias: "first", at: 100 }, { alias: "gap", at: 120 }, { alias: "last", at: 150 }];
const first = { start: 90, end: 100 };
const full = { targets, intervalState: "complete", intervals: [first, { start: 140, end: 160 }] };
const snapshot = { ...host, basis: "reported_recoverable_intervals", ...full };
const signal = new AbortController().signal;
function collect(value: unknown) {
  return read({ get: async () => value }, host, args, signal);
}

it("recomputes the comparison and rejects substituted source, capture and answers", async () => {
  const e = await collect({ source, snapshot, note: "private-fixture" });
  expect(JSON.stringify(e)).not.toContain("private-fixture");
  expect(review(host, args, e)?.answer).toBe("Recoverability unknown. complete intervals, inside 2, outside 1, unknown 0");
  expect(review(host, args, { ...e, answer: "fake" })).toBeNull();
  expect(review(host, args, { ...e, source: "other" })).toBeNull();
  expect(review(host, args, { ...e, observation: { snapshot: { ...snapshot, capturedAt: 181 } } })).toBeNull();
  expect(review({ ...host, capturedAt: 181 }, args, e)).toBeNull();
  expect(review(host, { scopeAlias: "other" }, e)).toBeNull();
});

it("keeps partial and unscored comparisons distinct", async () => {
  const partial = { ...full, intervalState: "partial", intervals: [first] };
  const missingData = { targets, intervalState: "unavailable", intervals: [] };
  expect(review(host, args, await collect({ source, snapshot: { ...snapshot, ...partial } }))?.answer)
    .toBe("Recoverability unknown. partial intervals, inside 1, outside 0, unknown 2");
  expect(review(host, args, await collect({ source, snapshot: { ...snapshot, ...missingData } }))?.answer)
    .toBe("Recoverability unknown. unavailable intervals, inside 0, outside 0, unknown 3");
});

it("rejects mismatches and preserves typed failures", async () => {
  const wrong = await collect({ source, snapshot: { ...snapshot, scopeAlias: "other" } });
  expect(review(host, args, wrong)?.answer).toBe("Recoverability unknown. scope_mismatch");
  expect(review(host, args, await collect({ source: "other", snapshot }))?.answer).toBe("Recoverability unknown. malformed");
  const failed = await read({ get: async () => { throw Object.assign(Error(), { reason: "timeout" }); } }, host, args, signal);
  expect(review(host, args, failed)?.answer).toBe("Recoverability unknown. timeout");
});

it("checks scope and cancellation before reading", async () => {
  const get = vi.fn(async () => ({ source, snapshot }));
  await expect(read({ get }, host, { scopeAlias: "other" }, signal)).rejects.toThrow();
  await expect(read({ get }, host, args, AbortSignal.abort())).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
});
