import { describe, expect, it, vi } from "vitest";
import { read, review } from "./review.js";

const host = {
  accountAlias: "test-account", region: "us-east-1", selection: "test-capacity",
  allocations: ["test-alpha", "test-beta", "test-gamma"],
};
const args = { selection: host.selection };
const signal = new AbortController().signal;
const a = { allocationId: "test-alpha", associationId: "test-binding-a" };
const b = { allocationId: "test-beta" };
const c = { allocationId: "test-gamma", associationId: "test-binding-c" };
const sample = (...addressesSet: object[]) => ({ addressesSet });
const collect = (body: unknown) => read({ get: async () => body }, host, args, signal);

describe("synthetic allocation binding counts", () => {
  it("reads only the three selected aliases and retains no binding IDs or extra metadata", async () => {
    const get = vi.fn(async () => sample(c, { ...b, tagSet: ["private-fixture"] }, a));
    const raw = await read({ get }, host, args, signal);
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith("DescribeAddresses", {
      "AllocationId.1": "test-alpha", "AllocationId.2": "test-beta", "AllocationId.3": "test-gamma",
    }, signal);
    expect(raw).toEqual({ ...host, source: "observed", rows: [
      { allocationId: "test-gamma", bindingIdReported: true },
      { allocationId: "test-beta", bindingIdReported: false },
      { allocationId: "test-alpha", bindingIdReported: true },
    ] });
    expect(review(host, args, raw)).toEqual({
      source: "observed", counts: { selected: 3, withId: 2, withoutId: 1, missing: 0, ambiguous: 0 },
      answer: "3 selected, 2 with binding ID, 1 without ID, 0 missing, 0 ambiguous. Spare capacity unknown.",
    });
  });

  it("rejects overrides, incomplete selections and unauthorized requests before a read", async () => {
    const get = vi.fn(async () => sample());
    for (const [scope, input] of [
      [{ ...host, region: "" }, args], [{ ...host, accountAlias: "unknown" }, args],
      [{ ...host, allocations: [] }, args], [{ ...host, allocations: [...host.allocations, "test-other"] }, args],
      [{ ...host, allocations: ["test-alpha", "test-beta", "test-beta"] }, args],
      [host, { selection: "test-other" }], [host, { ...args, region: "us-east-2" }], [host, {}],
    ]) {
      await expect(read({ get }, scope, input, signal)).rejects.toThrow();
    }
    expect(get).not.toHaveBeenCalled();
  });

  it("revalidates scope, shape, row identities and field types", async () => {
    const raw = await collect(sample(a));
    for (const patch of [
      { accountAlias: "test-other" }, { region: "us-east-2" }, { selection: "test-other" },
      { allocations: [...host.allocations].reverse() }, { source: "good" }, { source: "timeout" },
      { rows: [{ allocationId: "test-other", bindingIdReported: true }] }, { answer: "forged" },
      { rows: [{ ...b, bindingIdReported: "unknown" }] }, { rows: [{ ...b, bindingIdReported: true, extra: 0 }] },
      { rows: Array(7).fill({ ...b, bindingIdReported: true }) },
    ]) expect(review(host, args, { ...raw, ...patch })).toBeNull();
    expect(review(host, { selection: "test-other" }, raw)).toBeNull();
    expect(review({ ...host, extra: true }, args, raw)).toBeNull();
    expect(review(host, args, { ...host, source: "timeout", rows: [] })).toBeNull();
  });

  it.each([
    [sample(), 0, 0, 3, 0],
    [sample(a, b, b), 1, 0, 1, 1],
    [sample(a, { ...b, associationId: a.associationId }, c), 1, 0, 0, 2],
    [sample(a, { ...a, associationId: null }, b, c), 1, 1, 0, 1],
    [sample({ ...a, associationId: "" }, b, { ...c, associationId: null }), 0, 1, 0, 2],
    [sample(a, a, b, b, c, c), 0, 0, 0, 3],
  ] as const)("counts each selected alias exactly once %#", async (body, withId, withoutId, missing, ambiguous) => {
    expect(review(host, args, await collect(body))).toMatchObject({
      counts: { selected: 3, withId, withoutId, missing, ambiguous },
    });
  });

  it.each([
    [sample(a, { allocationId: "test-other" }), "identity_mismatch"],
    [sample({}), "malformed"], [sample({ ...a, associationId: 1 }), "malformed"],
    [sample(a, b, c, a, b, c, a), "malformed"], [{}, "malformed"],
    [{ ...sample(a), nextToken: "private-fixture" }, "malformed"],
  ] as const)("withholds counts on wrong or malformed evidence %#", async (body, source) => {
    const raw = await collect(body);
    expect(raw).toEqual({ ...host, source });
    expect(review(host, args, raw)).toEqual({
      source, answer: `Counts unavailable (${source}). Spare capacity unknown.`,
    });
  });

  it.each(["timeout", "rate_limited", "access_denied", "not_found", "other"])("sanitizes %s", async reason => {
    const get = async () => { throw Object.assign(new Error("private-fixture"), { reason }); };
    const raw = await read({ get }, host, args, signal);
    expect(raw).toEqual({ ...host, source: reason === "other" ? "unavailable" : reason });
  });

  it("propagates cancellation before and during the single read", async () => {
    const controller = new AbortController();
    const get = vi.fn(async () => { controller.abort(); return sample(a); });
    await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(get).toHaveBeenCalledTimes(1);
  });
});
