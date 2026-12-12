import { expect, it, vi } from "vitest";
import { read, review } from "./collection-pilot.js";
const host = { scopeAlias: "drains-a", capturedAt: 1700000100, selectionAlias: "drains-a" };
const args = { selectionAlias: "drains-a" };
const path = "fixture:vercel/drain-review";
const ok = { alias: "a", configState: "complete", enabledState: "enabled", sourceState: "present", probeState: "observed_success" };
const failed = { ...ok, alias: "b", enabledState: "disabled", probeState: "observed_failure" };
const input = { scopeAlias: "drains-a", capturedAt: 1700000100, selectionState: "complete", drains: [ok, failed] };

const signal = new AbortController().signal;
const collect = (value: unknown) => read({ get: async () => ({ source: path, input: value, note: "omit" }) }, host, args, signal);

it("recomputes findings from one scoped capture and omits notes", async () => {
  const result = await collect(input);
  expect(JSON.stringify(result)).not.toContain("omit");
  expect(review(host, args, result)?.answer).toBe("complete selection, positive 1, failed 1, disabled 0, no sources 0, unresolved 0, continuous delivery unknown");
  expect(review(host, args, await collect({ ...input, drains: [{ ...ok, probeState: 'not_tested' }] }))?.answer).toContain("unresolved 1");
});

it("rejects forged results, foreign sources, changed requests and stale observations", async () => {
  const result = await collect(input);
  for (const patch of [{ source: "fixture:other" }, { answer: "guess" }, { input: { ...input, capturedAt: 3 } },
    { input: { ...input, answer: "guess" } }, { failure: "timeout" }]) {
    expect(review(host, args, { ...result, ...patch })).toBeNull();
  }
  expect(review(host, { selectionAlias: "other" }, result)).toBeNull();
  expect(review({ ...host, scopeAlias: "foreign" }, args, result)).toBeNull();
});

it("fails before access when cancelled or outside policy", async () => {
  const get = vi.fn();
  await expect(read({ get }, host, args, AbortSignal.abort())).rejects.toThrow();
  await expect(read({ get }, host, { selectionAlias: "other" }, signal)).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
});

it("preserves typed failures and rejects malformed captures", async () => {
  const get = async () => { throw Object.assign(Error("internal"), { reason: "rate_limited" }); };
  expect(review(host, args, await read({ get }, host, args, signal))?.answer).toContain("unavailable:rate_limited");
  expect(await collect({ ...input, scopeAlias: "other" })).toMatchObject({ failure: "scope_mismatch" });
  expect(await collect({ ...input, extra: true })).toMatchObject({ failure: "malformed" });
});
