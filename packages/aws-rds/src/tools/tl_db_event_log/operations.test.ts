import { expect, it, vi } from "vitest";
import { read, review } from "./operations.js";

const host = { instanceArn: "arn:aws:rds:us-east-1:000000000000:db:demo", asOf: "2026-11-01T04:00:00.000Z" };
const args = { minutes: 60 }, signal = new AbortController().signal;
const start = "2026-11-01T03:00:00.000Z";
const row = {
  SourceType: "db-instance", SourceIdentifier: "demo", SourceArn: host.instanceArn,
  Date: host.asOf, EventCategories: ["availability", "failover"], Message: "private-fixture",
};
const first = { Events: [row], Marker: "private-fixture" };

it("binds every page to one closed interval and sorts the timeline without exposing messages or cursors", async () => {
  const get = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce({
    Events: [{ ...row, Date: start, EventCategories: ["failure"] }, row],
  });
  const result = await read({ get }, host, args, signal);
  const query = {
    SourceType: "db-instance", SourceIdentifier: "demo", MaxRecords: "20", StartTime: start, EndTime: host.asOf,
  };
  expect(get.mock.calls).toEqual([
    ["DescribeEvents", query, signal], ["DescribeEvents", { ...query, Marker: first.Marker }, signal],
  ]);
  expect(JSON.stringify(result)).not.toContain("private-fixture");
  expect(JSON.stringify(result)).not.toContain(host.instanceArn);
  const display = review(host, args, result);
  expect(display?.timeline.map(r => r.at)).toEqual([start, host.asOf, host.asOf]);
  expect(display?.answer).toBe("RDS rows 3, failover category 2");
  expect(display?.firstObservedFailoverAt).toBe(host.asOf);
});

it("rejects invalid clocks, instance IDs, caller overrides and unbounded windows before reads", async () => {
  const get = vi.fn();
  for (const [config, input] of [
    [{ ...host, asOf: "2026-11-31T04:00:00.000Z" }, args],
    [{ ...host, instanceArn: host.instanceArn + "--test" }, args],
    [host, { ...args, instanceArn: host.instanceArn }], [host, { minutes: 0 }],
    [host, { minutes: 1.5 }], [host, { minutes: 1441 }],
  ]) await expect(read({ get }, config, input, signal)).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
});

it.each([
  [{ Events: [{ ...row, SourceArn: host.instanceArn.replace("east", "west") }] }, "wrong_source"],
  [{ Events: [{ ...row, SourceIdentifier: "other" }] }, "wrong_source"],
  [{ Events: [{ ...row, SourceType: "db-cluster" }] }, "wrong_source"],
  [{ Events: [{ ...row, Date: "2026-11-01T02:59:59.999Z" }] }, "outside_window"],
  [{ Events: [{ ...row, Date: "2026-11-01T04:00:00.001Z" }] }, "outside_window"],
  [{ Events: [{ ...row, EventCategories: [] }] }, "malformed"],
  [{ Events: Array(21).fill(row) }, "malformed"], [{}, "malformed"],
  [{ Events: [], Marker: "next" }, "pagination"], [{ Events: [row], Marker: "" }, "malformed"],
] as const)("preserves uncertainty for invalid page %#", async (value, reason) => {
  const get = vi.fn().mockResolvedValue(value);
  const result = await read({ get }, host, args, signal);
  expect(get).toHaveBeenCalledTimes(1);
  expect(review(host, args, result)).toMatchObject({ gap: reason, failoverRowsObserved: null });
});

it("distinguishes a returned empty page from a failed read", async () => {
  const result = await read({ get: async () => ({ Events: [] }) }, host, args, signal);
  expect(review(host, args, result)).toMatchObject({ gap: null, failoverRowsObserved: 0, timeline: [] });
});

it.each(["timeout", "access_denied", "rate_limited", "not_found", "unavailable"])("retains earlier rows on %s", async reason => {
  const get = vi.fn().mockResolvedValueOnce(first).mockRejectedValueOnce(Object.assign(Error("private-fixture"), { reason }));
  const result = await read({ get }, host, args, signal);
  expect(JSON.stringify(result)).not.toContain("private-fixture");
  expect(review(host, args, result)).toMatchObject({ gap: reason, failoverRowsObserved: 1 });
  expect(review(host, args, { ...result, gap: null })).toBeNull();
});

it("stops on repeated cursors and caps pages", async () => {
  for (const repeated of [true, false]) {
    let index = 0;
    const get = vi.fn(async () => ({ Events: [row], Marker: repeated ? "same" : String(++index) }));
    const result = await read({ get }, host, args, signal);
    expect(get).toHaveBeenCalledTimes(repeated ? 2 : 3);
    expect(review(host, args, result)).toMatchObject({
      gap: repeated ? "pagination" : "page_limit", failoverRowsObserved: repeated ? 1 : 3,
    });
  }
});

it("rejects mismatched identity, window, coverage, rows and injected conclusions", async () => {
  const result = await read({ get: async () => ({ Events: [row] }) }, host, args, signal);
  expect(review({ ...host, instanceArn: host.instanceArn + "2" }, args, result)).toBeNull();
  expect(review(host, { minutes: 59 }, result)).toBeNull();
  for (const patch of [
    { end: start }, { answer: "healthy" }, { gap: "page_limit" }, { pages: [] },
    { pages: [{ more: true, rows: result.pages[0]!.rows }] },
    { pages: [{ more: false, rows: [{ at: "2026-10-31T01:00:00.000Z", categories: ["backup"] }] }] },
  ]) expect(review(host, args, { ...result, ...patch })).toBeNull();
});

it("propagates cancellation before and during reads", async () => {
  const controller = new AbortController();
  const get = vi.fn(async () => { controller.abort(); return first; });
  await expect(read({ get }, host, args, controller.signal)).rejects.toThrow();
  await expect(read({ get }, host, args, controller.signal)).rejects.toThrow();
  expect(get).toHaveBeenCalledTimes(1);
});
