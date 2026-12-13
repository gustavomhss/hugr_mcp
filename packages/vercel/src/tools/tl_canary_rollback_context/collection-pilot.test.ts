import { expect, it, vi } from "vitest";
import { read, review } from "./collection-pilot.js";
const host = { scopeAlias: "team-a", capturedAt: 1700000100, selectionAlias: "project-a" };
const args = { selectionAlias: "project-a" };
const path = "fixture:vercel/release-targets";
const known = (alias: string) => ({ state: "known", alias });
const stage = { alias: "pilot", target: known("blue"), trafficPercent: 0, status: "active" };
const lookup = { requestedAlias: "blue", outcome: "found", returnedAlias: "blue", status: "ready", createdAt: 1700000001 };
const input = {
  scopeAlias: "team-a", capturedAt: 1700000100, projectAlias: "project-a", basis: "supplied_release_target_references",
  releaseEnabled: true, releaseUpdatedAt: 1700000010, currentStage: known("pilot"),
  stages: { state: "complete", records: [stage] },
  aliases: { state: "complete", records: [{ alias: "preview", target: known("gold"), createdAt: 1700000005 }] },
  deployments: { state: "complete", records: [lookup, { ...lookup, requestedAlias: "gold", returnedAlias: "red" }] },
};

const signal = new AbortController().signal;
const collect = (value: unknown) => read({ get: async () => ({ source: path, input: value, note: "omit" }) }, host, args, signal);

it("recomputes findings from one scoped capture and omits notes", async () => {
  const result = await collect(input);
  expect(JSON.stringify(result)).not.toContain("omit");
  expect(review(host, args, result)?.answer).toBe("complete evidence, supported 1, gaps/mismatches 1, unknown 0, current setting 0%, routing unknown");
  expect(review(host, args, await collect({ ...input, deployments: { state: 'unavailable', records: [] } }))?.answer).toContain("unknown 2");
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
