import { expect, it, vi } from "vitest";
import { read, review } from "./collection-pilot.js";

const host = { scopeAlias: "validity-intervals", capturedAt: 1000, selectionAlias: "horizon-30" };
const args = { selectionAlias: host.selectionAlias };
const source = "fixture:vercel/validity-intervals";
const signal = new AbortController().signal;
const input = {
  scopeAlias: host.scopeAlias,
  basis: "supplied_x509_validity_intervals", asOf: 1000, reviewHorizonSeconds: 30,
  selectionState: "complete", rows: [
    { alias: "a", state: "complete", notBefore: 990, notAfter: 1000 },
  ],
};
const sample = (data: unknown) => read({ get: async () => ({ source, input: data, note: "private-fixture" }) },
  host, args, signal);

it("recomputes validity-intervals from scoped observations without private fields", async () => {
  const raw = await sample(input);
  expect(JSON.stringify(raw)).not.toContain("private-fixture");
  expect(review(host, args, raw)?.answer).toBe("complete selection, 0 expired, 0 future, 1 within 30s, 0 beyond, 0 incomplete, intervals only");
  expect(review(host, args, { ...raw, answer: "forged" })).toBeNull();
  expect(review(host, args, { ...raw, input: { ...input, reviewHorizonSeconds: 31 } })).toBeNull();
  expect(review(host, args, { ...raw, source: "fixture:other" })).toBeNull();
  expect(review({ ...host, capturedAt: 1234 }, args, raw)).toBeNull();
});

it("keeps malformed observations and scope mismatches distinct", async () => {
  expect(review(host, args, await sample({ ...input, rows: [] }))?.answer).toContain("malformed");
  expect(review(host, args, await sample({ ...input, reviewHorizonSeconds: 31 }))?.answer).toContain("scope_mismatch");
});

it("rejects an unapproved selection and cancellation before any read", async () => {
  const get = vi.fn(async () => null);
  await expect(read({ get }, host, { selectionAlias: "other" }, signal)).rejects.toThrow();
  await expect(read({ get }, host, args, AbortSignal.abort())).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
});

it("preserves a typed failure without leaking the exception", async () => {
  const get = async () => { throw Object.assign(new Error("private"), { reason: "timeout" }); };
  const raw = await read({ get }, host, args, signal);
  expect(JSON.stringify(raw)).not.toContain("private");
  expect(review(host, args, raw)?.answer).toBe("unavailable:timeout, intervals only");
});
