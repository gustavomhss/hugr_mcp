import { expect, it, vi } from "vitest";
import { read, review } from "./collection-pilot.js";

const host = { scopeAlias: "creation-ages", capturedAt: 1000, selectionAlias: "age-60" };
const args = { selectionAlias: host.selectionAlias };
const source = "fixture:vercel/creation-ages";
const signal = new AbortController().signal;
const input = {
  scopeAlias: host.scopeAlias,
  basis: "supplied_sandbox_command_age", capturedAt: 1000, ageThresholdSeconds: 60,
  sandboxes: { state: "unavailable", records: [] },
  commands: { state: "complete", records: [
    { alias: "a", sandboxRef: { state: "unknown" }, status: "running", createdAt: 939, exitCode: null },
  ] },
};
const sample = (data: unknown) => read({ get: async () => ({ source, input: data, note: "private-fixture" }) },
  host, args, signal);

it("recomputes creation-ages from scoped observations without private fields", async () => {
  const raw = await sample(input);
  expect(JSON.stringify(raw)).not.toContain("private-fixture");
  expect(review(host, args, raw)?.answer).toBe("partial coverage, running above 60s 1/1 determinate, 0 unknown, 0 identity matches, creation age only");
  expect(review(host, args, { ...raw, answer: "forged" })).toBeNull();
  expect(review(host, args, { ...raw, input: { ...input, ageThresholdSeconds: 61 } })).toBeNull();
  expect(review(host, args, { ...raw, source: "fixture:other" })).toBeNull();
  expect(review({ ...host, capturedAt: 1234 }, args, raw)).toBeNull();
});

it("keeps malformed observations and scope mismatches distinct", async () => {
  expect(review(host, args, await sample({ ...input, ageThresholdSeconds: 0 }))?.answer).toContain("malformed");
  expect(review(host, args, await sample({ ...input, ageThresholdSeconds: 61 }))?.answer).toContain("scope_mismatch");
});

it("rejects an unapproved selection and cancellation before any read", async () => {
  const get = vi.fn(async () => null);
  await expect(read({ get }, host, { selectionAlias: "other" }, signal)).rejects.toThrow();
  await expect(read({ get }, host, args, AbortSignal.abort())).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
});

it("preserves a typed failure without leaking the exception", async () => {
  const get = async () => { throw Object.assign(new Error("private"), { reason: "timeout" }); };
  const raw = await read({ get }, host, args, signal);
  expect(JSON.stringify(raw)).not.toContain("private");
  expect(review(host, args, raw)?.answer).toBe("unavailable:timeout, creation age only");
});
