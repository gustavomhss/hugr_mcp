// One synthetic, host-normalized projection at a fixed capture. No provider endpoint.
import { type Read, ReadFailure } from "../replay.js";

export const description = "Reconcile object counts and logical bytes across supplied aggregate pairs.";
export const limitation = /Integrity unknown/;
export const host = { scopeAlias: "sample", capturedAt: 180 };
const args = { scopeAlias: host.scopeAlias };
const path = "fixture:storage_compliance_snapshot";
const query = { ...args, capturedAt: "180" };
const declared = { state: "complete", objects: 4, logicalBytes: 80 };
const low = { alias: "low", declared, observed: { ...declared, objects: 3, logicalBytes: 60 } };
const high = { alias: "high", declared, observed: { ...declared, objects: 5, logicalBytes: 100 } };
const missing = { alias: "missing", declared, observed: { state: "unavailable", objects: null, logicalBytes: null } };
const full = { selectionState: "complete", rows: [low, high] };
function projection(fields: object, extra: object = {}): Read {
  return { path, query, result: { source: path, ...extra,
    snapshot: { ...host, basis: "supplied_disjoint_comparable_object_count_and_logical_bytes", ...fields } } };
}

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "comparison", args, reads: [projection(full, { note: "private-fixture" })],
    expected: "Integrity unknown. complete selection, differ 2/2, incomplete 0, shortfall/excess objects 1/1, logical bytes 20/20" },
  { name: "partial", args, reads: [projection({ selectionState: "partial", rows: [low, missing] })],
    expected: "Integrity unknown. partial selection, differ 1/1, incomplete 1, shortfall/excess objects 1/0, logical bytes 20/0" },
  { name: "missing", args, reads: [projection({ selectionState: "complete", rows: [missing] })],
    expected: "Integrity unknown. complete selection, no comparable pairs, incomplete 1" },
  { name: "wrong_capture", args, reads: [projection({ ...full, capturedAt: 181 })],
    expected: "Integrity unknown. scope_mismatch" },
  { name: "missing_source", args, reads: [{ path, query, result: new ReadFailure("not_found") }],
    expected: "Integrity unknown. not_found" },
  { name: "timeout", args, reads: [{ path, query, result: new ReadFailure("timeout") }],
    expected: "Integrity unknown. timeout" },
];
