import { expect, it, vi } from "vitest";
import { read, review } from "./collection-pilot.js";

const host = { scopeAlias: "shift-blue", capturedAt: 1700003600 };
const args = { scopeAlias: host.scopeAlias };
const signal = new AbortController().signal;
const base = { ...host, requiredFields: ["owner", "runbook"] };
const cart = { alias: "cart", teamAlias: "blue" };
const orders = { alias: "orders", teamAlias: null };
const manifest = { ...base, services: [cart, orders] };
const gap = { service: "cart", field: "runbook", state: "missing" };
const labels = { ...host, records: [
  { ...gap, service: "orders" }, gap,
  { service: "cart", field: "owner", state: "present" },
  { service: "orders", field: "owner", state: "missing" },
] };
const collect = (first: unknown, second: unknown = labels) => {
  const get = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second);
  return read({ get }, host, args, signal);
};

it("preserves handoff_gaps observations and drops source notes", async () => {
  const raw = await collect({ ...manifest, note: "private-fixture" });
  expect(JSON.stringify(raw)).not.toContain("private-fixture");
  expect(review(host, args, raw)?.answer).toBe("presence only, missing 3/4 known, unknown 0, gaps cart/runbook,orders/owner,orders/runbook");
});
it("distinguishes partial_matrix from no_observations", async () => {
  const partial = await collect({ ...base, services: [cart] }, { ...host, records: [gap] });
  expect(review(host, args, partial)?.answer).toBe("presence only, missing 1/1 known, unknown 1, gaps cart/runbook");
  const limited = await collect({ ...base, services: [orders] }, { ...host, records: [] });
  expect(review(host, args, limited)?.answer).toBe("presence only, unknown 2, no known fields");
});
it("joins by both aliases and preserves sparse coverage and explicit unknowns", async () => {
  const raw = await collect({ ...manifest, requiredFields: ["runbook", "owner"] },
    { ...host, records: [gap, { ...gap, field: "owner", state: "unknown" }] });
  expect(review(host, args, raw)).toMatchObject({ findings: { services: [
    { alias: "cart", fieldStates: ["missing", "unknown"] },
    { alias: "orders", fieldStates: ["unknown", "unknown"] },
  ] } });
});
it("rejects misaligned and mismatched or forged evidence", async () => {
  const invalid = { ...host, records: [{ ...gap, field: "extra" }] };
  expect(await collect(manifest, invalid)).toMatchObject({ failure: "malformed" });
  const other = { ...manifest, scopeAlias: "other" };
  expect(await collect(other)).toMatchObject({ failure: "scope_mismatch" });
  const stale = { ...labels, capturedAt: 1700003599 };
  expect(await collect(manifest, stale)).toMatchObject({ failure: "scope_mismatch" });
  const raw = await collect(manifest);
  for (const override of [{ manifest: other }, { labels: invalid }, { labels: stale },
    { source: "wrong" }, { manifestSource: "wrong" }, { answer: "ok" },
    { scope: { ...host, capturedAt: 1700003599 } }, { failure: "timeout" }]) {
    expect(review(host, args, { ...raw, ...override })).toBeNull();
  }
  expect(review(host, { scopeAlias: "other" }, raw)).toBeNull();
});
it("rejects duplicate manifest keys before requesting any labels", async () => {
  for (const invalid of [{ ...manifest, services: [cart, cart] }, { ...manifest, requiredFields: ["owner", "owner"] }]) {
    const get = vi.fn().mockResolvedValue(invalid);
    expect(await read({ get }, host, args, signal)).toMatchObject({ failure: "malformed" });
    expect(get).toHaveBeenCalledTimes(1);
  }
});
it("rejects duplicate and unselected pairs on read and replay", async () => {
  const raw = await collect(manifest);
  for (const records of [[gap, gap], [{ ...gap, service: "unselected" }]]) {
    const invalid = { ...host, records };
    expect(await collect(manifest, invalid)).toMatchObject({ failure: "malformed" });
    expect(review(host, args, { ...raw, labels: invalid })).toBeNull();
  }
});
it("retains only the manifest when labels time out", async () => {
  const get = vi.fn().mockResolvedValueOnce(manifest).mockRejectedValueOnce(Object.assign(Error(), { reason: "timeout" }));
  const raw = await read({ get }, host, args, signal);
  expect(raw).toMatchObject({ manifest, failure: "timeout" });
  expect(review(host, args, raw)?.answer).toBe("presence only, unknown (timeout)");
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
  expect(review(host, args, raw)).toEqual({ answer: "presence only, unknown (" + reason + ")", reason });
});
