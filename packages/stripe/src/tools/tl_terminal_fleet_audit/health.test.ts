import { describe, expect, it, vi } from "vitest";
import { read, review } from "./health.js";

const host = { accountAlias: "shop", location: "tml_A", livemode: false };
const args = { location: host.location };
const signal = new AbortController().signal;
const url = "/v1/terminal/readers";
const row = { id: "tmr_A", object: "terminal.reader", location: host.location,
  livemode: false, status: "online", label: "private", metadata: { detail: "private" } };
const page = (data: unknown[], has_more = false) => ({ object: "list", url, data, has_more });
const collect = (...pages: unknown[]) => read({ get: async () => pages.shift() }, host, args, signal);
const full = (start: number) => Array.from({ length: 5 }, (_, i) => ({ ...row, id: "tmr_" + (i + start) }));

describe("Stripe Terminal reader inventory", () => {
  it("binds each cursor to the same location, strips metadata and retains null as unknown", async () => {
    const get = vi.fn().mockResolvedValueOnce(page(full(0), true))
      .mockResolvedValueOnce(page([{ ...row, status: null }, { ...row, id: "tmr_B", status: "offline" }]));
    const data = await read({ get }, host, args, signal);
    const query = { location: host.location, limit: "5" };
    expect(get.mock.calls).toEqual([[url, query, signal], [url, { ...query, starting_after: "tmr_4" }, signal]]);
    expect(JSON.stringify(data)).not.toContain("private");
    expect(review(host, args, data)).toEqual({
      answer: "total:7 online:5 offline:1 unknown:1", total: 7, observed: 7, online: 5, offline: 1, unknown: 1, reason: null,
    });
  });

  it("uses has_more for coverage and never follows a third page", async () => {
    expect(review(host, args, await collect(page([])))).toMatchObject({ total: 0 });
    expect(review(host, args, await collect(page(full(0))))).toMatchObject({ total: 5 });
    const get = vi.fn().mockResolvedValueOnce(page(full(0), true)).mockResolvedValueOnce(page(full(5), true));
    const data = await read({ get }, host, args, signal);
    expect(get).toHaveBeenCalledTimes(2);
    expect(review(host, args, data)).toMatchObject({ total: null, observed: 10, reason: "page_limit" });
  });

  it.each([
    [page([{ ...row, location: "tml_B" }]), "scope_mismatch"],
    [page([{ ...row, livemode: true }]), "scope_mismatch"],
    [page([{ ...row, status: "active" }]), "malformed"],
    [page([{ ...row, status: undefined }]), "malformed"],
    [page([{ ...row, id: "tmr_../A" }], true), "malformed"],
    [page([{ ...row, object: "other" }]), "malformed"],
    [{ ...page([]), url: "/other" }, "malformed"],
    [{ ...page([]), has_more: undefined }, "malformed"],
    [page([], true), "malformed"],
    [page([...full(0), row]), "malformed"],
    [page([row, row]), "duplicate"],
  ] as const)("rejects invalid provider pages %#", async (body, reason) => {
    const data = await collect(body);
    expect(data.pages).toEqual([]);
    expect(review(host, args, data)).toEqual({ answer: "unavailable:" + reason, reason, total: null });
  });

  it("treats an empty continuation as inconsistent and preserves the prior page", async () => {
    const data = await collect(page(full(0), true), page([]));
    expect(data.pages).toHaveLength(1);
    expect(review(host, args, data)).toMatchObject({
      answer: "partial:malformed observed:5 online:5 offline:0 unknown:0", total: null,
    });
    const empty = { after: "tmr_4", rows: [], hasMore: false };
    expect(review(host, args, { ...data, pages: [...data.pages, empty], failure: null })).toBeNull();
  });

  it("counts only the validated prefix on duplicate or failed continuation", async () => {
    const first = page(full(0), true);
    const repeated = await collect(first, page([row, ...full(0).slice(1, 2)]));
    expect(review(host, args, repeated)).toMatchObject({ reason: "duplicate", observed: 5, total: null });
    const get = vi.fn().mockResolvedValueOnce(first).mockRejectedValueOnce(Object.assign(new Error(), { reason: "timeout" }));
    expect(review(host, args, await read({ get }, host, args, signal))).toMatchObject({
      answer: "partial:timeout observed:5 online:5 offline:0 unknown:0", total: null,
    });
  });

  it.each(["rate_limited", "access_denied", "timeout", "not_found", "unavailable"])("preserves %s", async reason => {
    const get = async () => { throw Object.assign(new Error("private"), { reason }); };
    const data = await read({ get }, host, args, signal);
    expect(JSON.stringify(data)).not.toContain("private");
    expect(review(host, args, data)).toEqual({ answer: "unavailable:" + reason, reason, total: null });
  });

  it("rejects foreign scope and overrides before reading", async () => {
    const get = vi.fn();
    for (const input of [{}, { location: "tml_B" }, { ...args, limit: 100 }, { ...args, accountAlias: "other" }]) {
      await expect(read({ get }, host, input, signal)).rejects.toThrow();
    }
    for (const patch of [{ location: "bad" }, { livemode: true }, { accountAlias: "" }, { path: url }]) {
      await expect(read({ get }, { ...host, ...patch }, args, signal)).rejects.toThrow();
    }
    expect(get).not.toHaveBeenCalled();
  });

  it("rechecks scope, row identity, cursor continuity and coverage before counting", async () => {
    const data = await collect(page(full(0), true), page([row]));
    const first = data.pages[0]!, last = data.pages[1]!, item = last.rows[0]!;
    for (const patch of [{ id: "tmr_0" }, { location: "tml_B" }, { livemode: true }, { status: "ok" }, { extra: true }]) {
      const pages = [first, { ...last, rows: [{ ...item, ...patch }] }];
      expect(review(host, args, { ...data, pages })).toBeNull();
    }
    for (const pages of [[], [first], [last], [first, last, last], [first, { ...last, after: "tmr_0" }],
      [{ ...first, hasMore: false }, last], [{ ...first, rows: [] }, last]]) {
      expect(review(host, args, { ...data, pages })).toBeNull();
    }
    for (const patch of [{ failure: "timeout" }, { answer: "ok" }, { scope: { ...host, location: "tml_B" } }]) {
      expect(review(host, args, { ...data, ...patch })).toBeNull();
    }
    expect(review({ ...host, accountAlias: "other" }, args, data)).toBeNull();
    expect(review(host, { location: "tml_B" }, data)).toBeNull();
    expect(review(null, args, data)).toBeNull();
    expect(review(host, {}, data)).toBeNull();
  });

  it("propagates cancellation before and during collection", async () => {
    const controller = new AbortController();
    const get = vi.fn(async () => { controller.abort(); return page([row], true); });
    for (let i = 0; i < 2; i++) {
      await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    }
    expect(get).toHaveBeenCalledTimes(1);
  });
});
