import { describe, expect, it, vi } from "vitest";
import { read, review } from "./acquisition.js";

const args = { currency: "usd", windowStart: 100 };
const host = { ...args, accountAlias: "test", livemode: false, windowEnd: 200 };
const signal = new AbortController().signal;
const path = "/v1/balance_transactions";
const row = (id: string, created = 150) => ({ id: "txn_" + id, object: "balance_transaction", created,
  currency: "usd", amount: 100, fee: 10, net: 90, status: "available", description: "private" });
const page = (data: unknown[], has_more = false) => ({ object: "list", url: path, has_more, data });
const first = page([row("A", 199), row("B"), row("C")], true);
const collect = (...pages: unknown[]) => read({ get: async () => pages.shift() }, host, args, signal);

describe("Test balance transaction arithmetic", () => {
  it("binds both queries, handles ties, negative postings and signed fees and strips unrelated fields", async () => {
    const get = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(page([
      { ...row("D"), amount: -100, fee: -3, net: -97 },
      { ...row("E", 100), status: "pending" },
    ]));
    const data = await read({ get }, host, args, signal);
    const query = { currency: "usd", "created[gte]": "100", "created[lt]": "200", limit: "3" };
    expect(get.mock.calls).toEqual([[path, query, signal], [path, { ...query, starting_after: "txn_C" }, signal]]);
    expect(JSON.stringify(data)).not.toContain("private");
    expect(review(host, args, data)).toEqual({
      answer: "usd minor units, test postings only: 5 rows amount:300 fees:37 net:263 (available:173 pending:90)",
      reason: null, observed: { count: 5, amount: 300, fees: 37, net: 263, available: 173, pending: 90 },
    });
  });

  it("distinguishes empty coverage from a capped subset without reading past the limit", async () => {
    expect(review(host, args, await collect(page([])))).toMatchObject({ reason: null, observed: { count: 0, net: 0 } });
    const get = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(page([row("D"), row("E"), row("F")], true));
    const result = review(host, args, await read({ get }, host, args, signal));
    expect(get).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({ reason: "page_limit", observed: { count: 6, net: 540 } });
    expect(result?.answer).toContain("partial:page_limit total unknown");
  });

  it.each([
    [page([row("A", 99)]), "scope_mismatch"], [page([row("A", 200)]), "scope_mismatch"],
    [page([{ ...row("A"), currency: "eur" }]), "scope_mismatch"],
    [page([{ ...row("A"), net: 91 }, { ...row("B"), net: 89 }]), "net_mismatch"],
    [page([row("A"), row("A")]), "duplicate"], [page([row("A"), row("B", 151)]), "malformed"],
    [page([{ ...row("A"), object: "other" }]), "malformed"], [page([{ ...row("A"), status: "ok" }]), "malformed"],
    [page([{ ...row("A"), fee: 1.1 }]), "malformed"], [page([{ ...row("A"), amount: 1000000000001 }]), "malformed"],
    [page([{ ...row("A"), livemode: true }]), "malformed"], [page([row("../")]), "malformed"],
    [page([...first.data, row("D")]), "malformed"], [page([], true), "malformed"],
    [{ ...page([]), url: "/other" }, "malformed"], [{ ...page([]), has_more: null }, "malformed"],
  ] as const)("rejects malformed or contradictory pages %#", async (body, reason) => {
    const data = await collect(body);
    expect(data.pages).toEqual([]);
    expect(review(host, args, data)).toMatchObject({ reason, observed: null });
  });

  it.each([
    [page([row("B")]), "duplicate"], [page([]), "malformed"], [page([row("D", 151)]), "malformed"],
    [page([{ ...row("D"), net: 0 }]), "net_mismatch"],
  ] as const)("preserves only the valid prefix on a bad continuation %#", async (second, reason) => {
    const data = await collect(first, second);
    expect(data.pages).toHaveLength(1);
    expect(review(host, args, data)).toMatchObject({ reason, observed: { count: 3, net: 270 } });
  });

  it.each(["timeout", "rate_limited", "not_found", "access_denied", "unavailable"])("isolates %s", async reason => {
    const failure = Object.assign(new Error("private"), { reason });
    const get = vi.fn().mockRejectedValueOnce(failure).mockResolvedValueOnce(first).mockRejectedValueOnce(failure);
    const unavailable = await read({ get }, host, args, signal);
    expect(review(host, args, unavailable)?.answer).toContain("unavailable:" + reason);
    const partial = await read({ get }, host, args, signal);
    expect(review(host, args, partial)?.answer).toContain("partial:" + reason + " total unknown");
    expect(JSON.stringify([unavailable, partial])).not.toContain("private");
  });

  it("rejects overrides, unauthorized requests and invalid window bounds before collection", async () => {
    const get = vi.fn();
    for (const patch of [{ currency: "eur" }, { windowStart: 99 }, { limit: 4 }, { accountAlias: "other" }]) {
      await expect(read({ get }, host, { ...args, ...patch }, signal)).rejects.toThrow();
    }
    for (const patch of [{ accountAlias: "" }, { windowEnd: 100 }, { windowEnd: 86501 }, { livemode: true }, { extra: 0 }]) {
      await expect(read({ get }, { ...host, ...patch }, args, signal)).rejects.toThrow();
    }
    expect(get).not.toHaveBeenCalled();
  });

  it("rechecks identity, order, paging, scope, coverage and arithmetic on both sides", async () => {
    const data = await collect(first, page([row("D", 100)]));
    const a = data.pages[0]!, b = data.pages[1]!;
    for (const patch of [{ accountAlias: "other" }, { windowEnd: 201 }, { currency: "eur" }]) {
      expect(review({ ...host, ...patch }, args, data)).toBeNull();
    }
    expect(review(host, { ...args, windowStart: 101 }, data)).toBeNull();
    for (const patch of [{ failure: "timeout" }, { answer: "ok" }, { pages: [] }, { pages: [a] }, { pages: [b] },
      { pages: [a, b, b] }, { pages: [a, { ...b, after: "txn_B" }] }, { pages: [{ ...a, hasMore: false }, b] }]) {
      expect(review(host, args, { ...data, ...patch })).toBeNull();
    }
    for (const patch of [{ created: 151 }, { id: "txn_A" }, { fee: 1 }, { currency: "eur" }, { status: "ok" }, { extra: true }]) {
      const forged = { ...b, rows: [{ ...b.rows[0], ...patch }] };
      expect(review(host, args, { ...data, pages: [a, forged] })).toBeNull();
    }
  });

  it("propagates cancellation before and during the first read", async () => {
    const controller = new AbortController();
    const get = vi.fn(async () => { controller.abort(); return first; });
    for (let i = 0; i < 2; i++) {
      await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    }
    expect(get).toHaveBeenCalledTimes(1);
  });
});
