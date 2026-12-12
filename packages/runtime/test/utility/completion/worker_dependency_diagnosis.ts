// Local synthetic host projection. No provider endpoint.
import { type Read, ReadFailure } from "../replay.js";

export const description = "Compare Worker binding references with supplied D1 and KV target identities.";
export const limitation = /Identity only, health unknown/;
export const host = { scopeAlias: "lab", workerAlias: "dispatch", capturedAt: 1700000000 };
const args = { workerAlias: host.workerAlias };
const path = "fixture:cloudflare/worker_dependency_diagnosis";
const query = { ...args };
const binding = { kind: "d1", alias: "primary", reference: { state: "known", alias: "store" } };
const lookup = { alias: "check", kind: "d1", requestedTargetAlias: "store", outcome: "found",
  returnedKind: "d1", returnedTargetAlias: "store" };
const sample = { ...host, basis: "supplied_worker_binding_target_observations",
  bindingsState: "complete", lookupsState: "complete",
  bindings: [binding, { ...binding, alias: "cache", kind: "kv_namespace" }],
  lookups: [lookup, { ...lookup, alias: "second", kind: "kv_namespace", returnedKind: "kv_namespace", returnedTargetAlias: "alternate" }] };
function projection(snapshot: object, extra = {}): Read {
  return { path, query, result: { source: path, snapshot, ...extra } };
}

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "same_alias", args, reads: [projection(sample, { note: "private-fixture" })],
    expected: "Identity only, health unknown: complete/complete, matched 1, missing 0, not found 0, mismatch 1, unresolved 0, excluded 0" },
  { name: "partial", args, reads: [projection({ ...sample, lookupsState: "partial", lookups: [lookup] })],
    expected: "Identity only, health unknown: complete/partial, matched 1, missing 0, not found 0, mismatch 0, unresolved 1, excluded 0" },
  { name: "missing", args, reads: [projection({ ...sample, bindings: [{ ...binding, reference: { state: "missing" } }], lookups: [] })],
    expected: "Identity only, health unknown: complete/complete, matched 0, missing 1, not found 0, mismatch 0, unresolved 0, excluded 0" },
  { name: "wrong_scope", args, reads: [projection({ ...sample, scopeAlias: "other" })],
    expected: "Identity only, health unknown: unknown (scope_mismatch)" },
  { name: "unavailable", args, reads: [{ path, query, result: new ReadFailure("unavailable") }],
    expected: "Identity only, health unknown: unknown (unavailable)" },
  { name: "timeout", args, reads: [{ path, query, result: new ReadFailure("timeout") }],
    expected: "Identity only, health unknown: unknown (timeout)" },
];
