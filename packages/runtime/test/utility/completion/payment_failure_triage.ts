// Synthetic host projection, attested selection and aliases. No provider API.
import { type Read, ReadFailure } from "../replay.js";

export const description = "Compare failed and resolved attempt counts while separating pending and unknown outcomes.";
export const limitation = /Selected attempts only/;
export const host = { scopeAlias: "attempt-outcomes", windowStart: 1700000000, windowEnd: 1700003600 };
const args = { scopeAlias: host.scopeAlias };
const path = "fixture:stripe/attempt-outcomes";
const query = args;
const base = { ...host, basis: "disjoint_distinct_payment_attempts", selectionState: "complete" };
const early = { alias: "early", attempts: 11, succeeded: 8, failed: 1, pending: 2, unknown: 0 };
const late = { alias: "late", attempts: 6, succeeded: 2, failed: 3, pending: 0, unknown: 1 };
function projection(snapshot: unknown, extra = {}): Read {
  return { path, query, result: { snapshot, ...extra } };
}

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "weighted", args, reads: [
    projection({ ...base, rows: [early, late] }, { note: "private-fixture" })],
    expected: "Selected attempts only. complete selection, 4/14 resolved attempts failed, 2 pending, 1 unknown" },
  { name: "partial", args, reads: [
    projection({ ...base, selectionState: "partial", rows: [late] })],
    expected: "Selected attempts only. partial selection, 3/5 resolved attempts failed, 0 pending, 1 unknown" },
  { name: "pending_only", args, reads: [
    projection({ ...base, rows: [{ ...early, succeeded: 0, failed: 0, pending: 11 }] })],
    expected: "Selected attempts only. complete selection, failure share unknown, 11 pending, 0 unknown" },
  { name: "invalid_total", args, reads: [
    projection({ ...base, rows: [{ ...late, attempts: 7 }] })],
    expected: "Selected attempts only. unavailable (malformed)" },
  { name: "wrong_window", args, reads: [
    projection({ ...base, windowEnd: 1700003601, rows: [early] })],
    expected: "Selected attempts only. unavailable (scope_mismatch)" },
  { name: "timeout", args, reads: [{ path, query, result: new ReadFailure("timeout") }],
    expected: "Selected attempts only. unavailable (timeout)" },
];
