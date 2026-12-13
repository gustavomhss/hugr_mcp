import { expect, it, vi } from "vitest";
import { read, review } from "./operations.js";

const host = {
  projectRef: "abcdefghijklmnopqrst", functionId: "c77e45d9-360a-4b11-b834-23208ca23815",
  allowedSlug: "send-mail", asOfMs: 1_740_000_000_000,
};
const input = { slug: "send-mail", expectedVersion: 5 };
const row = {
  id: host.functionId, slug: input.slug, status: "THROTTLED", version: 4,
  created_at: host.asOfMs, updated_at: host.asOfMs, name: "private-name",
  entrypoint_path: "private-path", import_map: false, verify_jwt: true,
};
const signal = new AbortController().signal;
const lookup = (result: unknown) => read({ get: async () => result }, host, input, signal);

it("uses one metadata read, preserves false flags, and compares versions independently of status", async () => {
  const get = vi.fn(async () => row);
  const raw = await read({ get }, host, input, signal);
  expect(get).toHaveBeenCalledTimes(1);
  expect(get).toHaveBeenCalledWith("/v1/projects/abcdefghijklmnopqrst/functions/send-mail", {}, signal);
  expect(JSON.stringify(raw)).not.toContain("private");
  expect(review(host, input, raw)).toMatchObject({
    answer: "THROTTLED:v4:below:import_map=false:verify_jwt=true", versionDelta: -1,
    updatedAt: new Date(host.asOfMs).toISOString(),
  });
});

it("does not infer missing settings or convert version zero to absence", async () => {
  const raw = await lookup({ ...row, status: "REMOVED", version: 0, verify_jwt: undefined, import_map: undefined });
  expect(review(host, input, raw)?.answer).toBe("REMOVED:v0:below:import_map=unknown:verify_jwt=unknown");
});

it.each([
  [{ ...host, projectRef: "../other" }, input], [{ ...host, asOfMs: 123 }, input],
  [host, { ...input, projectRef: host.projectRef }], [host, { ...input, slug: "../body" }],
  [host, { ...input, slug: "other-function" }],
  [host, { ...input, slug: "a".repeat(65) }], [host, { ...input, expectedVersion: 0 }],
])("rejects invalid scope or request before reading", async (config, target) => {
  const get = vi.fn();
  await expect(read({ get }, config, target, signal)).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
});

it.each([
  [{ slug: "other" }, "identity_mismatch"],
  [{ id: "11234567-89ab-4cde-8fab-0123456789ab" }, "identity_mismatch"],
  [{ updated_at: host.asOfMs + 1 }, "invalid_chronology"],
  [{ updated_at: host.asOfMs - 1 }, "invalid_chronology"],
  [{ updated_at: 1_740_000_000 }, "malformed"],
  [{ status: "NEW" }, "malformed"], [{ version: -1 }, "malformed"],
  [{ version: Number.MAX_SAFE_INTEGER + 1 }, "malformed"], [{ import_map: "false" }, "malformed"],
  [{ name: undefined }, "malformed"],
] as const)("withholds incompatible metadata %j", async (patch, reason) => {
  const raw = await lookup({ ...row, ...patch });
  expect(raw.result).toStrictEqual({ state: reason });
  expect(review(host, input, raw)?.answer).toBe("unknown:" + reason);
});

it("revalidates every binding, chronology and strict shape during review", async () => {
  const raw = await lookup(row);
  if (raw.result.state !== "observed") throw new Error("missing metadata");
  for (const patch of [{ id: "11234567-89ab-4cde-8fab-0123456789ab" }, { slug: "another" },
    { updated_at: host.asOfMs + 1 }, { conclusion: "ready" }]) {
    const result = { ...raw.result, value: { ...raw.result.value, ...patch } };
    expect(review(host, input, { ...raw, result })).toBeNull();
  }
  for (const patch of [{ allowedSlug: "other-function" }, { projectRef: "tsrqponmlkjihgfedcba" }, { asOfMs: host.asOfMs + 1 },
    { functionId: "11234567-89ab-4cde-8fab-0123456789ab" }, { extra: true }]) {
    expect(review({ ...host, ...patch }, input, raw)).toBeNull();
  }
  expect(review(host, { ...input, expectedVersion: 4 }, raw)).toBeNull();
  expect(review(host, { ...input, slug: "other" }, raw)).toBeNull();
  expect(review(host, input, { ...raw, answer: "ready" })).toBeNull();
});

it.each(["timeout", "rate_limited", "not_found", "access_denied", "unavailable"])(
  "reports %s without exposing the error", async reason => {
    const get = async () => { throw Object.assign(new Error("private"), { reason }); };
    const raw = await read({ get }, host, input, signal);
    expect(raw.result).toStrictEqual({ state: reason });
    expect(review(host, input, raw)?.answer).toBe("unknown:" + reason);
  },
);

it("respects cancellation before and during the read", async () => {
  const controller = new AbortController();
  const get = vi.fn(async () => { controller.abort(); return row; });
  await expect(read({ get }, host, input, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  await expect(read({ get }, host, input, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  expect(get).toHaveBeenCalledTimes(1);
});
