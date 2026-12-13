import { expect, it, vi } from "vitest";
import { read, review } from "./scope.js";

const host = { scopeAlias: "demo", periodStart: 100, periodEnd: 200, projects: ["a", "b"] };
const args = { periodStart: 100 };
const a = { alias: "a", chargeState: "complete", observedGrossMinor: 30, observedAddonMinor: 10, budgetMinor: 30 };
const b = { ...a, alias: "b", budgetMinor: 0 };
const ledger = {
  ...host, projects: [b, a], currency: "XTS", basis: "nonnegative_gross_charges", selectionState: "complete",
};
const signal = new AbortController().signal;
const lookup = (patch: object) => read({ get: async () => ({ ledger: { ...ledger, ...patch } }) }, host, args, signal);

it("reads the single local interval and totals integer gross without double-counting add-ons", async () => {
  const get = vi.fn(async () => ({ ledger, note: "private-fixture" }));
  const raw = await read({ get }, host, args, signal);
  expect(get).toHaveBeenCalledTimes(1);
  expect(get).toHaveBeenCalledWith("fixture:project-usage-ledger", {
    scopeAlias: "demo", periodStart: "100", periodEnd: "200", projects: "a,b",
  }, signal);
  expect(JSON.stringify(raw)).not.toContain("private-fixture");
  expect(review(host, args, raw)).toMatchObject({
    answer: "XTS minor units: observed gross=60, exact=60, complete=2/2, above budget=1/2 comparable. Synthetic ledger only",
    exactGrossMinor: 60, observedAddonMinor: 20, missing: [],
  });
});

it("retains a partial overage separately and identifies missing aliases", async () => {
  const raw = await lookup({ selectionState: "partial", projects: [{ ...b, chargeState: "partial" }] });
  expect(review(host, args, raw)).toMatchObject({
    answer: "XTS minor units: observed gross=30, exact=unknown, complete=0/2, above budget=unknown. Synthetic ledger only",
    missing: ["a"], counts: { observedPartialAboveBudget: 1, comparable: 0 }, exactGrossMinor: null,
  });
});

it("distinguishes unavailable observations from zero and suppresses exact totals on partial selection", async () => {
  const projects = [a, b].map(p => ({ ...p, chargeState: "unavailable", observedGrossMinor: null, observedAddonMinor: null }));
  expect(review(host, args, await lookup({ projects }))?.answer).toBe(
    "XTS minor units: observed gross=unknown, exact=unknown, complete=0/2, above budget=unknown. Synthetic ledger only",
  );
  expect(review(host, args, await lookup({ selectionState: "partial" }))).toMatchObject({
    observedGrossMinor: 60, exactGrossMinor: null,
  });
});

it.each([
  [{ ...host, periodEnd: 100 }, args], [{ ...host, projects: ["a", "a"] }, args],
  [{ ...host, projects: ["a,b"] }, args], [{ ...host, projects: [] }, args],
  [host, { periodStart: 101 }], [host, { ...args, projects: ["a"] }], [host, { ...args, scopeAlias: "foreign" }],
])("rejects invalid or unauthorized input before reading", async (config, target) => {
  const get = vi.fn();
  await expect(read({ get }, config, target, signal)).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
});

it.each([
  [{ periodEnd: 201 }, "scope_mismatch"], [{ periodStart: 101 }, "scope_mismatch"],
  [{ scopeAlias: "other" }, "scope_mismatch"], [{ currency: "XXX" }, "scope_mismatch"],
  [{ projects: [a, { ...b, alias: "c" }] }, "scope_mismatch"], [{ projects: [a] }, "incomplete"],
  [{ projects: [a, a] }, "malformed"], [{ projects: Array(25).fill(a) }, "malformed"],
  [{ projects: [a, { ...b, observedAddonMinor: 31 }] }, "malformed"],
  [{ projects: [a, { ...b, observedGrossMinor: -1 }] }, "malformed"],
  [{ projects: [a, { ...b, observedGrossMinor: 30.5 }] }, "malformed"],
  [{ projects: [a, { ...b, observedGrossMinor: 1_000_000_000_001 }] }, "malformed"],
  [{ projects: [a, { ...b, chargeState: "unavailable" }] }, "malformed"],
  [{ selectionState: "unknown" }, "malformed"], [{ basis: "net" }, "malformed"],
] as const)("rejects wrong scope and invalid data %#", async (patch, reason) => {
  const raw = await lookup(patch);
  expect(raw.result).toStrictEqual({ state: reason });
  expect(review(host, args, raw)?.answer).toBe("Synthetic ledger unavailable: " + reason);
});

it("checks evidence against the host, request and ledger constraints independently", async () => {
  const raw = await lookup({});
  for (const patch of [{ periodEnd: 201 }, { scopeAlias: "other" }, { projects: ["a", "c"] }]) {
    expect(review({ ...host, ...patch }, args, raw)).toBeNull();
  }
  expect(review(host, { periodStart: 101 }, raw)).toBeNull();
  expect(review(host, args, { ...raw, result: { state: "ok" } })).toBeNull();
  expect(review(host, args, { ...raw, answer: "wrong" })).toBeNull();
  for (const patch of [{ total: 111 }, { periodStart: 110 }, { currency: "XXX" }, { projects: [a] },
    { projects: [{ ...a, alias: "x" }, b] }, { projects: [a, { ...b, check: "ok" }] }]) {
    const result = { state: "observed", value: { ...ledger, ...patch } };
    expect(review(host, args, { ...raw, result })).toBeNull();
  }
});

it.each(["timeout", "rate_limited", "access_denied", "not_found", "unavailable"])(
  "retains only a typed failure %s", async reason => {
    const get = async () => { throw Object.assign(Error("private-fixture"), { reason }); };
    const raw = await read({ get }, host, args, signal);
    expect(raw.result).toStrictEqual({ state: reason });
    expect(review(host, args, raw)?.answer).toBe("Synthetic ledger unavailable: " + reason);
  },
);

it("propagates cancellation during and before the local read", async () => {
  const controller = new AbortController();
  const get = vi.fn(async () => { controller.abort(); return { ledger }; });
  await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  expect(get).toHaveBeenCalledTimes(1);
});
