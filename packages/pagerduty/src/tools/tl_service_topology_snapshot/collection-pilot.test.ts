import { expect, it, vi } from "vitest";
import { read, review } from "./collection-pilot.js";

const host = { scopeAlias: "shift-blue", capturedAt: 1700003600 };
const args = { scopeAlias: host.scopeAlias };
const signal = new AbortController().signal;
const base = { ...host, basis: "supplied_selected_service_dependencies", selectionState: "complete", focusAliases: ["stock"] };
const stock = { alias: "stock", state: "complete", dependsOn: [] };
const cart = { alias: "cart", state: "complete", dependsOn: ["stock", "orders"] };
const orders = { alias: "orders", state: "complete", dependsOn: ["cart"] };
const snapshot = { ...base, services: [stock, orders, cart, { ...stock, alias: "mail" }] };
const collect = (value: unknown) => read({ get: async () => value }, host, args, signal);

it("preserves handoff_sketch observations and drops source notes", async () => {
  const raw = await collect({ snapshot, note: "private-fixture" });
  expect(JSON.stringify(raw)).not.toContain("private-fixture");
  expect(review(host, args, raw)?.answer).toBe("supplied paths only, complete, direct cart, all cart,orders, no observed path mail, cycles 1");
});
it("distinguishes partial_sketch from focus_alone", async () => {
  const partial = await collect({ snapshot: { ...base, services: [stock, { ...cart, state: "partial", dependsOn: ["stock"] }, { ...orders, state: "unavailable", dependsOn: [] }] } });
  expect(review(host, args, partial)?.answer).toBe("supplied paths only, partial, direct cart, all cart, no observed path orders, cycles 0");
  const limited = await collect({ snapshot: { ...base, services: [stock] } });
  expect(review(host, args, limited)?.answer).toBe("supplied paths only, complete, no non-focus services, cycles 0");
});
it("rejects dangling_alias and mismatched or forged evidence", async () => {
  const invalid = { ...base, services: [stock, cart] };
  expect(await collect({ snapshot: invalid })).toMatchObject({ failure: "malformed" });
  const other = { ...snapshot, scopeAlias: "other" };
  expect(await collect({ snapshot: other })).toMatchObject({ failure: "scope_mismatch" });
  const raw = await collect({ snapshot });
  for (const override of [{ snapshot: other }, { snapshot: invalid }, { source: "wrong" }, { answer: "ok" },
    { scope: { ...host, capturedAt: 1700003599 } }, { failure: "timeout" }]) {
    expect(review(host, args, { ...raw, ...override })).toBeNull();
  }
  expect(review(host, { scopeAlias: "other" }, raw)).toBeNull();
});
it("stops before reading on cancellation or invalid scope", async () => {
  const get = vi.fn();
  await expect(read({ get }, host, args, AbortSignal.abort())).rejects.toThrow();
  await expect(read({ get }, host, { scopeAlias: "other" }, signal)).rejects.toThrow();
  await expect(read({ get }, { ...host, capturedAt: -1 }, args, signal)).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
});
it.each(["timeout", "not_found", "access_denied", "rate_limited"])("retains typed %s without error text", async reason => {
  const get = async () => { throw Object.assign(Error("private"), { reason }); };
  const raw = await read({ get }, host, args, signal);
  expect(review(host, args, raw)).toEqual({ answer: "supplied paths only, unknown (" + reason + ")", reason });
});
