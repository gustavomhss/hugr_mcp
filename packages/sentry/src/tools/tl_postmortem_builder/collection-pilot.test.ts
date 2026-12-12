import { expect, it, vi } from "vitest";
import { read, review } from "./collection-pilot.js";

const host = { scopeAlias: "store", capturedAt: 2000, reviewDurationAtLeastSeconds: 300 };
const args = { scopeAlias: host.scopeAlias };
const other = { scopeAlias: "other" };
const signal = new AbortController().signal;
const incident = (alias: string, resolvedAt: number | null, acknowledgedAt: number | null = 1050) =>
  ({ alias, detectedAt: 1000, acknowledgedAt, mitigatedAt: 1100, resolvedAt });
const complete = { selectionState: "complete", rows: [incident("one", 1300), incident("two", 1150)] };
const snapshot = { ...host, basis: "matching_software_incident_milestones", ...complete };
const collect = (value: unknown) => read({ get: async () => value }, host, args, signal);

it("recomputes the bounded comparison and excludes source notes", async () => {
  const get = vi.fn().mockResolvedValue({ snapshot, note: "private" });
  const data = await read({ get }, host, args, signal);
  expect(get.mock.calls).toEqual([["fixture:incidents", { scopeAlias: "store", capturedAt: "2000", reviewDurationAtLeastSeconds: "300" }, signal]]);
  expect(data).toEqual({ scope: host, snapshot });
  expect(review(host, args, data)?.answer).toBe(
    "selected incidents only: complete selection, 1/2 comparable at least 300s, missing endpoints 0, inconsistent 0, incomplete milestones 0");
  expect(review(host, args, { ...data, answer: "forged" })).toBeNull();
  expect(review(host, args, { ...data, snapshot: { ...snapshot, capturedAt: 3000 } })).toBeNull();
  expect(review({ ...host, capturedAt: 3000 }, args, data)).toBeNull();
  expect(review(host, other, data)).toBeNull();
});

it("retains partial and indeterminate observations", async () => {
  const partial = await collect({ snapshot: { ...snapshot, ...{ selectionState: "partial", rows: [incident("one", 1350, null), incident("two", null)] } } });
  expect(review(host, args, partial)?.answer).toBe(
    "selected incidents only: partial selection, 1/1 comparable at least 300s, missing endpoints 1, inconsistent 0, incomplete milestones 2");
  const missing = await collect({ snapshot: { ...snapshot, ...{ selectionState: "complete", rows: [incident("late", 2100), incident("early", 1090)] } } });
  expect(review(host, args, missing)?.answer).toBe(
    "selected incidents only: complete selection, no comparable durations, missing endpoints 0, inconsistent 2, incomplete milestones 0");
});

it("rejects invalid observations, wrong scope and contradictory evidence", async () => {
  const invalid = { ...snapshot, ...{ ...complete, rows: [incident("one", 1200), incident("one", 1400)] } };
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
