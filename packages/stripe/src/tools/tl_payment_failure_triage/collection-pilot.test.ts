import { expect, it, vi } from "vitest";
import { read, review } from "./collection-pilot.js";

const host = { scopeAlias: "attempt-outcomes", windowStart: 1700000000, windowEnd: 1700003600 };
const args = { scopeAlias: host.scopeAlias };
const base = { ...host, basis: "disjoint_distinct_payment_attempts", selectionState: "complete" };
const early = { alias: "early", attempts: 11, succeeded: 8, failed: 1, pending: 2, unknown: 0 };
const late = { alias: "late", attempts: 6, succeeded: 2, failed: 3, pending: 0, unknown: 1 };
const valid = { snapshot: { ...base, rows: [early, late] } };
const signal = new AbortController().signal;

it("summarizes the scoped selection and discards the optional note", async () => {
  const get = vi.fn(async () => ({ ...valid, note: "private-fixture" }));
  const evidence = await read({ get }, host, args, signal);
  expect(get).toHaveBeenCalledExactlyOnceWith("fixture:stripe/attempt-outcomes", args, signal);
  expect(JSON.stringify(evidence)).not.toContain("private-fixture");
  expect(review(host, args, evidence)?.answer).toBe("Selected attempts only. complete selection, 4/14 resolved attempts failed, 2 pending, 1 unknown");
  expect(review(host, args, { ...evidence, answer: "forged" })).toBeNull();
  expect(review(host, args, { ...evidence, path: "fixture:other" })).toBeNull();
  expect(review(host, args, { ...evidence, result: { state: "observed", value: { snapshot: { ...base, windowEnd: 1700003601, rows: [early] } } } })).toBeNull();
  expect(review({ ...host, windowEnd: 1700003601 }, args, evidence)).toBeNull();
  expect(review(host, { scopeAlias: "other" }, evidence)).toBeNull();
});

it("keeps partial, missing, malformed and wrong-scope observations distinct", async () => {
  const check = async (value: unknown) => review(host, args, await read({ get: async () => value }, host, args, signal))?.answer;
  expect(await check({ snapshot: { ...base, selectionState: "partial", rows: [late] } }))
    .toBe("Selected attempts only. partial selection, 3/5 resolved attempts failed, 0 pending, 1 unknown");
  expect(await check({ snapshot: { ...base, rows: [{ ...early, succeeded: 0, failed: 0, pending: 11 }] } }))
    .toBe("Selected attempts only. complete selection, failure share unknown, 11 pending, 0 unknown");
  expect(await check({ snapshot: { ...base, rows: [{ ...late, attempts: 7 }] } }))
    .toBe("Selected attempts only. unavailable (malformed)");
  expect(await check({ snapshot: { ...base, windowEnd: 1700003601, rows: [early] } }))
    .toBe("Selected attempts only. unavailable (scope_mismatch)");
});

it("checks selection and cancellation before accessing the projection", async () => {
  const get = vi.fn(async () => valid);
  await expect(read({ get }, host, { scopeAlias: "other" }, signal)).rejects.toThrow();
  await expect(read({ get }, host, args, AbortSignal.abort())).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
});

it("preserves typed failures without publishing source exceptions", async () => {
  const get = async () => { throw Object.assign(Error("private-fixture"), { reason: "timeout" }); };
  const evidence = await read({ get }, host, args, signal);
  expect(JSON.stringify(evidence)).not.toContain("private-fixture");
  expect(review(host, args, evidence)?.answer).toBe("Selected attempts only. unavailable (timeout)");
  expect(review(host, args, { ...evidence, result: { state: "timeout", value: valid } })).toBeNull();
});
