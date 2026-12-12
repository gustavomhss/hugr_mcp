import { expect, it, vi } from "vitest";
import { read, review } from "./collection-pilot.js";

const args = { scopeAlias: "release" };
const host = { ...args, capturedAt: 42 };
const banner = { alias: "banner", state: "disabled" };
const layout = { alias: "layout", state: "enabled" };
const baseline = { ...host, role: "baseline", selectionState: "complete", flags: [layout, banner] };
const current = { ...baseline, role: "current", flags: [{ ...banner, state: "confirmed_absent" }, layout] };
const signal = new AbortController().signal;
const collect = (next: unknown) => read({ get: vi.fn().mockResolvedValueOnce({ ...baseline, note: "omit" })
  .mockResolvedValueOnce(next) }, host, args, signal);

it("joins by UI alias across reordered manifests and keeps omissions unknown", async () => {
  const evidence = await collect(current);
  expect(JSON.stringify(evidence)).not.toContain("omit");
  expect(review(host, args, evidence)?.answer).toContain("matched 1, different 1 (banner), unknown 0");
  const missing = await collect({ ...current, flags: [layout] });
  expect(review(host, args, missing)?.answer).toContain("matched 1, different 0, unknown 1");
  const empty = await collect({ ...current, flags: [], selectionState: "partial" });
  expect(review(host, args, empty)?.answer).toContain("partial selection, matched 0, different 0, unknown 2");
});

it("rejects role swaps, other releases, duplicate aliases and forged findings", async () => {
  const result = await collect(current);
  for (const patch of [{ role: "baseline" }, { scopeAlias: "other" }, { capturedAt: 43 }]) {
    const changed = { ...current, ...patch };
    expect(await collect(changed)).toMatchObject({ failure: "scope_mismatch" });
    expect(review(host, args, { ...result, current: changed })).toBeNull();
  }
  expect(await collect({ ...current, flags: [banner, banner] })).toMatchObject({ failure: "malformed" });
  expect(await collect({ ...current, flags: [{ ...banner, alias: "other" }] })).toMatchObject({ failure: "malformed" });
  expect(review(host, args, { ...result, answer: "ok" })).toBeNull();
  expect(review(host, { scopeAlias: "other" }, result)).toBeNull();
});

it("does not read on cancellation or scope mismatch and stops on invalid baseline", async () => {
  const get = vi.fn().mockResolvedValue(current);
  await expect(read({ get }, host, args, AbortSignal.abort())).rejects.toThrow();
  await expect(read({ get }, host, { scopeAlias: "other" }, signal)).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
  expect(await read({ get }, host, args, signal)).toMatchObject({ failure: "scope_mismatch" });
  expect(get).toHaveBeenCalledTimes(1);
});

it("preserves baseline on current timeout without inferring differences", async () => {
  const get = vi.fn().mockResolvedValueOnce(baseline).mockRejectedValueOnce(Object.assign(Error(), { reason: "timeout" }));
  const result = await read({ get }, host, args, signal);
  expect(review(host, args, result)).toMatchObject({ baseline, answer: "unavailable:timeout, rollout readiness unknown" });
});
