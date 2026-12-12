import { expect, it, vi } from "vitest";
import { read, review } from "./collection-pilot.js";

const host = { scopeAlias: "price-items", cutover: 1700000000, asOf: 1700003600, oldPriceId: "basic",
  target: { priceId: "plus", currency: "usd", unitAmountMinor: 400 } };
const args = { scopeAlias: host.scopeAlias };
const { scopeAlias, ...base } = host;
const invoice = { priceId: "plus", periodStart: host.cutover, createdAt: host.asOf, currency: "usd",
  quantity: 2, subtotalMinor: 800, basis: "undiscounted_flat_subtotal" };
const item = { id: "first", beforePriceId: "basic", currentPriceId: "plus" };
const other = { ...item, id: "second" };
const old = { ...item, id: "third", currentPriceId: "basic" };
const firstLine = { itemId: "first", invoice };
const secondLine = { itemId: "second", invoice: { ...invoice, subtotalMinor: 799 } };
const table = (lines: unknown[]) => ({ scopeAlias, asOf: host.asOf, lines });
const valid = { scopeAlias, selectionState: "complete", snapshot: { ...base, items: [item, other, old], invoices: table([secondLine, firstLine]) } };
const signal = new AbortController().signal;

it("summarizes the scoped selection and discards the optional note", async () => {
  const get = vi.fn(async () => ({ ...valid, note: "private-fixture" }));
  const evidence = await read({ get }, host, args, signal);
  expect(get).toHaveBeenCalledExactlyOnceWith("fixture:stripe/price-items", args, signal);
  expect(JSON.stringify(evidence)).not.toContain("private-fixture");
  expect(review(host, args, evidence)?.answer).toBe("Selected items and eligible lines only. complete selection, 2/3 migrated, 0 excluded, 1/2 subtotals match");
  expect(review(host, args, { ...evidence, answer: "forged" })).toBeNull();
  expect(review(host, args, { ...evidence, path: "fixture:other" })).toBeNull();
  expect(review(host, args, { ...evidence, result: { state: "observed", value: { scopeAlias, selectionState: "complete", snapshot: { ...base, target: { ...host.target, unitAmountMinor: 500 }, items: [old], invoices: table([]) } } } })).toBeNull();
  expect(review({ ...host, asOf: 1700003601 }, args, evidence)).toBeNull();
  expect(review(host, { scopeAlias: "other" }, evidence)).toBeNull();
});

it("keeps partial, missing, malformed and wrong-scope observations distinct", async () => {
  const check = async (value: unknown) => review(host, args, await read({ get: async () => value }, host, args, signal))?.answer;
  expect(await check({ scopeAlias, selectionState: "partial", snapshot: { ...base, items: [{ ...old, currentPriceId: null }, item], invoices: table([firstLine]) } }))
    .toBe("Selected items and eligible lines only. partial selection, 1/1 migrated, 1 excluded, 1/1 subtotals match");
  expect(await check({ scopeAlias, selectionState: "complete", snapshot: { ...base, items: [item], invoices: table([{ ...firstLine, invoice: { ...invoice, periodStart: 1699999999 } }]) } }))
    .toBe("Selected items and eligible lines only. complete selection, 1/1 migrated, 0 excluded, no comparable subtotals");
  expect(await check({ scopeAlias, selectionState: "complete", snapshot: { ...base, items: [item], invoices: table([{ ...firstLine, invoice: { ...invoice, createdAt: 1700003601 } }]) } }))
    .toBe("Selected items and eligible lines only. unavailable (malformed)");
  expect(await check({ scopeAlias, selectionState: "complete", snapshot: { ...base, target: { ...host.target, unitAmountMinor: 500 }, items: [old], invoices: table([]) } }))
    .toBe("Selected items and eligible lines only. unavailable (scope_mismatch)");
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
  expect(review(host, args, evidence)?.answer).toBe("Selected items and eligible lines only. unavailable (timeout)");
  expect(review(host, args, { ...evidence, result: { state: "timeout", value: valid } })).toBeNull();
});

it("aligns independent line order by item alias and retains missing lines", async () => {
  const evidence = await read({ get: async () => valid }, host, args, signal);
  expect(review(host, args, evidence)?.findings?.items).toMatchObject([
    { id: "first", invoiceCheck: "matches" },
    { id: "second", invoiceCheck: "amount_mismatch" },
    { id: "third", invoiceCheck: "not_supplied", invoice: null },
  ]);
});

it("rejects ambiguous or unrelated lines during collection and independent review", async () => {
  for (const [invoices, reason] of [
    [table([firstLine, firstLine]), "malformed"],
    [table([{ ...firstLine, itemId: "fourth" }]), "malformed"],
    [{ ...table([firstLine]), scopeAlias: "other" }, "scope_mismatch"],
    [{ ...table([firstLine]), asOf: host.asOf - 1 }, "scope_mismatch"],
  ] as const) {
    const value = { ...valid, snapshot: { ...valid.snapshot, invoices } };
    const evidence = await read({ get: async () => value }, host, args, signal);
    expect(evidence.result.state).toBe(reason);
    expect(review(host, args, { ...evidence, result: { state: "observed", value } })).toBeNull();
  }
});

it("rejects duplicate item aliases and overlong host windows", async () => {
  const get = vi.fn(async () => ({ ...valid, snapshot: { ...base, items: [item, item], invoices: table([]) } }));
  await expect(read({ get }, { ...host, asOf: host.cutover + 86401 }, args, signal)).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
  expect((await read({ get }, host, args, signal)).result.state).toBe("malformed");
});
