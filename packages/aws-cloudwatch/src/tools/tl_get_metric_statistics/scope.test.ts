import { expect, it, vi } from "vitest";
import { read, review } from "./scope.js";

const host = { accountId: "123456789012", region: "us-east-1", app: "demo", end: 6000 };
const args = { buckets: 3 };
const signal = new AbortController().signal;
const first = { Timestamp: 5100, Unit: "Milliseconds", SampleCount: 1, Sum: 60, Minimum: 60, Maximum: 60 };
const last = { ...first, Timestamp: 5700, SampleCount: 3, Sum: 40, Minimum: 0, Maximum: 34 };
const result = { Label: "RequestLatency", Datapoints: [last, first], RequestId: "private" };
const collect = (value: unknown) => read({ get: vi.fn().mockResolvedValueOnce(value) }, host, args, signal);

it("weights samples across unordered buckets and preserves the missing slot", async () => {
  const get = vi.fn().mockResolvedValueOnce(result);
  const raw = await read({ get }, host, args, signal);
  expect(get.mock.calls).toEqual([["GetMetricStatistics", {
    Namespace: "Demo/App", MetricName: "RequestLatency", Unit: "Milliseconds",
    Dimensions: '[{"Name":"Application","Value":"demo"}]',
    Statistics: '["SampleCount","Sum","Minimum","Maximum"]',
    StartTime: "5100", EndTime: "6000", Period: "300",
  }, signal]]);
  expect(JSON.stringify(raw)).not.toContain("private");
  expect(await collect({ ...result, Datapoints: [first, last] })).toEqual(raw);
  expect(review(host, args, raw)).toMatchObject({
    answer: "latency 2/3 buckets, 4 samples, mean 25 ms, min 0 ms, max 60 ms, observed samples only",
    weightedMean: 25, observedMinimum: 0, observedMaximum: 60, missingStarts: [5400],
  });
});

it("distinguishes no observations from zero latency", async () => {
  const empty = await collect({ ...result, Datapoints: [] });
  expect(review(host, args, empty)).toMatchObject({
    weightedMean: null, observedMinimum: null, observedMaximum: null, missingStarts: [5100, 5400, 5700],
    answer: "latency 0/3 buckets, unknown, no observed samples",
  });
  const zero = await collect({ ...result, Datapoints: [{ ...first, Sum: 0, Minimum: 0, Maximum: 0 }] });
  expect(review(host, args, zero)).toMatchObject({ weightedMean: 0, observedMinimum: 0, observedMaximum: 0 });
});

it("refuses unsupported requests and scopes before reading", async () => {
  const get = vi.fn();
  for (const [h, a] of [
    [host, { buckets: 13 }], [host, { buckets: 0 }], [host, { buckets: 1.5 }],
    [host, { ...args, app: "other" }], [host, { ...args, period: 1 }],
    [{ ...host, end: 6001 }, args], [{ ...host, end: 0 }, args], [{ ...host, app: "*" }, args],
    [{ ...host, region: "" }, args], [{ ...host, accountId: "123" }, args], [{ ...host, extra: 1 }, args],
  ]) {
    await expect(read({ get }, h, a, signal)).rejects.toThrow();
    expect(review(h, a, {})).toBeNull();
  }
  expect(get).not.toHaveBeenCalled();
});

it("revalidates identity, scope, interval, evidence shape and aggregate constraints", async () => {
  const raw = await collect(result);
  for (const patch of [{ accountId: "000000000000" }, { region: "us-west-2" }, { app: "other" }, { end: 6300 }])
    expect(review({ ...host, ...patch }, args, raw)).toBeNull();
  expect(review(host, { buckets: 4 }, raw)).toBeNull();
  const row = { start: 5100, sampleCount: 1, minimum: 4, maximum: 4, sum: 4 };
  for (const patch of [
    { answer: "ok" }, { start: 4800 }, { observation: "ok" }, { observation: [row, row] },
    { observation: [{ ...row, start: 6000 }] }, { observation: [{ ...row, sum: 5 }] },
    { observation: [{ ...row, extra: 0 }] }, { observation: [{ ...row, sampleCount: 2 }] },
  ]) expect(review(host, args, { ...raw, ...patch })).toBeNull();
});

it.each([
  { Label: "Another" }, { Datapoints: undefined }, { Datapoints: [first, first] },
  { Datapoints: [first, first, first, first] },
  ...[{ Unit: "Seconds" }, { Sum: undefined }, { Minimum: -1 }, { Maximum: Infinity },
    { SampleCount: 0 }, { SampleCount: 1.5 }, { SampleCount: 1_000_001 },
    { Sum: 31 }, { Timestamp: 4800 }, { Timestamp: 5101 }, { Timestamp: 6000 },
  ].map(patch => ({ Datapoints: [{ ...last, ...patch }] })),
])("fails closed on malformed statistics %#", async patch => {
  const raw = await collect({ ...result, ...patch });
  expect(review(host, args, raw)?.answer).toBe("latency unknown (malformed)");
});

it.each(["access_denied", "timeout", "rate_limited"])("reports %s without upstream text", async reason => {
  const get = vi.fn().mockRejectedValueOnce(Object.assign(new Error("private"), { reason }));
  const raw = await read({ get }, host, args, signal);
  expect(JSON.stringify(raw)).not.toContain("private");
  expect(review(host, args, raw)?.answer).toBe("latency unknown (" + reason + ")");
});

it("propagates cancellation before and during reads", async () => {
  const controller = new AbortController();
  const get = vi.fn(async () => { controller.abort(); return result; });
  await expect(read({ get }, host, args, controller.signal)).rejects.toThrow();
  await expect(read({ get }, host, args, controller.signal)).rejects.toThrow();
  expect(get).toHaveBeenCalledTimes(1);
});
