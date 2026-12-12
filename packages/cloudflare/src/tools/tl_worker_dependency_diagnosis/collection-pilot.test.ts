import { expect, it, vi } from "vitest";
import { read, review } from "./collection-pilot.js";

const host = { scopeAlias: "lab", workerAlias: "dispatch", capturedAt: 1700000000 };
const args = { workerAlias: host.workerAlias };
const source = "fixture:cloudflare/worker_dependency_diagnosis";
const binding = { kind: "d1", alias: "primary", reference: { state: "known", alias: "store" } };
const lookup = { alias: "check", kind: "d1", requestedTargetAlias: "store", outcome: "found",
  returnedKind: "d1", returnedTargetAlias: "store" };
const sample = { ...host, basis: "supplied_worker_binding_target_observations",
  bindingsState: "complete", lookupsState: "complete",
  bindings: [binding, { ...binding, alias: "cache", kind: "kv_namespace" }],
  lookups: [lookup, { ...lookup, alias: "second", kind: "kv_namespace", returnedKind: "kv_namespace", returnedTargetAlias: "alternate" }] };
const signal = new AbortController().signal;
function collect(snapshot: unknown) {
  return read({ get: async () => ({ source, snapshot, note: "omit-me" }) }, host, args, signal);
}

it("recomputes the observed comparison and omits unrelated context", async () => {
  const raw = await collect(sample);
  expect(JSON.stringify(raw)).not.toContain("omit-me");
  expect(review(host, args, raw)?.answer).toBe("Identity only, health unknown: complete/complete, matched 1, missing 0, not found 0, mismatch 1, unresolved 0, excluded 0");
});

it("retains incomplete observations", async () => {
  const raw = await collect({ ...sample, lookupsState: "partial", lookups: [lookup] });
  expect(review(host, args, raw)?.answer).toBe("Identity only, health unknown: complete/partial, matched 1, missing 0, not found 0, mismatch 0, unresolved 1, excluded 0");
});

it("rejects tampered source, host, request, snapshot and supplied conclusions", async () => {
  const raw = await collect(sample);
  const changed = { ...sample, scopeAlias: "other" };
  expect(review({ ...host, scopeAlias: "other" }, args, raw)).toBeNull();
  expect(review(host, { workerAlias: "elsewhere" }, raw)).toBeNull();
  expect(review(host, args, { ...raw, observation: { source: "other", snapshot: sample } })).toBeNull();
  expect(review(host, args, { ...raw, observation: { source, snapshot: changed } })).toBeNull();
  expect(review(host, args, { ...raw, answer: "invented" })).toBeNull();
  expect(review(host, args, { ...raw, failure: "timeout" })).toBeNull();
});

it("avoids reads when cancelled or out of scope", async () => {
  const get = vi.fn(async () => null);
  await expect(read({ get }, host, { workerAlias: "elsewhere" }, signal)).rejects.toThrow();
  await expect(read({ get }, host, args, AbortSignal.abort())).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
});

it("distinguishes malformed data, scope mismatch and typed failures", async () => {
  expect((await collect({ ...sample, lookups: [lookup, lookup] })).failure).toBe("malformed");
  expect((await collect({ ...sample, scopeAlias: "other" })).failure).toBe("scope_mismatch");
  const get = async () => { throw Object.assign(Error("omit-me"), { reason: "timeout" }); };
  const raw = await read({ get }, host, args, signal);
  expect(review(host, args, raw)?.answer).toBe("Identity only, health unknown: unknown (timeout)");
  expect(JSON.stringify(raw)).not.toContain("omit-me");
});

it("can independently match the same requested alias for both target kinds", async () => {
  const lookups = sample.lookups.map(row => ({ ...row, returnedTargetAlias: "store" }));
  const raw = await collect({ ...sample, lookups });
  expect(review(host, args, raw)?.answer).toBe("Identity only, health unknown: complete/complete, matched 2, missing 0, not found 0, mismatch 0, unresolved 0, excluded 0");
});
