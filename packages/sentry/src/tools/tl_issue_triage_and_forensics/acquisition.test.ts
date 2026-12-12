import { describe, expect, it, vi } from "vitest";
import { read, review } from "./acquisition.js";

const a = "1".repeat(32), b = "2".repeat(32);
const host = { organizationId: "7", projectId: "8", issueId: "9", eventIds: [a, b],
  start: "2026-06-01T00:00:00Z", end: "2026-06-02T00:00:00Z" };
const args = { sampleSize: 2 };
const signal = new AbortController().signal;
const issue = { id: "9", status: "resolved", project: { id: "8" }, note: "private" };
const event = { eventID: a, groupID: "9", type: "error", dateCreated: host.start,
  entries: [{ type: "exception", note: "private" }, { type: "exception" }] };
const second = { ...event, eventID: b, entries: [], dateCreated: "2026-06-01T23:59:59.999999Z" };
const source = (parent: unknown = issue, first: unknown = event, last: unknown = second) => ({
  get: vi.fn().mockResolvedValueOnce(parent).mockResolvedValueOnce(first).mockResolvedValueOnce(last),
});

describe("selected Sentry error event details", () => {
  it("checks the parent first, binds event reads and counts events with an exception marker once", async () => {
    const reader = source();
    const data = await read(reader, host, args, signal);
    const path = "/api/0/organizations/7/issues/9/";
    expect(reader.get.mock.calls).toEqual([[path, {}, signal], ...[a, b].map(id => [path + "events/" + id + "/",
      { start: host.start, end: host.end, collapse: "adjacentEvents" }, signal])]);
    expect(JSON.stringify(data)).not.toContain("private");
    expect(review(host, args, data)).toEqual({
      answer: "issue:resolved matched:2/2 exception_entries:1/2 unknown:none selected_events_only",
      matched: 2, withException: 1, withEntriesField: 2, unknown: [],
    });
  });

  it("rejects invalid scope or selection before reading", async () => {
    const reader = source();
    for (const patch of [{ organizationId: "*" }, { issueId: "../" }, { eventIds: [a, a] }, { eventIds: [a, "latest"] },
      { eventIds: [] }, { start: host.end }, { end: "2026-06-02T00:00:01Z" }]) {
      await expect(read(reader, { ...host, ...patch }, args, signal)).rejects.toThrow();
    }
    for (const input of [{}, { sampleSize: 0 }, { sampleSize: 3 }, { sampleSize: 1.5 }, { ...args, issueId: "7" }]) {
      await expect(read(reader, host, input, signal)).rejects.toThrow();
    }
    expect(reader.get).not.toHaveBeenCalled();
  });

  it("avoids detail reads when issue validation fails", async () => {
    for (const [patch, reason] of [[{ id: "8" }, "scope_mismatch"], [{ project: { id: "7" } }, "scope_mismatch"],
      [{ status: "ok" }, "malformed"]] as const) {
      const reader = source({ ...issue, ...patch });
      expect(review(host, args, await read(reader, host, args, signal))?.reason).toBe(reason);
      expect(reader.get).toHaveBeenCalledTimes(1);
    }
  });

  it("halts on foreign events, conflicting IDs or wrong issue membership", async () => {
    for (const patch of [{ eventID: b }, { id: b }, { groupID: "8" }]) {
      const reader = source(issue, { ...event, ...patch });
      expect(review(host, args, await read(reader, host, args, signal))?.unknown).toEqual(["1=scope_mismatch", "2=skipped"]);
      expect(reader.get).toHaveBeenCalledTimes(2);
    }
  });

  it("accepts a smaller sample and distinguishes unavailable entries from empty and invalid data", async () => {
    const one = { sampleSize: 1 };
    for (const [patch, reason, matched] of [
      [{ entries: null }, "entries_missing", 1], [{ entries: [{}] }, "malformed", 0],
      [{ entries: Array(65).fill({ type: "exception" }) }, "malformed", 0], [{ type: "transaction" }, "malformed", 0],
      [{ dateCreated: host.end }, "outside_window", 0], [{ dateCreated: "2026-05-31T23:59:59Z" }, "outside_window", 0],
      [{ dateCreated: "2026-02-30T00:00:00Z" }, "malformed", 0],
    ] as const) {
      const reader = source(issue, { ...event, ...patch });
      const data = await read(reader, host, one, signal);
      expect(review(host, one, data)).toMatchObject({ unknown: ["1=" + reason], matched, withEntriesField: 0 });
      expect(reader.get).toHaveBeenCalledTimes(2);
    }
  });

  it.each(["timeout", "access_denied", "not_found", "rate_limited", "unavailable"])("preserves %s without error text", async reason => {
    const get = vi.fn().mockResolvedValueOnce(issue).mockRejectedValueOnce(Object.assign(new Error("private"), { reason }))
      .mockResolvedValueOnce(second);
    const data = await read({ get }, host, args, signal);
    const stop = reason === "access_denied" || reason === "rate_limited";
    expect(get).toHaveBeenCalledTimes(stop ? 2 : 3);
    expect(review(host, args, data)?.unknown).toEqual(stop ? ["1=" + reason, "2=skipped"] : ["1=" + reason]);
    expect(JSON.stringify(data)).not.toContain("private");
  });

  it("rejects forged scope, coverage, status, times and conclusions", async () => {
    const data = await read(source(), host, args, signal);
    const { result } = data;
    if (result.state !== "observed") throw Error("Missing issue");
    const [x, y] = result.rows;
    expect(review({ ...host, organizationId: "8" }, args, data)).toBeNull();
    expect(review(host, { sampleSize: 1 }, data)).toBeNull();
    expect(review(host, args, { ...data, answer: "ok" })).toBeNull();
    for (const patch of [{ issueId: "3" }, { projectId: "4" }, { status: "ok" }, { matched: 2 }]) {
      expect(review(host, args, { ...data, result: { ...result, ...patch } })).toBeNull();
    }
    for (const rows of [[x], [y, x], [x, x], [{ ...x, groupID: "8" }, y], [{ ...x, dateCreated: host.end }, y],
      [{ ...x, verdict: "ok" }, y], [{ eventID: a, state: "ok" }, y], [x, { eventID: b, state: "skipped" }],
      [{ eventID: a, state: "rate_limited" }, y]]) {
      expect(review(host, args, { ...data, result: { ...result, rows } })).toBeNull();
    }
  });

  it("propagates cancellation before and during detail collection", async () => {
    const controller = new AbortController();
    const get = vi.fn().mockResolvedValueOnce(issue).mockImplementationOnce(async () => { controller.abort(); return event; });
    await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(get).toHaveBeenCalledTimes(2);
  });
});
