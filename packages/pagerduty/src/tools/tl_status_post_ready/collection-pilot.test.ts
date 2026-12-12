import { expect, it, vi } from "vitest";
import { read, review } from "./collection-pilot.js";

const host = { scopeAlias: "shift-blue", capturedAt: 1700003600 };
const args = { scopeAlias: host.scopeAlias };
const signal = new AbortController().signal;
const base = { ...host, basis: "supplied_software_status_update_schedule", selectionState: "complete" };
const first = { alias: "first", dueAt: 1700000010, state: "published", publishedAt: 1700000010 };
const next = { alias: "next", dueAt: 1700000020, state: "confirmed_not_published", publishedAt: null };
const snapshot = { ...base, rows: [first, next, { ...first, alias: "second", dueAt: 1700000005 }] };
const collect = (value: unknown) => read({ get: async () => value }, host, args, signal);

it("preserves update_round observations and drops source notes", async () => {
  const raw = await collect({ snapshot, note: "private-fixture" });
  expect(JSON.stringify(raw)).not.toContain("private-fixture");
  expect(review(host, args, raw)?.answer).toBe("schedule only, complete selection, on time 1, late 1, overdue 1, pending 0, unknown 0");
});
it("distinguishes partial_round from deadline_now", async () => {
  const partial = await collect({ snapshot: { ...base, selectionState: "partial", rows: [first, { ...next, state: "unknown" }] } });
  expect(review(host, args, partial)?.answer).toBe("schedule only, partial selection, on time 1, late 0, overdue 0, pending 0, unknown 1");
  const limited = await collect({ snapshot: { ...base, rows: [{ ...next, dueAt: host.capturedAt }] } });
  expect(review(host, args, limited)?.answer).toBe("schedule only, complete selection, on time 0, late 0, overdue 0, pending 1, unknown 0");
});
it("rejects future_publication and mismatched or forged evidence", async () => {
  const invalid = { ...base, rows: [{ ...first, publishedAt: host.capturedAt + 1 }] };
  expect(await collect({ snapshot: invalid })).toMatchObject({ failure: "malformed" });
  const other = { ...snapshot, scopeAlias: "other" };
  expect(await collect({ snapshot: other })).toMatchObject({ failure: "scope_mismatch" });
  const raw = await collect({ snapshot });
  for (const override of [{ snapshot: other }, { snapshot: invalid }, { source: "wrong" }, { answer: "ok" },
    { scope: { ...host, capturedAt: 1700003599 } }, { failure: "timeout" }]) {
    expect(review(host, args, { ...raw, ...override })).toBeNull();
  }
  expect(review(host, { scopeAlias: "other" }, raw)).toBeNull();
});
it("stops before reading on cancellation or invalid scope", async () => {
  const get = vi.fn();
  await expect(read({ get }, host, args, AbortSignal.abort())).rejects.toThrow();
  await expect(read({ get }, host, { scopeAlias: "other" }, signal)).rejects.toThrow();
  await expect(read({ get }, { ...host, capturedAt: -1 }, args, signal)).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
});
it.each(["timeout", "not_found", "access_denied", "rate_limited"])("retains typed %s without error text", async reason => {
  const get = async () => { throw Object.assign(Error("private"), { reason }); };
  const raw = await read({ get }, host, args, signal);
  expect(review(host, args, raw)).toEqual({ answer: "schedule only, unknown (" + reason + ")", reason });
});
