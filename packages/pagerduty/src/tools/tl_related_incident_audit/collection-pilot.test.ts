import { expect, it, vi } from "vitest";
import { read, review } from "./collection-pilot.js";

const host = { scopeAlias: "shift-blue", windowStart: 1700000000, windowEnd: 1700003600 };
const args = { scopeAlias: host.scopeAlias };
const signal = new AbortController().signal;
const base = { ...host, basis: "disjoint_distinct_candidate_pairs", selectionState: "complete" };
const day = { alias: "day", selectedPairs: 6, reviewedRelated: 3, reviewedSeparate: 2, unreviewed: 1 };
const night = { alias: "night", selectedPairs: 2, reviewedRelated: 0, reviewedSeparate: 2, unreviewed: 0 };
const snapshot = { ...base, rows: [day, night] };
const collect = (value: unknown) => read({ get: async () => value }, host, args, signal);

it("preserves shift_handoff observations and drops source notes", async () => {
  const raw = await collect({ snapshot, note: "private-fixture" });
  expect(JSON.stringify(raw)).not.toContain("private-fixture");
  expect(review(host, args, raw)?.answer).toBe("review labels only, complete selection, reviewed 7/8, related 3, separate 4, pending 1");
});
it("distinguishes partial_queue from awaiting_review", async () => {
  const partial = await collect({ snapshot: { ...base, selectionState: "partial", rows: [day] } });
  expect(review(host, args, partial)?.answer).toBe("review labels only, partial selection, reviewed 5/6, related 3, separate 2, pending 1");
  const limited = await collect({ snapshot: { ...base, rows: [{ ...night, reviewedSeparate: 0, unreviewed: 2 }] } });
  expect(review(host, args, limited)?.answer).toBe("review labels only, complete selection, reviewed 0/2, related 0, separate 0, pending 2");
});
it("rejects broken_partition and mismatched or forged evidence", async () => {
  const invalid = { ...base, rows: [{ ...day, selectedPairs: 3 }] };
  expect(await collect({ snapshot: invalid })).toMatchObject({ failure: "malformed" });
  const other = { ...snapshot, scopeAlias: "other" };
  expect(await collect({ snapshot: other })).toMatchObject({ failure: "scope_mismatch" });
  const raw = await collect({ snapshot });
  for (const override of [{ snapshot: other }, { snapshot: invalid }, { source: "wrong" }, { answer: "ok" },
    { scope: { ...host, windowEnd: 1700003599 } }, { failure: "timeout" }]) {
    expect(review(host, args, { ...raw, ...override })).toBeNull();
  }
  expect(review(host, { scopeAlias: "other" }, raw)).toBeNull();
});
it("stops before reading on cancellation or invalid scope", async () => {
  const get = vi.fn();
  await expect(read({ get }, host, args, AbortSignal.abort())).rejects.toThrow();
  await expect(read({ get }, host, { scopeAlias: "other" }, signal)).rejects.toThrow();
  await expect(read({ get }, { ...host, windowEnd: host.windowStart + 86401 }, args, signal)).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
});
it.each(["timeout", "not_found", "access_denied", "rate_limited"])("retains typed %s without error text", async reason => {
  const get = async () => { throw Object.assign(Error("private"), { reason }); };
  const raw = await read({ get }, host, args, signal);
  expect(review(host, args, raw)).toEqual({ answer: "review labels only, unknown (" + reason + ")", reason });
});
