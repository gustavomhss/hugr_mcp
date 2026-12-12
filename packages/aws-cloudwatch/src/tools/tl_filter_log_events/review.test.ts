import { expect, it, vi } from "vitest";
import { read, review } from "./review.js";

const host = {
  groupArn: "arn:aws:logs:us-east-1:123456789012:log-group:/app/private",
  stream: "private-stream", endMs: 1_000_000,
};
const args = { minutes: 15 };
const signal = new AbortController().signal;
const event = (timestamp: number, eventId = "private-id") => ({
  logStreamName: host.stream, eventId, timestamp, message: "BatchCompleted private",
});
const first = { events: [event(100000)], nextToken: "private-token" };
const run = (get: ReturnType<typeof vi.fn>) => read({ get }, host, args, signal);

it("pins the exact query, keeps ties and returns only chronology and scope binding", async () => {
  const get = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce({
    events: [event(100000, "second"), event(999999, "third")],
  });
  const data = await run(get);
  const query = {
    logGroupIdentifier: host.groupArn, logStreamNames: '["private-stream"]',
    startTime: "100000", endTime: "999999", filterPattern: "BatchCompleted", limit: "12",
  };
  expect(get.mock.calls).toEqual([
    ["FilterLogEvents", query, signal], ["FilterLogEvents", { ...query, nextToken: first.nextToken }, signal],
  ]);
  const display = review(host, args, data);
  expect(JSON.stringify([data, display])).not.toContain("private");
  expect(display).toMatchObject({
    count: 3, firstMs: 100000, lastMs: 999999, spanMs: 899999, gap: null,
    answer: "BatchCompleted matches 3, span 899999 ms, returned logs only",
  });
});

it("rejects unsupported scope and query overrides before reading", async () => {
  const get = vi.fn();
  for (const [config, params] of [
    [{ ...host, groupArn: host.groupArn + ":*" }, args], [{ ...host, stream: "*" }, args],
    [{ ...host, endMs: 899999 }, args], [{ ...host, other: true }, args],
    [host, { minutes: 0 }], [host, { minutes: 16 }], [host, { minutes: 1.5 }],
    [host, { ...args, stream: "other" }], [host, { ...args, filterPattern: "" }],
  ]) {
    await expect(read({ get }, config, params, signal)).rejects.toThrow();
  }
  expect(get).not.toHaveBeenCalled();
});

it("rechecks source, clock, page coverage, bounds, order and strict evidence", async () => {
  const data = await run(vi.fn().mockResolvedValueOnce({ events: [event(100000)] }));
  expect(review({ ...host, stream: "other" }, args, data)).toBeNull();
  expect(review({ ...host, groupArn: host.groupArn + "2" }, args, data)).toBeNull();
  expect(review({ ...host, endMs: 1000001 }, args, data)).toBeNull();
  expect(review(host, { minutes: 14 }, data)).toBeNull();
  expect(review(host, { ...args, extra: 1 }, data)).toBeNull();
  const last = { more: false, times: [100000] };
  for (const patch of [
    { pages: [] }, { gap: "page limit" }, { gap: "timeout" }, { gap: "unknown" },
    { answer: "ok" }, { pages: [{ ...last, answer: "ok" }] }, { pages: [last, last] },
    { pages: [{ ...last, more: true }] }, { pages: [{ more: true, times: [100001] }, last] },
    { pages: [{ ...last, times: [99999] }] }, { pages: [{ ...last, times: [1000000] }] },
  ]) expect(review(host, args, { ...data, ...patch })).toBeNull();
});

it.each([
  {}, { events: [event(99999)] }, { events: [event(1000000)] },
  { events: [{ ...event(100000), logStreamName: "other" }] }, { events: [event(100000, "")] },
  { events: [event(100001), event(100000, "second")] }, { events: [], nextToken: "" },
  { events: Array.from({ length: 13 }, (_, i) => event(100000, String(i))) },
])("does not report zero matches for invalid responses %#", async result => {
  const data = await run(vi.fn().mockResolvedValueOnce(result));
  expect(review(host, args, data)).toMatchObject({ gap: "malformed", count: null });
});

it("follows empty pages and stops with explicit uncertainty at the page limit", async () => {
  const get = vi.fn().mockResolvedValueOnce({ events: [], nextToken: "one" })
    .mockResolvedValueOnce({ events: [event(100000)], nextToken: "two" });
  expect(review(host, args, await run(get))?.answer)
    .toBe("BatchCompleted matches 1, span 0 ms, partial (page limit), total unknown");
  expect(get).toHaveBeenCalledTimes(2);
});

it.each([first, { events: [event(100000)] }, { events: [], nextToken: first.nextToken }])(
  "keeps the first page on a repeated event or cursor %#", async result => {
    const data = await run(vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(result));
    expect(review(host, args, data)).toMatchObject({ gap: "malformed", count: 1 });
  });

it.each(["timeout", "rate_limited", "access_denied", "not_found"])("retains typed failures %s", async reason => {
  const get = vi.fn().mockRejectedValueOnce(Object.assign(new Error("private"), { reason }));
  const data = await run(get);
  expect(JSON.stringify(data)).not.toContain("private");
  expect(review(host, args, data)).toMatchObject({ count: null, gap: reason });
});

it("propagates cancellation before and during reads", async () => {
  const controller = new AbortController();
  const get = vi.fn(async () => { controller.abort(); return first; });
  await expect(read({ get }, host, args, controller.signal)).rejects.toThrow();
  await expect(read({ get }, host, args, controller.signal)).rejects.toThrow();
  expect(get).toHaveBeenCalledTimes(1);
});
