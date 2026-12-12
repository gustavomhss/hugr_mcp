// Synthetic host projection of a normalized offline snapshot. No Stripe endpoint.
import { type Read, ReadFailure } from "../replay.js";

export const description = "Reconcile historical dispute outcome amounts by currency.";
export const limitation = /Supplied disputes only/;
export const host = {
  "scopeAlias": "demo",
  "currency": "USD",
  "windowStart": 1700000000,
  "windowEnd": 1700086400
};
const args = { currency: host.currency };
const path = "fixture:stripe/dispute_portfolio_review";
const query = { scopeAlias: "demo", currency: "USD" };
const first = { alias: "north", disputedMinor: 100, wonMinor: 60, lostMinor: 20,
  openMinor: 10, otherClosedMinor: 5, unknownMinor: 5 };
const second = { ...first, alias: "south", disputedMinor: 200, wonMinor: 100, lostMinor: 80 };
const data = { selectionState: "complete", rows: [first, second] };
const snapshot = { ...host, basis: "disjoint_normalized_historical_dispute_amounts" };
function sample(fields: object, extra: object = {}): Read {
  return { path, query, result: { source: path, snapshot: { ...snapshot, ...fields }, ...extra } };
}

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "weighted", args, reads: [sample(data, { note: "private-fixture" })],
    expected: "Supplied disputes only: complete USD minor units, lost 100/260 adjudicated, open 20, other closed 10, unknown 10" },
  { name: "partial", args, reads: [sample({ selectionState: "partial", rows: [first] })],
    expected: "Supplied disputes only: partial USD minor units, lost 20/80 adjudicated, open 10, other closed 5, unknown 5" },
  { name: "open", args, reads: [sample({ ...data, rows: [{ ...first, wonMinor: 0, lostMinor: 0, openMinor: 90 }] })],
    expected: "Supplied disputes only: complete USD minor units, lost unknown (0 adjudicated), open 90, other closed 5, unknown 5" },
  { name: "wrong_scope", args, reads: [sample({ ...data, scopeAlias: "other" })],
    expected: "Supplied disputes only: unknown (scope_mismatch)" },
  { name: "source_failure", args, reads: [{ path, query, result: new ReadFailure("unavailable") }],
    expected: "Supplied disputes only: unknown (unavailable)" },
  { name: "timeout", args, reads: [{ path, query, result: new ReadFailure("timeout") }],
    expected: "Supplied disputes only: unknown (timeout)" },
];
