import { expect, it, vi } from "vitest";
import { read, review } from "./acquisition.js";

const host = { scopeAlias: "demo", endAt: 1000, seconds: 100, functions: ["a", "b"] };
const args = { endAt: 1000 };
const a = { alias: "a", executions: 10, errors: 5 };
const b = { alias: "b", executions: 90, errors: 1 };
const previous = { startAt: 800, endAt: 900, state: "complete", records: [a, b] };
const current = { startAt: 900, endAt: 1000, state: "complete", records: [{ ...b, errors: 0 }, { ...a, errors: 3 }] };
const windows = { scopeAlias: "demo", previous, current };
const signal = new AbortController().signal;
const lookup = (patch: object) => read({ get: async () => ({
  windows: { ...windows, current: { ...current, ...patch } },
}) }, host, args, signal);

it("weights invocations across aliases and discards outer fixture metadata", async () => {
  const get = vi.fn(async () => ({ windows, note: "private" }));
  const raw = await read({ get }, host, args, signal);
  expect(get).toHaveBeenCalledExactlyOnceWith("fixture:function-error-windows", {
    scopeAlias: "demo", functions: "a,b", seconds: "100", endAt: "1000",
  }, signal);
  expect(JSON.stringify(raw)).not.toContain("private");
  expect(review(host, args, raw)).toMatchObject({
    previous: { observedPercent: 6 }, current: { observedPercent: 3 }, deltaPp: -3,
  });
});

it("checks the exact authorized request and ordered windows before reading", async () => {
  const get = vi.fn();
  for (const patch of [{ seconds: 500 }, { seconds: 0 }, { functions: ["a", "a"] }, { functions: [] }]) {
    await expect(read({ get }, { ...host, ...patch }, args, signal)).rejects.toThrow();
  }
  for (const patch of [{ endAt: 999 }, { scopeAlias: "other" }, { functions: ["a"] }]) {
    await expect(read({ get }, host, { ...args, ...patch }, signal)).rejects.toThrow();
  }
  expect(get).not.toHaveBeenCalled();
});

it.each([
  [{ state: "partial" }, 2, 3],
  [{ state: "unavailable", records: [] }, 0, null],
  [{ records: [a, { ...b, errors: null }] }, 1, 50],
  [{ records: [a, { ...b, executions: null }] }, 1, 50],
  [{ records: [a, b].map(r => ({ ...r, executions: 0, errors: 0 })) }, 2, null],
] as const)("retains coverage without comparing incomplete or empty denominators", async (patch, pairs, observedPercent) => {
  const reviewed = review(host, args, await lookup(patch));
  expect(reviewed).toMatchObject({ current: { pairs, observedPercent }, deltaPp: null });
  expect(reviewed?.answer).toContain("delta=unknown");
});

it.each([
  { startAt: 899 }, { endAt: 1001 }, { records: [a] }, { records: [a, { ...b, alias: "c" }] },
])("rejects mismatched interval or function selection", async patch => {
  expect((await lookup(patch)).result).toStrictEqual({ state: "scope_mismatch" });
});

it.each([
  { state: "unexpected" }, { records: [a, a] }, { state: "unavailable" },
  { records: [a, { ...b, errors: 91 }] }, { records: [{ ...a, executions: 1_000_000_001 }, b] },
  { records: [{ ...a, errors: -1 }, b] }, { records: [{ ...a, extra: true }, b] },
])("rejects malformed summaries", async patch => {
  expect((await lookup(patch)).result).toStrictEqual({ state: "malformed" });
});

it("checks nested bindings and strict evidence again during review", async () => {
  const raw = await lookup({});
  for (const patch of [{ seconds: 90 }, { functions: ["a"] }, { scopeAlias: "other" }, { endAt: 1001 }]) {
    expect(review({ ...host, ...patch }, args, raw)).toBeNull();
  }
  expect(review(host, { endAt: 999 }, raw)).toBeNull();
  expect(review(host, args, { ...raw, answer: "forged" })).toBeNull();
  for (const patch of [{ scopeAlias: "other" }, { previous: current }, { answer: "forged" },
    { previous: { ...previous, state: "unknown" } }]) {
    const result = { state: "observed", value: { ...windows, ...patch } };
    expect(review(host, args, { ...raw, result })).toBeNull();
  }
});

it("reports only the typed failure and still binds its request", async () => {
  const get = async () => { throw Object.assign(Error("private"), { reason: "timeout" }); };
  const raw = await read({ get }, host, args, signal);
  expect(raw.result).toStrictEqual({ state: "timeout" });
  expect(review(host, args, raw)?.answer).toContain("unavailable: timeout");
  expect(review(host, args, { ...raw, target: { endAt: 999 } })).toBeNull();
});

it("respects cancellation before and during the fixture read", async () => {
  const c = new AbortController();
  const get = vi.fn(async () => { c.abort(); return { windows }; });
  await expect(read({ get }, host, args, c.signal)).rejects.toMatchObject({ name: "AbortError" });
  await expect(read({ get }, host, args, c.signal)).rejects.toMatchObject({ name: "AbortError" });
  expect(get).toHaveBeenCalledTimes(1);
});
