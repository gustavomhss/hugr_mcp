import { describe, expect, it, vi } from "vitest";
import { read, review } from "./scope.js";

const args = { startAt: 100, cohortSeconds: 10 };
const host = { ...args, livemode: false, accountAlias: "test" };
const signal = new AbortController().signal;
const path = "/v1/issuing/authorizations";
const row = (created: number, status = "closed", id = "iauth_" + created) => ({
  created, status, id, object: "issuing.authorization", livemode: false, metadata: { note: "private" },
});
const page = (data: unknown[], has_more = false) => ({ data, has_more, object: "list", url: path });
const collect = (first: unknown, second: unknown = page([])) =>
  read({ get: vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second) }, host, args, signal);

describe("Issuing authorization test cohorts", () => {
  it("binds half-open queries, permits tied seconds and strips provider identities and details", async () => {
    const get = vi.fn().mockResolvedValueOnce(page([row(109), row(109, "pending", "iauth_B"), row(100)]))
      .mockResolvedValueOnce(page([row(119, "expired"), row(110, "reversed")]));
    const data = await read({ get }, host, args, signal);
    expect(get.mock.calls).toEqual([
      [path, { "created[gte]": "100", "created[lt]": "110", limit: "5" }, signal],
      [path, { "created[gte]": "110", "created[lt]": "120", limit: "5" }, signal],
    ]);
    expect(JSON.stringify(data)).not.toMatch(/iauth_|private|metadata/);
    expect(review(host, args, data)).toMatchObject({
      answer: "test snapshot only closed/expired/pending/reversed earlier:2/0/1/0 later:0/1/0/1",
      earlier: { total: 3 }, later: { total: 2 },
    });
  });

  it("reports a capped sample independently from a complete empty interval", async () => {
    const rows = [109, 108, 107, 106, 105].map(t => row(t));
    const data = await collect(page(rows, true));
    expect(review(host, args, data)).toMatchObject({
      earlier: { total: null, partial: true, counts: { closed: 5 } }, later: { total: 0, partial: false },
      answer: "test snapshot only closed/expired/pending/reversed earlier:5/0/0/0(partial, total unknown) later:0/0/0/0",
    });
  });

  it.each([
    [page([row(99)]), "scope_mismatch"], [page([row(110)]), "scope_mismatch"],
    [page([{ ...row(100), livemode: true }]), "scope_mismatch"],
    [page([row(100), row(100)]), "duplicate"],
    [page([row(100), row(109)]), "malformed"], [page([], true), "malformed"],
    [page([row(100, "unknown")]), "malformed"], [page([row(100, "closed", "other")]), "malformed"],
    [page([{ ...row(100), object: "other" }]), "malformed"],
    [{ ...page([]), url: "/other" }, "malformed"], [{ ...page([]), has_more: undefined }, "malformed"],
    [page(Array.from({ length: 6 }, (_, i) => row(109 - i))), "malformed"],
  ] as const)("rejects an unusable cohort without losing the other %#", async (first, failure) => {
    const data = await collect(first, page([row(110)]));
    expect(review(host, args, data)).toMatchObject({
      earlier: { failure, total: null, counts: null }, later: { total: 1 },
    });
  });

  it("invalidates both cohorts when one identity has contradictory creation times", async () => {
    const data = await collect(page([row(100)]), page([row(110, "closed", "iauth_100")]));
    expect(review(host, args, data)).toMatchObject({
      earlier: { failure: "duplicate", counts: null }, later: { failure: "duplicate", counts: null },
    });
  });

  it.each(["timeout", "access_denied", "rate_limited", "not_found", "unavailable"])("isolates %s", async reason => {
    const get = vi.fn().mockResolvedValueOnce(page([row(100)])).mockRejectedValueOnce(Object.assign(new Error("private"), { reason }));
    const data = await read({ get }, host, args, signal);
    expect(JSON.stringify(data)).not.toContain("private");
    expect(review(host, args, data)?.answer).toBe("test snapshot only closed/expired/pending/reversed earlier:1/0/0/0 later:unavailable:" + reason);
  });

  it("rejects unapproved scope, oversized intervals and time overflow before collection", async () => {
    const get = vi.fn();
    for (const patch of [{ startAt: 101 }, { cohortSeconds: 11 }, { extra: true }, { accountAlias: "test" }]) {
      await expect(read({ get }, host, { ...args, ...patch }, signal)).rejects.toThrow();
    }
    for (const patch of [{ startAt: -1 }, { startAt: 4102444790 }, { cohortSeconds: 86401 },
      { cohortSeconds: 0 }, { cohortSeconds: 1.5 }]) {
      await expect(read({ get }, { ...host, ...patch }, { ...args, ...patch }, signal)).rejects.toThrow();
    }
    for (const patch of [{ accountAlias: "" }, { livemode: true }, { limit: 9 }]) {
      await expect(read({ get }, { ...host, ...patch }, args, signal)).rejects.toThrow();
    }
    expect(get).not.toHaveBeenCalled();
  });

  it("rechecks time bounds, scope, order, coverage and evidence shape", async () => {
    const data = await collect(page([row(100)]));
    expect(review({ ...host, accountAlias: "other" }, args, data)).toBeNull();
    expect(review(host, { ...args, cohortSeconds: 11 }, data)).toBeNull();
    for (const patch of [{ answer: "ok" }, { scope: { ...host, startAt: 102 } }, { later: data.earlier }]) {
      expect(review(host, args, { ...data, ...patch })).toBeNull();
    }
    const sample = { status: "pending", created: 100 };
    for (const patch of [{ from: 99 }, { until: 111 }, { failure: "timeout" }, { total: 1 },
      { rows: [{ ...sample, status: "unknown" }] }, { rows: [{ ...sample, id: "other" }] },
      { rows: [sample, { ...sample, created: 101 }] }, { rows: [{ ...sample, created: 110 }] },
      { hasMore: true, rows: [] }, { rows: Array(6).fill(sample) }]) {
      expect(review(host, args, { ...data, earlier: { ...data.earlier, ...patch } })).toBeNull();
    }
  });

  it("propagates cancellation before and during collection without starting a second call", async () => {
    const controller = new AbortController();
    const get = vi.fn(async () => { controller.abort(); return page([]); });
    for (let i = 0; i < 2; i++) {
      await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    }
    expect(get).toHaveBeenCalledTimes(1);
  });
});
