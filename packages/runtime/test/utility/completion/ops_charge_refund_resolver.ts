// Synthetic host projection of a normalized offline snapshot. No Stripe endpoint.
import { type Read, ReadFailure } from "../replay.js";

export const description = "Compare confirmed refund totals against expectations and separate pending amounts.";
export const limitation = /Comparable refunds only/;
export const host = {
  "scopeAlias": "demo",
  "currency": "USD",
  "capturedAt": 1700086400
};
const args = { currency: host.currency };
const path = "fixture:stripe/ops_charge_refund_resolver";
const query = { scopeAlias: "demo", currency: "USD" };
const first = { alias: "first", capturedMinor: 100, expectedRefundMinor: 60 };
const second = { ...first, alias: "second" };
const data = { selectionState: "complete", cases: [first, second] };
const coverage = [{ alias: "first", state: "complete" }, { alias: "second", state: "complete" }];
const records = [
  { alias: "a", charge: "first", status: "confirmed", amount: 15 },
  { alias: "b", charge: "first", status: "pending", amount: 20 },
  { alias: "c", charge: "first", status: "confirmed", amount: 25 },
  { alias: "d", charge: "second", status: "confirmed", amount: 80 },
];
function observed(single = false): Read {
  const source = path + "/refunds";
  return { path: source, query, result: { source, ...host,
    coverage: single ? coverage.slice(0, 1) : coverage, records: single ? records.slice(0, 3) : records } };
}
const snapshot = host;
function sample(fields: object, extra: object = {}): Read {
  return { path, query, result: { source: path, snapshot: { ...snapshot, ...fields }, ...extra } };
}

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "offsets", args, reads: [sample(data, { note: "private-fixture" }), observed()],
    expected: "Comparable refunds only: complete USD minor units, confirmed 120 vs expected 120, pending 20, below 1, above 1, incomplete 0, inconsistent 0" },
  { name: "missing", args, reads: [sample({ selectionState: "partial", cases: [first, { ...second, capturedMinor: null }] }), observed()],
    expected: "Comparable refunds only: partial USD minor units, confirmed 40 vs expected 60, pending 20, below 1, above 0, incomplete 1, inconsistent 0" },
  { name: "inconsistent", args, reads: [sample({ ...data, cases: [{ ...first, capturedMinor: 50 }] }), observed(true)],
    expected: "Comparable refunds only: complete USD minor units, confirmed unknown vs expected unknown, pending unknown, below 0, above 0, incomplete 0, inconsistent 1" },
  { name: "wrong_scope", args, reads: [sample({ ...data, scopeAlias: "other" })],
    expected: "Comparable refunds only: unknown (scope_mismatch)" },
  { name: "source_failure", args, reads: [{ path, query, result: new ReadFailure("unavailable") }],
    expected: "Comparable refunds only: unknown (unavailable)" },
  { name: "timeout", args, reads: [{ path, query, result: new ReadFailure("timeout") }],
    expected: "Comparable refunds only: unknown (timeout)" },
];
