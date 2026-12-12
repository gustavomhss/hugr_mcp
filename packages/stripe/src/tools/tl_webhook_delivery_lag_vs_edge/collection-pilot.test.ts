import { expect, it, vi } from "vitest";
import { read, review } from "./collection-pilot.js";

const host = { scopeAlias: "dispatch", windowStart: 1700000000, windowEnd: 1700003600,
  reviewAboveSeconds: 5 };
const args = { scopeAlias: host.scopeAlias };
const source = "fixture:stripe/webhook_delivery_lag_vs_edge";
const bands = [{ upperInclusiveSeconds: 2, count: 9 }, { upperInclusiveSeconds: 5, count: 6 },
  { upperInclusiveSeconds: 10, count: 3 }];
const sample = { ...host, basis: "supplied_disjoint_completed_delivery_duration_bands",
  selectionState: "complete", bands, overflowCount: 2 };
const signal = new AbortController().signal;
function collect(snapshot: unknown) {
  return read({ get: async () => ({ source, snapshot, note: "omit-me" }) }, host, args, signal);
}

it("recomputes the observed comparison and omits unrelated context", async () => {
  const raw = await collect(sample);
  expect(JSON.stringify(raw)).not.toContain("omit-me");
  expect(review(host, args, raw)?.answer).toBe("Known completed bands only: complete, 5/20 above 5s, unknown bands 0");
});

it("retains incomplete observations", async () => {
  const raw = await collect({ ...sample, selectionState: "partial", overflowCount: null });
  expect(review(host, args, raw)?.answer).toBe("Known completed bands only: partial, 3/18 above 5s, unknown bands 1");
});

it("rejects tampered source, host, request, snapshot and supplied conclusions", async () => {
  const raw = await collect(sample);
  const changed = { ...sample, windowStart: 1699999999 };
  expect(review({ ...host, windowStart: 1699999999 }, args, raw)).toBeNull();
  expect(review(host, { scopeAlias: "elsewhere" }, raw)).toBeNull();
  expect(review(host, args, { ...raw, observation: { source: "other", snapshot: sample } })).toBeNull();
  expect(review(host, args, { ...raw, observation: { source, snapshot: changed } })).toBeNull();
  expect(review(host, args, { ...raw, answer: "invented" })).toBeNull();
  expect(review(host, args, { ...raw, failure: "timeout" })).toBeNull();
});

it("avoids reads when cancelled or out of scope", async () => {
  const get = vi.fn(async () => null);
  await expect(read({ get }, host, { scopeAlias: "elsewhere" }, signal)).rejects.toThrow();
  await expect(read({ get }, host, args, AbortSignal.abort())).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
});

it("distinguishes malformed data, scope mismatch and typed failures", async () => {
  expect((await collect({ ...sample, bands: bands.slice(0, 1) })).failure).toBe("malformed");
  expect((await collect({ ...sample, windowStart: 1699999999 })).failure).toBe("scope_mismatch");
  const get = async () => { throw Object.assign(Error("omit-me"), { reason: "timeout" }); };
  const raw = await read({ get }, host, args, signal);
  expect(review(host, args, raw)?.answer).toBe("Known completed bands only: unknown (timeout)");
  expect(JSON.stringify(raw)).not.toContain("omit-me");
});
