import { expect, it, vi } from "vitest";
import { read, review } from "./collection-pilot.js";
const host = { scopeAlias: "team-a", capturedAt: 1700000100, selectionAlias: "batch-a" };
const args = { selectionAlias: "batch-a" };
const path = "fixture:vercel/edge-comparison";
const reference = { alias: "base", state: "complete", digestAlias: "d1", itemCount: 2, updatedAt: 1700000050 };
const east = { ...reference, alias: "east", digestAlias: "d2", updatedAt: 1700000040, itemCount: 0 };
const west = { ...reference, alias: "west", updatedAt: 1700000060 };
const input = {
  scopeAlias: "team-a", capturedAt: 1700000100, comparisonAlias: "batch-a", basis: "supplied_comparable_edge_config_metadata",
  selectionState: "complete", reference, observations: [west, east],
};

const signal = new AbortController().signal;
const collect = (value: unknown) => read({ get: async () => ({ source: path, input: value, note: "omit" }) }, host, args, signal);

it("recomputes findings from one scoped capture and omits notes", async () => {
  const result = await collect(input);
  expect(JSON.stringify(result)).not.toContain("omit");
  expect(review(host, args, result)?.answer).toBe("complete metadata (digest/items delta/time delta s): east different/-2/-10, west same/0/10, propagation unknown");
  expect(review(host, args, await collect({ ...input, reference: { ...reference, digestAlias: null } }))?.answer).toContain("east unknown/-2/-10");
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
