import { expect, it, vi } from "vitest";
import { read, review } from "./collection-pilot.js";

const host = { scopeAlias: "manifest-overlap", capturedAt: 1000, selectionAlias: "manifest-overlap" };
const args = { selectionAlias: host.selectionAlias };
const source = "fixture:vercel/expected-events";
const signal = new AbortController().signal;
const input = {
  ...host, source, selectionState: "complete", rows: [{ alias: "a", events: ["a", "b", "c", "d", "e", "f"] }],
};
const present = ["x", "c", "d", "b", "a"].map(alias => ({ alias, status: "present" }));
const absent = ["e", "f"].map(alias => ({ alias, status: "confirmed_absent" }));
const observed = { ...host, source: "fixture:vercel/observed-subscriptions", selectionState: "complete",
  rows: [{ alias: "a", state: "complete", events: [...present, ...absent] }] };
const sample = (data: unknown, second: unknown = observed) => read({
  get: async path => path === source ? { ...data as object, note: "private-fixture" } : second,
}, host, args, signal);

it("requires explicit absence and rejects duplicate or foreign membership evidence", async () => {
  const omitted = { ...observed, rows: [{ ...observed.rows[0], events: present }] };
  expect(review(host, args, await sample(input, omitted))?.answer).toContain("overlap unknown");
  const duplicated = { ...observed, rows: [{ ...observed.rows[0], events: [...present, ...present] }] };
  expect(review(host, args, await sample(input, duplicated))?.answer).toContain("malformed");
  const wrong = { ...observed, scopeAlias: "other" };
  expect(review(host, args, await sample(input, wrong))?.answer).toContain("scope_mismatch");
  expect(review(host, args, { ...await sample(input), observations: wrong })).toBeNull();
});

it("retains the expected manifest when the second read fails", async () => {
  const get = async (path: string) => {
    if (path === source) return input;
    throw Object.assign(new Error("private"), { reason: "rate_limited" });
  };
  const raw = await read({ get }, host, args, signal);
  expect(raw).toMatchObject({ input, failure: "rate_limited" });
  expect(review(host, args, raw)?.answer).toContain("rate_limited");
});

it("recomputes manifest-overlap from scoped observations without private fields", async () => {
  const raw = await sample(input);
  expect(JSON.stringify(raw)).not.toContain("private-fixture");
  expect(review(host, args, raw)?.answer).toBe("complete selection, 1/1 comparable, 4 shared, 2 missing, 1 unexpected, 3/7 mismatched, supplied sets only");
  expect(review(host, args, { ...raw, answer: "forged" })).toBeNull();
  expect(review(host, args, { ...raw, input: { ...input, capturedAt: 1001 } })).toBeNull();
  expect(review(host, args, { ...raw, source: "fixture:other" })).toBeNull();
  expect(review({ ...host, capturedAt: 1234 }, args, raw)).toBeNull();
});

it("keeps malformed observations and scope mismatches distinct", async () => {
  expect(review(host, args, await sample({ ...input, rows: [{ ...input.rows[0], commonCount: 6 }] }))?.answer).toContain("malformed");
  expect(review(host, args, await sample({ ...input, capturedAt: 1001 }))?.answer).toContain("scope_mismatch");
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
  expect(review(host, args, raw)?.answer).toBe("unavailable:timeout, supplied sets only");
});
