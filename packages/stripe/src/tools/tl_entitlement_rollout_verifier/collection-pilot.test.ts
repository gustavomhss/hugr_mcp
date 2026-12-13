import { expect, it, vi } from "vitest";
import { read, review } from "./collection-pilot.js";

const host = { scopeAlias: "entitlement-cohorts", capturedAt: 1700003600 };
const args = { scopeAlias: host.scopeAlias };
const base = { ...host, basis: "disjoint_unique_expected_recipients", selectionState: "complete" };
const north = { alias: "north", expectedRecipients: 10, present: 8, confirmedAbsent: 2, unknown: 0 };
const south = { alias: "south", expectedRecipients: 4, present: 2, confirmedAbsent: 1, unknown: 1 };
const valid = { snapshot: { ...base, cohorts: [north, south] } };
const signal = new AbortController().signal;

it("summarizes the scoped selection and discards the optional note", async () => {
  const get = vi.fn(async () => ({ ...valid, note: "private-fixture" }));
  const evidence = await read({ get }, host, args, signal);
  expect(get).toHaveBeenCalledExactlyOnceWith("fixture:stripe/entitlement-cohorts", args, signal);
  expect(JSON.stringify(evidence)).not.toContain("private-fixture");
  expect(review(host, args, evidence)?.answer).toBe("Selected recipients only. complete selection, 3/13 confirmed absent, 1 unknown of 14");
  expect(review(host, args, { ...evidence, answer: "forged" })).toBeNull();
  expect(review(host, args, { ...evidence, path: "fixture:other" })).toBeNull();
  expect(review(host, args, { ...evidence, result: { state: "observed", value: { snapshot: { ...base, capturedAt: 1700003601, cohorts: [north] } } } })).toBeNull();
  expect(review({ ...host, capturedAt: 1700003601 }, args, evidence)).toBeNull();
  expect(review(host, { scopeAlias: "other" }, evidence)).toBeNull();
});

it("keeps partial, missing, malformed and wrong-scope observations distinct", async () => {
  const check = async (value: unknown) => review(host, args, await read({ get: async () => value }, host, args, signal))?.answer;
  expect(await check({ snapshot: { ...base, selectionState: "partial", cohorts: [south] } }))
    .toBe("Selected recipients only. partial selection, 1/3 confirmed absent, 1 unknown of 4");
  expect(await check({ snapshot: { ...base, cohorts: [{ ...north, present: 0, confirmedAbsent: 0, unknown: 10 }] } }))
    .toBe("Selected recipients only. complete selection, absence share unknown, 10 unknown of 10");
  expect(await check({ snapshot: { ...base, cohorts: [{ ...north, present: 9 }] } }))
    .toBe("Selected recipients only. unavailable (malformed)");
  expect(await check({ snapshot: { ...base, capturedAt: 1700003601, cohorts: [north] } }))
    .toBe("Selected recipients only. unavailable (scope_mismatch)");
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
  expect(review(host, args, evidence)?.answer).toBe("Selected recipients only. unavailable (timeout)");
  expect(review(host, args, { ...evidence, result: { state: "timeout", value: valid } })).toBeNull();
});
