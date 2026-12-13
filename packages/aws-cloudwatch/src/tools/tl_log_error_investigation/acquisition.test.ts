import { expect, it, vi } from "vitest";
import { read, review } from "./acquisition.js";

const host = { groupArn: "arn:aws:logs:us-east-1:123456789012:log-group:/test/private", stream: "private", end: 2000 };
const args = { windowMinutes: 1 };
const signal = new AbortController().signal;
const event = (timestamp: number, eventId = "private-id") => ({ timestamp, eventId, logStreamName: host.stream });
const first = event(1880000);
const last = event(1999999, "private-last");
const collect = (result: unknown) => read({ get: vi.fn().mockResolvedValueOnce(result) }, host, args, signal);

it("uses one scoped read, preserves ties and assigns the exact boundary to the recent window", async () => {
  const get = vi.fn().mockResolvedValueOnce({
    events: [first, event(1939999, "b"), event(1940000, "c"), event(1940000, "d"), last],
    note: "private",
  });
  const raw = await read({ get }, host, args, signal);
  expect(get.mock.calls).toEqual([["FilterLogEvents", {
    logGroupIdentifier: host.groupArn, logStreamNames: '["private"]', filterPattern: "PreviewRenderError",
    startTime: "1880000", endTime: "1999999", limit: "24",
  }, signal]]);
  const display = review(host, args, raw);
  expect(JSON.stringify([raw, display])).not.toContain("private");
  expect(display).toMatchObject({
    prior: 2, recent: 3, delta: 1, partial: false,
    answer: "PreviewRenderError prior 2 repeated, recent 3 repeated, delta +1, returned events only",
  });
});

it("separates empty pages with and without a continuation and never infers a truncated delta", async () => {
  const empty = await collect({ events: [] });
  expect(review(host, args, empty)).toMatchObject({ prior: 0, recent: 0, delta: 0, partial: false });
  for (const events of [[], [first], [first, last]]) {
    const raw = await collect({ events, nextToken: "private" });
    expect(JSON.stringify(raw)).not.toContain("private");
    expect(review(host, args, raw)).toMatchObject({ delta: null, partial: true });
  }
});

it("rejects policy and caller mistakes without a read", async () => {
  const get = vi.fn();
  for (const [h, a] of [
    [host, { windowMinutes: 0 }], [host, { windowMinutes: 16 }], [host, { windowMinutes: 1.1 }],
    [host, { ...args, filterPattern: "other" }], [host, { ...args, stream: "other" }],
    [{ ...host, end: 1800 }, args], [{ ...host, stream: "*" }, args],
    [{ ...host, groupArn: host.groupArn + ":*" }, args], [{ ...host, extra: true }, args],
  ]) {
    await expect(read({ get }, h, a, signal)).rejects.toThrow();
    expect(review(h, a, {})).toBeNull();
  }
  expect(get).not.toHaveBeenCalled();
});

it("rechecks every binding, ordered timestamps, status and unexpected fields", async () => {
  const raw = await collect({ events: [first, last] });
  for (const patch of [{ stream: "other" }, { groupArn: host.groupArn + "2" }, { end: 2001 }])
    expect(review({ ...host, ...patch }, args, raw)).toBeNull();
  expect(review(host, { windowMinutes: 2 }, raw)).toBeNull();
  for (const patch of [
    { middle: 1941 }, { scope: "unknown" }, { answer: "ok" }, { observation: "success" },
    { observation: { times: [], partial: false, count: 0 } }, { observation: { times: [] } },
    ...[[2000000], [1879999], [1940000, 1939999], Array(25).fill(1940000)]
      .map(times => ({ observation: { times, partial: false } })),
  ]) expect(review(host, args, { ...raw, ...patch })).toBeNull();
});

it.each([
  {}, { events: [event(1879999)] }, { events: [event(2000000)] }, { events: [event(1880000, "")] },
  { events: [first, last, first] }, { events: [first, { ...last, eventId: first.eventId }] },
  { events: [last, first] }, { events: [{ ...first, logStreamName: "elsewhere" }] },
  { events: [], nextToken: "" }, { events: Array.from({ length: 25 }, (_, i) => event(1880000, String(i))) },
])("rejects malformed or misbound events %#", async result => {
  expect(review(host, args, await collect(result))?.answer).toBe("PreviewRenderError recurrence unknown (malformed)");
});

it.each(["timeout", "rate_limited", "not_found", "access_denied"])("keeps %s without upstream text", async reason => {
  const get = vi.fn().mockRejectedValueOnce(Object.assign(new Error("private"), { reason }));
  const raw = await read({ get }, host, args, signal);
  expect(JSON.stringify(raw)).not.toContain("private");
  expect(review(host, args, raw)?.answer).toBe("PreviewRenderError recurrence unknown (" + reason + ")");
});

it("propagates cancellation before and during reads", async () => {
  const controller = new AbortController();
  const get = vi.fn(async () => { controller.abort(); return { events: [] }; });
  await expect(read({ get }, host, args, controller.signal)).rejects.toThrow();
  await expect(read({ get }, host, args, controller.signal)).rejects.toThrow();
  expect(get).toHaveBeenCalledTimes(1);
});
