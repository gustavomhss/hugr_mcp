import { expect, it, vi } from "vitest";
import { read, review } from "./collection-pilot.js";

const host = {
  "scopeAlias": "demo",
  "comparisonKey": "renewals",
  "baselineStart": 1700000000,
  "baselineEnd": 1700086400,
  "recentStart": 1700086400,
  "recentEnd": 1700172800,
  "minimumPopulation": 50,
  "increaseThresholdBasisPoints": 200
};
const args = { comparisonKey: "renewals" };
const source = "fixture:stripe/cancellation_spike_analysis";
const baseline = { state: "complete", population: 100, affected: 1 };
const rising = { alias: "monthly", baseline, recent: { ...baseline, population: 200, affected: 6 } };
const flat = { alias: "annual", baseline, recent: baseline };
const data = { selectionState: "complete", rows: [rising, flat] };
const snapshot = { ...host, basis: "start_cohort_cancelled_fraction", ...data };
const signal = new AbortController().signal;
const collect = (input: unknown) => read({ get: async () => input }, host, args, signal);

it("recomputes from scoped observations and rejects replacement answers and identities", async () => {
  const raw = await collect({ source, snapshot, note: "private-fixture" });
  expect(JSON.stringify(raw)).not.toContain("private-fixture");
  expect(review(host, args, raw)?.answer).toBe("Supplied cohorts only: complete, increase >=200bp in 1/2 comparable, incomplete 0, small 0");
  expect(review(host, args, { ...raw, answer: "forged" })).toBeNull();
  expect(review(host, args, { ...raw, source: "other" })).toBeNull();
  expect(review(host, args, { ...raw, snapshot: { ...snapshot, comparisonKey: "different" } })).toBeNull();
  expect(review({ ...host, scopeAlias: "other" }, args, raw)).toBeNull();
  expect(review(host, { comparisonKey: "different" }, raw)).toBeNull();
});

it("keeps partial selection limits and excludes unresolved observations", async () => {
  const raw = await collect({ source, snapshot: { ...snapshot, ...{ selectionState: "partial", rows: [flat, { ...rising, recent: { state: "unavailable", population: null, affected: null } }] } } });
  expect(review(host, args, raw)?.answer).toBe("Supplied cohorts only: partial, increase >=200bp in 0/1 comparable, incomplete 1, small 0");
});

it("rejects invalid projections and preserves a scope mismatch", async () => {
  const mismatch = await collect({ source, snapshot: { ...snapshot, scopeAlias: "elsewhere" } });
  expect(mismatch.state).toBe("scope_mismatch");
  const malformed = await collect({ source, snapshot: { ...snapshot, rows: [flat, flat] } });
  expect(malformed.state).toBe("malformed");
});

it("does not read after cancellation or on scope violations", async () => {
  const reader = { get: vi.fn() };
  await expect(read(reader, host, args, AbortSignal.abort())).rejects.toThrow();
  await expect(read(reader, host, { comparisonKey: "different" }, signal)).rejects.toThrow();
  expect(reader.get).not.toHaveBeenCalled();
});

it("retains typed failures without exception text", async () => {
  const raw = await read({ get: async () => { throw Object.assign(Error("private"), { reason: "timeout" }); } }, host, args, signal);
  expect(review(host, args, raw)?.answer).toBe("Supplied cohorts only: unknown (timeout)");
  expect(JSON.stringify(raw)).not.toContain("private");
});
