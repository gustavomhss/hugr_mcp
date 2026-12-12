// Synthetic local projection of bounded, anonymous observations.
import { type Read, ReadFailure } from "../replay.js";

export const description = "Count temporal review flags across supplied validity intervals at a fixed time.";
export const limitation = /intervals only/;
export const host = { scopeAlias: "validity-intervals", capturedAt: 1000, selectionAlias: "horizon-30" };
const args = { selectionAlias: host.selectionAlias };
const path = "fixture:vercel/validity-intervals";
const query = { ...host, capturedAt: String(host.capturedAt) };
const row = { alias: "current", state: "complete", notBefore: 900, notAfter: 1030 };
const expired = { ...row, alias: "past", notAfter: 999 };
const future = { ...row, alias: "future", notBefore: 1001 };
const later = { ...row, alias: "later", notAfter: 1031 };
const input = { scopeAlias: host.scopeAlias, asOf: host.capturedAt, reviewHorizonSeconds: 30,
  selectionState: "complete", basis: "supplied_x509_validity_intervals", rows: [row, expired, future, later] };
function sample(input: unknown, extra = {}): Read {
  return { path, query, result: { source: path, input, ...extra } };
}

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "all_classes", args, reads: [sample(input, { note: "private-fixture" })],
    expected: "complete selection, 1 expired, 1 future, 1 within 30s, 1 beyond, 0 incomplete, intervals only" },
  { name: "missing_end", args, reads: [sample({ ...input, selectionState: "partial", rows: [expired, { ...row, state: "partial", notAfter: null }] })],
    expected: "partial selection, 1 expired, 0 future, 0 within 30s, 0 beyond, 1 incomplete, intervals only" },
  { name: "both_endpoints", args, reads: [sample({ ...input, rows: [{ ...row, notBefore: 1000, notAfter: 1000 }] })],
    expected: "complete selection, 0 expired, 0 future, 1 within 30s, 0 beyond, 0 incomplete, intervals only" },
  { name: "reversed", args, reads: [sample({ ...input, rows: [{ ...row, notAfter: 899 }] })],
    expected: "unavailable:malformed, intervals only" },
  { name: "wrong_source", args, reads: [sample(input, { source: "fixture:other" })],
    expected: "unavailable:scope_mismatch, intervals only" },
  { name: "timeout", args, reads: [{ path, query, result: new ReadFailure("timeout") }],
    expected: "unavailable:timeout, intervals only" },
];
