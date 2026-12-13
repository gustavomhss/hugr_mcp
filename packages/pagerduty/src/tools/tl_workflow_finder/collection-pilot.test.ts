import { expect, it, vi } from "vitest";
import { read, review } from "./collection-pilot.js";

const host = { comparisonKey: "v1", scopeAlias: "trial", capturedAt: 2000 };
const args = { comparisonKey: host.comparisonKey };
const other = { comparisonKey: "other" };
const signal = new AbortController().signal;
const pair = (alias: string, first: string, repeat: string) => ({ alias, first, repeat });
const pass = "observed_pass", fail = "observed_fail";
const complete = { selectionState: "complete", rows: [
  pair("a", pass, fail), pair("b", fail, pass), pair("c", fail, fail), pair("d", pass, pass),
] };
const snapshot = { ...host, basis: "supplied_matching_ordinary_rehearsal_criteria", ...complete };
const collect = (value: unknown) => read({ get: async () => value }, host, args, signal);

it("recomputes the bounded comparison and excludes source notes", async () => {
  const get = vi.fn().mockResolvedValue({ snapshot, note: "private" });
  const data = await read({ get }, host, args, signal);
  expect(get.mock.calls).toEqual([["fixture:rehearsals", { comparisonKey: "v1", scopeAlias: "trial", capturedAt: "2000" }, signal]]);
  expect(data).toEqual({ scope: host, snapshot });
  expect(review(host, args, data)?.answer).toBe(
    "rehearsals only, no readiness claim: complete selection, stable pass 1, stable fail 1, pass to fail 1, fail to pass 1, incomparable 0");
  expect(review(host, args, { ...data, answer: "forged" })).toBeNull();
  expect(review(host, args, { ...data, snapshot: { ...snapshot, capturedAt: 3000 } })).toBeNull();
  expect(review({ ...host, capturedAt: 3000 }, args, data)).toBeNull();
  expect(review(host, other, data)).toBeNull();
});

it("retains partial and indeterminate observations", async () => {
  const partial = await collect({ snapshot: { ...snapshot, ...{ selectionState: "partial", rows: [pair("a", pass, fail), pair("b", fail, "unknown")] } } });
  expect(review(host, args, partial)?.answer).toBe(
    "rehearsals only, no readiness claim: partial selection, stable pass 0, stable fail 0, pass to fail 1, fail to pass 0, incomparable 1");
  const missing = await collect({ snapshot: { ...snapshot, ...{ selectionState: "complete", rows: [pair("a", "not_executed", "inconclusive")] } } });
  expect(review(host, args, missing)?.answer).toBe(
    "rehearsals only, no readiness claim: complete selection, stable pass 0, stable fail 0, pass to fail 0, fail to pass 0, incomparable 1");
});

it("rejects invalid observations, wrong scope and contradictory evidence", async () => {
  const invalid = { ...snapshot, ...{ ...complete, rows: [pair("a", pass, fail), pair("a", pass, pass)] } };
  expect(await collect({ snapshot: invalid })).toEqual({ scope: host, failure: "malformed" });
  expect(review(host, args, { scope: host, snapshot: invalid })).toBeNull();
  expect(await collect({ snapshot: { ...snapshot, ...other } })).toEqual({ scope: host, failure: "scope_mismatch" });
  expect(review(host, args, { scope: host, snapshot, failure: "timeout" })).toBeNull();
});

it("checks scope and cancellation before reading", async () => {
  const get = vi.fn();
  await expect(read({ get }, host, other, signal)).rejects.toThrow();
  await expect(read({ get }, host, args, AbortSignal.abort())).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
});

it.each(["timeout", "not_found", "rate_limited", "access_denied", "unavailable"])("retains %s alone", async reason => {
  const get = vi.fn().mockRejectedValue(Object.assign(Error("private"), { reason }));
  const data = await read({ get }, host, args, signal);
  expect(data).toEqual({ scope: host, failure: reason });
  expect(review(host, args, data)?.answer).toContain("unavailable:" + reason);
});
