import { expect, it, vi } from "vitest";
import { read, review } from "./collection-pilot.js";

const host = {
  "scopeAlias": "demo",
  "currency": "USD",
  "windowStart": 1700000000,
  "windowEnd": 1700086400
};
const args = { currency: "USD" };
const source = "fixture:stripe/dispute_portfolio_review";
const first = { alias: "north", disputedMinor: 100, wonMinor: 60, lostMinor: 20,
  openMinor: 10, otherClosedMinor: 5, unknownMinor: 5 };
const second = { ...first, alias: "south", disputedMinor: 200, wonMinor: 100, lostMinor: 80 };
const data = { selectionState: "complete", rows: [first, second] };
const snapshot = { ...host, basis: "disjoint_normalized_historical_dispute_amounts", ...data };
const signal = new AbortController().signal;
const collect = (input: unknown) => read({ get: async () => input }, host, args, signal);

it("recomputes from scoped observations and rejects replacement answers and identities", async () => {
  const raw = await collect({ source, snapshot, note: "private-fixture" });
  expect(JSON.stringify(raw)).not.toContain("private-fixture");
  expect(review(host, args, raw)?.answer).toBe("Supplied disputes only: complete USD minor units, lost 100/260 adjudicated, open 20, other closed 10, unknown 10");
  expect(review(host, args, { ...raw, answer: "forged" })).toBeNull();
  expect(review(host, args, { ...raw, source: "other" })).toBeNull();
  expect(review(host, args, { ...raw, snapshot: { ...snapshot, currency: "EUR" } })).toBeNull();
  expect(review({ ...host, scopeAlias: "other" }, args, raw)).toBeNull();
  expect(review(host, { currency: "EUR" }, raw)).toBeNull();
});

it("keeps partial selection limits and excludes unresolved observations", async () => {
  const raw = await collect({ source, snapshot: { ...snapshot, ...{ selectionState: "partial", rows: [first] } } });
  expect(review(host, args, raw)?.answer).toBe("Supplied disputes only: partial USD minor units, lost 20/80 adjudicated, open 10, other closed 5, unknown 5");
});

it("rejects invalid projections and preserves a scope mismatch", async () => {
  const mismatch = await collect({ source, snapshot: { ...snapshot, scopeAlias: "elsewhere" } });
  expect(mismatch.state).toBe("scope_mismatch");
  const malformed = await collect({ source, snapshot: { ...snapshot, rows: [{ ...first, disputedMinor: 99 }] } });
  expect(malformed.state).toBe("malformed");
});

it("does not read after cancellation or on scope violations", async () => {
  const reader = { get: vi.fn() };
  await expect(read(reader, host, args, AbortSignal.abort())).rejects.toThrow();
  await expect(read(reader, host, { currency: "EUR" }, signal)).rejects.toThrow();
  expect(reader.get).not.toHaveBeenCalled();
});

it("retains typed failures without exception text", async () => {
  const raw = await read({ get: async () => { throw Object.assign(Error("private"), { reason: "timeout" }); } }, host, args, signal);
  expect(review(host, args, raw)?.answer).toBe("Supplied disputes only: unknown (timeout)");
  expect(JSON.stringify(raw)).not.toContain("private");
});
