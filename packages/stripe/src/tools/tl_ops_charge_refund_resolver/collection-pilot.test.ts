import { expect, it, vi } from "vitest";
import { read, review } from "./collection-pilot.js";

const host = {
  "scopeAlias": "demo",
  "currency": "USD",
  "capturedAt": 1700086400
};
const args = { currency: "USD" };
const source = "fixture:stripe/ops_charge_refund_resolver";
const first = { alias: "first", capturedMinor: 100, expectedRefundMinor: 60 };
const second = { ...first, alias: "second" };
const data = { selectionState: "complete", cases: [first, second] };
const coverage = [{ alias: "first", state: "complete" }, { alias: "second", state: "complete" }];
const records = [
  { alias: "a", charge: "first", status: "confirmed", amount: 15 },
  { alias: "b", charge: "first", status: "pending", amount: 20 },
  { alias: "c", charge: "first", status: "confirmed", amount: 25 },
  { alias: "d", charge: "second", status: "confirmed", amount: 80 },
];
const snapshot = { ...host, ...data };
const observed = { ...host, source: source + "/refunds", coverage, records };
const signal = new AbortController().signal;
const collect = (input: unknown, refunds: unknown = observed) =>
  read({ get: async path => path === source ? input : refunds }, host, args, signal);

it("keeps missing coverage distinct from zero and rejects duplicates and unrelated records", async () => {
  const ledger = { source, snapshot };
  const missing = await collect(ledger, { ...observed, coverage: [], records: [] });
  expect(review(host, args, missing)?.answer).toContain("incomplete 2");
  const zero = await collect(ledger, { ...observed, records: [] });
  expect(review(host, args, zero)?.answer).toContain("confirmed 0 vs expected 120");
  expect((await collect(ledger, { ...observed, records: [...records, records[0]] })).state).toBe("malformed");
  expect((await collect(ledger, { ...observed, coverage: [...coverage, coverage[0]] })).state).toBe("malformed");
  expect((await collect(ledger, { ...observed, records: [{ ...records[0], charge: "other" }] })).state).toBe("malformed");
  expect((await collect(ledger, { ...observed, capturedAt: 100 })).state).toBe("scope_mismatch");
  expect(review(host, args, { ...zero, refunds: { ...observed, currency: "EUR" } })).toBeNull();
});

it("recomputes from scoped observations and rejects replacement answers and identities", async () => {
  const raw = await collect({ source, snapshot, note: "private-fixture" });
  expect(JSON.stringify(raw)).not.toContain("private-fixture");
  expect(review(host, args, raw)?.answer).toBe("Comparable refunds only: complete USD minor units, confirmed 120 vs expected 120, pending 20, below 1, above 1, incomplete 0, inconsistent 0");
  expect(review(host, args, { ...raw, answer: "forged" })).toBeNull();
  expect(review(host, args, { ...raw, source: "other" })).toBeNull();
  expect(review(host, args, { ...raw, snapshot: { ...snapshot, currency: "EUR" } })).toBeNull();
  expect(review({ ...host, scopeAlias: "other" }, args, raw)).toBeNull();
  expect(review(host, { currency: "EUR" }, raw)).toBeNull();
});

it("keeps partial selection limits and excludes unresolved observations", async () => {
  const raw = await collect({ source, snapshot: { ...snapshot, ...{ selectionState: "partial", cases: [first, { ...second, capturedMinor: null }] } } });
  expect(review(host, args, raw)?.answer).toBe("Comparable refunds only: partial USD minor units, confirmed 40 vs expected 60, pending 20, below 1, above 0, incomplete 1, inconsistent 0");
});

it("rejects invalid projections and preserves a scope mismatch", async () => {
  const mismatch = await collect({ source, snapshot: { ...snapshot, scopeAlias: "elsewhere" } });
  expect(mismatch.state).toBe("scope_mismatch");
  const malformed = await collect({ source, snapshot: { ...snapshot, cases: [first, first] } });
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
  expect(review(host, args, raw)?.answer).toBe("Comparable refunds only: unknown (timeout)");
  expect(JSON.stringify(raw)).not.toContain("private");
});
