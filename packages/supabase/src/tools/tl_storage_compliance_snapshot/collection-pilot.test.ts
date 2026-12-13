import { expect, it, vi } from "vitest";
import { read, review } from "./collection-pilot.js";

const args = { scopeAlias: "sample" };
const host = { ...args, capturedAt: 180 };
const source = "fixture:storage_compliance_snapshot";
const declared = { state: "complete", objects: 4, logicalBytes: 80 };
const low = { alias: "low", declared, observed: { ...declared, objects: 3, logicalBytes: 60 } };
const high = { alias: "high", declared, observed: { ...declared, objects: 5, logicalBytes: 100 } };
const missing = { alias: "missing", declared, observed: { state: "unavailable", objects: null, logicalBytes: null } };
const full = { selectionState: "complete", rows: [low, high] };
const snapshot = { ...host, basis: "supplied_disjoint_comparable_object_count_and_logical_bytes", ...full };
const signal = new AbortController().signal;
function collect(value: unknown) {
  return read({ get: async () => value }, host, args, signal);
}

it("recomputes the comparison and rejects substituted source, capture and answers", async () => {
  const e = await collect({ source, snapshot, note: "private-fixture" });
  expect(JSON.stringify(e)).not.toContain("private-fixture");
  expect(review(host, args, e)?.answer).toBe("Integrity unknown. complete selection, differ 2/2, incomplete 0, shortfall/excess objects 1/1, logical bytes 20/20");
  expect(review(host, args, { ...e, answer: "fake" })).toBeNull();
  expect(review(host, args, { ...e, source: "other" })).toBeNull();
  expect(review(host, args, { ...e, observation: { snapshot: { ...snapshot, capturedAt: 181 } } })).toBeNull();
  expect(review({ ...host, capturedAt: 181 }, args, e)).toBeNull();
  expect(review(host, { scopeAlias: "other" }, e)).toBeNull();
});

it("keeps partial and unscored comparisons distinct", async () => {
  const partial = { selectionState: "partial", rows: [low, missing] };
  const missingData = { selectionState: "complete", rows: [missing] };
  expect(review(host, args, await collect({ source, snapshot: { ...snapshot, ...partial } }))?.answer)
    .toBe("Integrity unknown. partial selection, differ 1/1, incomplete 1, shortfall/excess objects 1/0, logical bytes 20/0");
  expect(review(host, args, await collect({ source, snapshot: { ...snapshot, ...missingData } }))?.answer)
    .toBe("Integrity unknown. complete selection, no comparable pairs, incomplete 1");
});

it("rejects mismatches and preserves typed failures", async () => {
  const wrong = await collect({ source, snapshot: { ...snapshot, scopeAlias: "other" } });
  expect(review(host, args, wrong)?.answer).toBe("Integrity unknown. scope_mismatch");
  expect(review(host, args, await collect({ source: "other", snapshot }))?.answer).toBe("Integrity unknown. malformed");
  const failed = await read({ get: async () => { throw Object.assign(Error(), { reason: "timeout" }); } }, host, args, signal);
  expect(review(host, args, failed)?.answer).toBe("Integrity unknown. timeout");
});

it("checks scope and cancellation before reading", async () => {
  const get = vi.fn(async () => ({ source, snapshot }));
  await expect(read({ get }, host, { scopeAlias: "other" }, signal)).rejects.toThrow();
  await expect(read({ get }, host, args, AbortSignal.abort())).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
});
