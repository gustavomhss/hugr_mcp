import { expect, it, vi } from "vitest";
import { read, review } from "./collection-pilot.js";

const host = { scopeAlias: "action-fields", capturedAt: 1700003600 };
const args = { scopeAlias: host.scopeAlias };
const base = { ...host, basis: "supplied_payment_action_observations", selectionState: "complete" };
const first = { alias: "one", status: "requires_action", paymentMethod: { kind: "none" },
  nextAction: { kind: "redirect_to_url", redirectUrl: "present", returnUrl: "absent" } };
const second = { ...first, alias: "two", nextAction: { kind: "none" } };
const third = { ...second, alias: "three", status: "other" };
const valid = { snapshot: { ...base, rows: [first, second, third] } };
const signal = new AbortController().signal;

it("summarizes the scoped selection and discards the optional note", async () => {
  const get = vi.fn(async () => ({ ...valid, note: "private-fixture" }));
  const evidence = await read({ get }, host, args, signal);
  expect(get).toHaveBeenCalledExactlyOnceWith("fixture:stripe/action-fields", args, signal);
  expect(JSON.stringify(evidence)).not.toContain("private-fixture");
  expect(review(host, args, evidence)?.answer).toBe("Field presence only. complete selection, 1 present, 1 absent, 0 unresolved, 1 other status");
  expect(review(host, args, { ...evidence, answer: "forged" })).toBeNull();
  expect(review(host, args, { ...evidence, path: "fixture:other" })).toBeNull();
  expect(review(host, args, { ...evidence, result: { state: "observed", value: { snapshot: { ...base, scopeAlias: "elsewhere", rows: [second] } } } })).toBeNull();
  expect(review({ ...host, capturedAt: 1700003601 }, args, evidence)).toBeNull();
  expect(review(host, { scopeAlias: "other" }, evidence)).toBeNull();
});

it("keeps partial, missing, malformed and wrong-scope observations distinct", async () => {
  const check = async (value: unknown) => review(host, args, await read({ get: async () => value }, host, args, signal))?.answer;
  expect(await check({ snapshot: { ...base, selectionState: "partial", rows: [first, { ...second, status: "unknown" }] } }))
    .toBe("Field presence only. partial selection, 1 present, 0 absent, 1 unresolved, 0 other status");
  expect(await check({ snapshot: { ...base, selectionState: "unavailable", rows: [] } }))
    .toBe("Field presence only. selection unavailable");
  expect(await check({ snapshot: { ...base, rows: [first, first] } }))
    .toBe("Field presence only. unavailable (malformed)");
  expect(await check({ snapshot: { ...base, scopeAlias: "elsewhere", rows: [second] } }))
    .toBe("Field presence only. unavailable (scope_mismatch)");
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
  expect(review(host, args, evidence)?.answer).toBe("Field presence only. unavailable (timeout)");
  expect(review(host, args, { ...evidence, result: { state: "timeout", value: valid } })).toBeNull();
});
