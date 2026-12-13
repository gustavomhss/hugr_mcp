// Synthetic host projection, attested selection and aliases. No provider API.
import { type Read, ReadFailure } from "../replay.js";

export const description = "Compare selected item price changes and eligible supplied line subtotals independently.";
export const limitation = /Selected items and eligible lines only/;
export const host = { scopeAlias: "price-items", cutover: 1700000000, asOf: 1700003600, oldPriceId: "basic",
  target: { priceId: "plus", currency: "usd", unitAmountMinor: 400 } };
const args = { scopeAlias: host.scopeAlias };
const path = "fixture:stripe/price-items";
const query = args;
const { scopeAlias, ...base } = host;
const invoice = { priceId: "plus", periodStart: host.cutover, createdAt: host.asOf, currency: "usd",
  quantity: 2, subtotalMinor: 800, basis: "undiscounted_flat_subtotal" };
const item = { id: "first", beforePriceId: "basic", currentPriceId: "plus" };
const other = { ...item, id: "second" };
const old = { ...item, id: "third", currentPriceId: "basic" };
const firstLine = { itemId: "first", invoice };
const secondLine = { itemId: "second", invoice: { ...invoice, subtotalMinor: 799 } };
const table = (lines: unknown[]) => ({ scopeAlias, asOf: host.asOf, lines });
function projection(snapshot: unknown, extra = {}): Read {
  return { path, query, result: { scopeAlias, selectionState: "complete", snapshot, ...extra } };
}

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "line_checks", args, reads: [
    projection({ ...base, items: [item, other, old], invoices: table([secondLine, firstLine]) }, { note: "private-fixture" })],
    expected: "Selected items and eligible lines only. complete selection, 2/3 migrated, 0 excluded, 1/2 subtotals match" },
  { name: "partial", args, reads: [
    projection({ ...base, items: [{ ...old, currentPriceId: null }, item], invoices: table([firstLine]) }, { selectionState: "partial" })],
    expected: "Selected items and eligible lines only. partial selection, 1/1 migrated, 1 excluded, 1/1 subtotals match" },
  { name: "before_cutover", args, reads: [
    projection({ ...base, items: [item], invoices: table([{ ...firstLine, invoice: { ...invoice, periodStart: 1699999999 } }]) })],
    expected: "Selected items and eligible lines only. complete selection, 1/1 migrated, 0 excluded, no comparable subtotals" },
  { name: "future_line", args, reads: [
    projection({ ...base, items: [item], invoices: table([{ ...firstLine, invoice: { ...invoice, createdAt: 1700003601 } }]) })],
    expected: "Selected items and eligible lines only. unavailable (malformed)" },
  { name: "wrong_target", args, reads: [
    projection({ ...base, target: { ...host.target, unitAmountMinor: 500 }, items: [old], invoices: table([]) })],
    expected: "Selected items and eligible lines only. unavailable (scope_mismatch)" },
  { name: "timeout", args, reads: [{ path, query, result: new ReadFailure("timeout") }],
    expected: "Selected items and eligible lines only. unavailable (timeout)" },
];
