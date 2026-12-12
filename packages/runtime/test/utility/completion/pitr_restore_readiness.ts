// One synthetic, host-normalized projection at a fixed capture. No provider endpoint.
import { type Read, ReadFailure } from "../replay.js";

export const description = "Compare selected times with supplied inclusive recovery intervals.";
export const limitation = /Recoverability unknown/;
export const host = { scopeAlias: "sample", capturedAt: 180 };
const args = { scopeAlias: host.scopeAlias };
const path = "fixture:pitr_restore_readiness";
const query = { ...args, capturedAt: "180" };
const targets = [{ alias: "first", at: 100 }, { alias: "gap", at: 120 }, { alias: "last", at: 150 }];
const first = { start: 90, end: 100 };
const full = { targets, intervalState: "complete", intervals: [first, { start: 140, end: 160 }] };
function projection(fields: object, extra: object = {}): Read {
  return { path, query, result: { source: path, ...extra,
    snapshot: { ...host, basis: "reported_recoverable_intervals", ...fields } } };
}

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "comparison", args, reads: [projection(full, { note: "private-fixture" })],
    expected: "Recoverability unknown. complete intervals, inside 2, outside 1, unknown 0" },
  { name: "partial", args, reads: [projection({ ...full, intervalState: "partial", intervals: [first] })],
    expected: "Recoverability unknown. partial intervals, inside 1, outside 0, unknown 2" },
  { name: "missing", args, reads: [projection({ targets, intervalState: "unavailable", intervals: [] })],
    expected: "Recoverability unknown. unavailable intervals, inside 0, outside 0, unknown 3" },
  { name: "wrong_capture", args, reads: [projection({ ...full, capturedAt: 181 })],
    expected: "Recoverability unknown. scope_mismatch" },
  { name: "missing_source", args, reads: [{ path, query, result: new ReadFailure("not_found") }],
    expected: "Recoverability unknown. not_found" },
  { name: "timeout", args, reads: [{ path, query, result: new ReadFailure("timeout") }],
    expected: "Recoverability unknown. timeout" },
];
