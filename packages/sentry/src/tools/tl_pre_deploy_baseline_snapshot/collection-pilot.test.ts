import { expect, it, vi } from "vitest";
import { read, review } from "./collection-pilot.js";

const host = { releaseAlias: "r7", environmentAlias: "stage", capturedAt: 2000, reviewAbove: 5 };
const args = { releaseAlias: host.releaseAlias };
const other = { releaseAlias: "other" };
const signal = new AbortController().signal;
const project = (alias: string, observedUnresolved: number | null, state = "complete") =>
  ({ alias, observedUnresolved, state });
const complete = { projects: [project("api", 5), project("web", 7)] };
const snapshot = { ...host, basis: "distinct_unresolved_issues", ...complete };
const collect = (value: unknown) => read({ get: async () => value }, host, args, signal);

it("recomputes the bounded comparison and excludes source notes", async () => {
  const get = vi.fn().mockResolvedValue({ snapshot, note: "private" });
  const data = await read({ get }, host, args, signal);
  expect(get.mock.calls).toEqual([["fixture:baseline", { releaseAlias: "r7", environmentAlias: "stage", capturedAt: "2000", reviewAbove: "5" }, signal]]);
  expect(data).toEqual({ scope: host, snapshot });
  expect(review(host, args, data)?.answer).toBe(
    "manifest only, no release approval: 2/2 complete, total 12, above 5 observed 1");
  expect(review(host, args, { ...data, answer: "forged" })).toBeNull();
  expect(review(host, args, { ...data, snapshot: { ...snapshot, capturedAt: 3000 } })).toBeNull();
  expect(review({ ...host, capturedAt: 3000 }, args, data)).toBeNull();
  expect(review(host, other, data)).toBeNull();
});

it("retains partial and indeterminate observations", async () => {
  const partial = await collect({ snapshot: { ...snapshot, ...{ projects: [project("api", 8, "partial"), project("web", null, "not_found")] } } });
  expect(review(host, args, partial)?.answer).toBe(
    "manifest only, no release approval: 0/2 complete, total unknown (at least 8), above 5 observed 1");
  const missing = await collect({ snapshot: { ...snapshot, ...{ projects: [project("api", null, "unavailable")] } } });
  expect(review(host, args, missing)?.answer).toBe(
    "manifest only, no release approval: 0/1 complete, total unknown, above 5 observed 0");
});

it("rejects invalid observations, wrong scope and contradictory evidence", async () => {
  const invalid = { ...snapshot, ...{ projects: [project("api", null)] } };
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
