import { describe, expect, it, vi } from "vitest";
import { read, review } from "./operations.js";

const host = { organization: "shop", projectId: "7", end: "2026-05-02T00:00:00Z" };
const args = { lookbackDays: 1 };
const issue = { id: "1", status: "unresolved", project: { id: "7" }, lastSeen: "2026-05-01T00:00:00Z" };
const signal = new AbortController().signal;
const collect = (value: unknown) => read({ get: async () => value }, host, args, signal);

describe("one page of unresolved issues", () => {
  it("bounds reads to the selected project and window and strips upstream detail", async () => {
    const get = vi.fn(async () => [
      { ...issue, priority: "high", assignedTo: null, title: "private" },
      { ...issue, id: "2", priority: "low", assignedTo: { type: "user", id: "99", email: "private" } },
      { ...issue, id: "3" },
    ]);
    const data = await read({ get }, host, args, signal);
    expect(get).toHaveBeenCalledExactlyOnceWith("/api/0/organizations/shop/issues/", {
      project: "7", query: "is:unresolved", sort: "date", limit: "40", collapse: "stats",
      start: "2026-05-01T00:00:00.000Z", end: host.end,
    }, signal);
    expect(JSON.stringify(data)).not.toContain("private");
    expect(JSON.stringify(data)).not.toContain('"99"');
    expect(review(host, args, data)).toEqual({
      answer: "at_least:3 high:1 unassigned:1 priority_unknown:1 assignment_unknown:1",
      total: null, observed: 3, high: 1, unassigned: 1, unknownPriority: 1, unknownAssignment: 1,
    });
  });

  it("does not infer pagination from an empty or full page", async () => {
    expect(review(host, args, await collect([]))).toMatchObject({ answer: "empty_page:total_unknown", total: null });
    const full = Array.from({ length: 40 }, (_, i) => ({ ...issue, id: String(i + 1) }));
    expect(review(host, args, await collect(full))).toMatchObject({ total: null, observed: 40, unknownAssignment: 40 });
  });

  it.each([
    [[issue, issue], "duplicate"],
    [[{ ...issue, project: { id: "8" } }], "scope_mismatch"],
    [[{ ...issue, status: "resolved" }], "scope_mismatch"],
    [[{ ...issue, lastSeen: host.end }], "window_mismatch"],
    [[{ ...issue, lastSeen: "2026-04-30T23:59:59.999999Z" }], "window_mismatch"],
    [[{ ...issue, lastSeen: "invalid" }], "malformed"],
    [[{ ...issue, assignedTo: {} }], "malformed"],
    [[{ ...issue, id: "01" }], "malformed"],
    [Array(41).fill(issue), "malformed"],
    [{ data: [], complete: true }, "malformed"],
  ] as const)("rejects invalid pages %#", async (body, reason) => {
    expect(review(host, args, await collect(body))).toEqual({ answer: "unavailable:" + reason, reason });
  });

  it("revalidates bindings, time, uniqueness, and evidence shape", async () => {
    const data = await collect([issue]);
    if (data.result.state !== "observed") throw new Error("expected a page");
    const row = data.result.rows[0]!;
    for (const rows of [[row, row], [{ ...row, projectId: "8" }], [{ ...row, status: "ignored" }],
      [{ ...row, lastSeenMs: Date.parse(host.end) }], [{ ...row, title: "private" }]]) {
      expect(review(host, args, { ...data, result: { state: "observed", rows } })).toBeNull();
    }
    expect(review(host, args, { ...data, answer: "fine" })).toBeNull();
    expect(review(host, args, { ...data, result: { state: "timeout", rows: [] } })).toBeNull();
    expect(review(host, { lookbackDays: 2 }, data)).toBeNull();
    expect(review({ ...host, organization: "other" }, args, data)).toBeNull();
    expect(review({ ...host, end: "2026-05-03T00:00:00Z" }, args, data)).toBeNull();
    expect(review(null, args, data)).toBeNull();
  });

  it("refuses invalid policy and caller overrides before reading", async () => {
    const get = vi.fn();
    for (const patch of [{ projectId: "-1" }, { organization: "../other" }, { end: "bad" }]) {
      await expect(read({ get }, { ...host, ...patch }, args, signal)).rejects.toThrow();
    }
    for (const input of [{ ...args, project: "8" }, { lookbackDays: 0 }, { lookbackDays: 31 }, {}]) {
      await expect(read({ get }, host, input, signal)).rejects.toThrow();
    }
    expect(get).not.toHaveBeenCalled();
  });

  it.each(["access_denied", "rate_limited", "not_found", "timeout", "unavailable"])("preserves %s", async reason => {
    const get = async () => { throw Object.assign(new Error("private"), { reason }); };
    const data = await read({ get }, host, args, signal);
    expect(review(host, args, data)).toEqual({ answer: "unavailable:" + reason, reason });
    expect(JSON.stringify(data)).not.toContain("private");
  });

  it("honors cancellation before and during the read", async () => {
    const abort = new AbortController();
    const get = vi.fn(async () => { abort.abort(); return []; });
    await expect(read({ get }, host, args, abort.signal)).rejects.toMatchObject({ name: "AbortError" });
    await expect(read({ get }, host, args, abort.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(get).toHaveBeenCalledTimes(1);
  });
});
