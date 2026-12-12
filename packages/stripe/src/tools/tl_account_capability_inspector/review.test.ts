import { describe, expect, it, vi } from "vitest";
import { read, review } from "./review.js";

const host = { account: "acct_Test", capability: "transfers", livemode: false };
const args = { capability: host.capability };
const signal = new AbortController().signal;
const empty = { currently_due: [], past_due: [], eventually_due: [], pending_verification: [] };
const result = {
  object: "capability", id: host.capability, account: host.account, status: "inactive",
  requirements: { ...empty, currently_due: ["field_a", "field_b"], errors: [{ reason: "private" }] },
  future_requirements: { ...empty, currently_due: ["field_b", "field_c"] },
};
const collect = (patch: object = {}) => read({ get: async () => ({ ...result, ...patch }) }, host, args, signal);

describe("Stripe capability requirement comparison", () => {
  it("compares memberships with equal counts in one scoped lookup without emitting field names", async () => {
    const get = vi.fn().mockResolvedValue(result);
    const evidence = await read({ get }, host, args, signal);
    expect(get.mock.calls).toEqual([["/v1/accounts/acct_Test/capabilities/transfers", {}, signal]]);
    expect(JSON.stringify(evidence)).not.toMatch(/private|field_/);
    expect(review(host, args, evidence)).toEqual({
      answer: "inactive current/future/shared currently_due:2/2/1 past_due:0/0/0 eventually_due:0/0/0 pending_verification:0/0/0 snapshot only",
      status: "inactive", incomplete: false,
      counts: [
        { category: "currently_due", current: 2, future: 2, shared: 1 },
        { category: "past_due", current: 0, future: 0, shared: 0 },
        { category: "eventually_due", current: 0, future: 0, shared: 0 },
        { category: "pending_verification", current: 0, future: 0, shared: 0 },
      ],
    });
  });

  it("preserves null and missing lists as unknown on either side, independently of status", async () => {
    const evidence = await collect({ status: "active", requirements: { past_due: null, eventually_due: [] },
      future_requirements: { currently_due: [], past_due: [], eventually_due: [] } });
    expect(review(host, args, evidence)).toMatchObject({ incomplete: true,
      answer: "active current/future/shared currently_due:?/0/? past_due:?/0/? eventually_due:0/0/0 pending_verification:?/?/? snapshot only, ? unknown" });
    for (const future_requirements of [null, undefined]) {
      const data = await collect({ future_requirements });
      expect(data.observation?.lists.currently_due).toEqual({ current: [1, 2], future: null });
      expect(review(host, args, data)?.answer).toContain("currently_due:2/?/?");
    }
  });

  it("allows 12 distinct names per list while rejecting oversized and duplicate lists", async () => {
    const names = Array.from({ length: 12 }, (_, i) => "field_" + i);
    const data = await collect({ requirements: { past_due: names },
      future_requirements: { past_due: names.map(name => "other_" + name) } });
    expect(review(host, args, data)?.answer).toContain("past_due:12/12/0");
    for (const past_due of [["a", "a"], [...names, "more"], ["a".repeat(129)], [null], [" "], "bad"]) {
      expect((await collect({ requirements: { past_due } })).failure).toBe("malformed");
    }
  });

  it("rejects identity mismatches, expanded accounts, unknown statuses and invalid shapes", async () => {
    for (const patch of [{ account: "acct_Other" }, { id: "other" }]) {
      expect(await collect(patch)).toEqual({ scope: host, failure: "scope_mismatch", observation: null });
    }
    for (const patch of [{ object: "other" }, { account: { id: host.account } }, { status: "ok" },
      { livemode: true }, { future_requirements: [] }]) {
      expect(await collect(patch)).toEqual({ scope: host, failure: "malformed", observation: null });
    }
  });

  it.each(["timeout", "rate_limited", "not_found", "access_denied", "unavailable"])("sanitizes %s", async reason => {
    const get = async () => { throw Object.assign(new Error("private"), { reason }); };
    const data = await read({ get }, host, args, signal);
    expect(data).toEqual({ scope: host, failure: reason, observation: null });
    expect(review(host, args, data)).toEqual({ answer: "unavailable:" + reason, failure: reason });
  });

  it("rejects unauthorized and malformed inputs before reading", async () => {
    const get = vi.fn();
    for (const input of [{}, { capability: "other" }, { ...args, account: host.account }, { capability: "../" }]) {
      await expect(read({ get }, host, input, signal)).rejects.toThrow();
    }
    for (const patch of [{ livemode: true }, { account: "acct_../" }, { capability: "" }, { extra: 1 }]) {
      await expect(read({ get }, { ...host, ...patch }, args, signal)).rejects.toThrow();
    }
    expect(get).not.toHaveBeenCalled();
  });

  it("revalidates bindings, shape, coverage and alias assignment", async () => {
    const data = await collect();
    const observation = data.observation!, lists = observation.lists;
    expect(review({ ...host, account: "acct_Other" }, args, data)).toBeNull();
    expect(review(host, { capability: "other" }, data)).toBeNull();
    for (const patch of [{ answer: "ok" }, { scope: { ...host, livemode: true } }, { failure: "timeout" },
      { failure: "unknown", observation: null }, { observation: null }]) {
      expect(review(host, args, { ...data, ...patch })).toBeNull();
    }
    for (const patch of [{ id: "other" }, { account: "acct_Other" }, { status: "ok" }, { extra: true },
      { lists: {} }, { lists: { ...lists, other: lists.past_due } }]) {
      expect(review(host, args, { ...data, observation: { ...observation, ...patch } })).toBeNull();
    }
    for (const current of [[1, 1], [2], [1, 3], [0], ["foo"], undefined]) {
      const forged = { ...lists, currently_due: { current, future: [] } };
      expect(review(host, args, { ...data, observation: { ...observation, lists: forged } })).toBeNull();
    }
  });

  it("propagates cancellation during and before the call", async () => {
    const controller = new AbortController();
    const get = vi.fn(async () => { controller.abort(); return result; });
    for (let i = 0; i < 2; i++) {
      await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    }
    expect(get).toHaveBeenCalledTimes(1);
  });
});
