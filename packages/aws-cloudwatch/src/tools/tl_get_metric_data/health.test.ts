import { expect, it, vi } from "vitest";
import { read, review } from "./health.js";

const args = { leftFunction: "blue", rightFunction: "green" };
const host = { ...args, accountId: "123456789012", region: "us-east-1", end: 3000 };
const signal = new AbortController().signal;
const left = {
  Id: "left", Label: "arn:aws:lambda:us-east-1:123456789012:function:blue",
  StatusCode: "Complete", Timestamps: [1800, 2100, 2700], Values: [99, 0, 9],
};
const right = {
  Id: "right", Label: "arn:aws:lambda:us-east-1:123456789012:function:green",
  StatusCode: "Complete", Timestamps: [2100, 2400, 2700], Values: [6, 80, 3],
};
const page = { MetricDataResults: [right, left], RequestId: "private" };
const getRaw = (value: unknown) => read({ get: vi.fn().mockResolvedValue(value) }, host, args, signal);

it("joins only exact timestamp pairs and keeps opposite differences, observed zero and gaps distinct", async () => {
  const get = vi.fn().mockResolvedValue(page);
  const raw = await read({ get }, host, args, signal);
  expect(get).toHaveBeenCalledExactlyOnceWith("GetMetricData", {
    StartTime: "1800", EndTime: "3000", ScanBy: "TimestampAscending", MaxDatapoints: "8",
    MetricDataQueries: JSON.stringify([left, right].map(({ Id, Label }, i) => ({
      Id, AccountId: host.accountId, Label, MetricStat: {
        Metric: { Namespace: "AWS/Lambda", MetricName: "Invocations",
          Dimensions: [{ Name: "FunctionName", Value: i ? "green" : "blue" }] },
        Period: 300, Stat: "Sum", Unit: "Count",
      },
    }))),
  }, signal);
  expect(JSON.stringify(raw)).not.toContain("private");
  expect(review(host, args, raw)).toMatchObject({
    answer: "paired 2/4, invocations left 9, right 9, combined 18, unequal 2/2",
    counts: { leftMissing: 1, rightMissing: 1, comparable: 2 },
    totals: { positiveDifference: 6, negativeMagnitude: 6 },
    rows: [
      { start: 1800, left: 99, right: null }, { start: 2100, difference: 6 },
      { start: 2400, left: null, right: 80 }, { start: 2700, difference: -6 },
    ],
  });
});

it("distinguishes no pairs from paired zero counts", async () => {
  const check = async (times: number[]) => review(host, args, await getRaw({
    MetricDataResults: [left, right].map(row => ({ ...row, Timestamps: times, Values: times.map(() => 0) })),
  }));
  expect(await check([])).toMatchObject({ answer: "paired 0/4, invocations unknown", combined: null, totals: null });
  expect(await check([1800])).toMatchObject({ combined: 0, counts: { comparable: 1 } });
});

it("requires the exact distinct functions and aligned scoped interval before reading", async () => {
  const get = vi.fn();
  for (const [scope, input] of [
    [host, { ...args, rightFunction: "other" }], [host, { ...args, end: 3000 }],
    [{ ...host, rightFunction: "blue" }, { ...args, rightFunction: "blue" }],
    [{ ...host, end: 1200 }, args], [{ ...host, end: 3001 }, args],
    [{ ...host, accountId: "1" }, args], [{ ...host, region: "*" }, args],
    [{ ...host, Expression: "override" }, args],
  ]) {
    await expect(read({ get }, scope, input, signal)).rejects.toThrow();
    expect(review(scope, input, { ...host, observation: "timeout" })).toBeNull();
  }
  expect(get).not.toHaveBeenCalled();
});

it("rechecks scoped evidence, timestamps, lengths, statuses and extra fields", async () => {
  const raw = await getRaw(page);
  if (typeof raw.observation === "string") throw Error("Expected samples");
  for (const patch of [
    { accountId: "999999999999" }, { region: "eu-west-1" }, { leftFunction: "green" },
    { end: 3300 }, { answer: "trusted" }, { observation: "ok" },
  ]) expect(review(host, args, { ...raw, ...patch })).toBeNull();
  for (const patch of [
    { status: "ok" }, { timestamps: [1800, 2100, 3000] }, { values: [1] }, { combined: 21 },
  ]) {
    const observation = { ...raw.observation, left: { ...raw.observation.left, ...patch } };
    expect(review(host, args, { ...raw, observation })).toBeNull();
  }
});

it.each([
  { Label: right.Label }, { Id: "right" }, { Id: "other" }, { StatusCode: "Unknown" },
  { Timestamps: [1500, 1800, 2100] }, { Timestamps: [1800, 2100, 3000] },
  { Timestamps: [1801, 2100, 2700] }, { Timestamps: [1800, 1800, 2700] },
  { Timestamps: [2700, 2100, 1800] }, { Values: [0, -1, 2] }, { Values: [1, 2, 0.5] },
  { Values: [0, 1, 1000000001] }, { Values: [1] }, { Values: undefined, Timestamps: undefined },
])("rejects ambiguous or invalid series %#", async patch => {
  const raw = await getRaw({ MetricDataResults: [{ ...left, ...patch }, right] });
  expect(review(host, args, raw)?.answer).toBe("invocations unknown, malformed");
});

it.each([
  [{ ...page, NextToken: "private" }, "truncated"],
  [{ ...page, Messages: [{ Value: "private" }] }, "provider message"],
  [{ MetricDataResults: [left, { ...right, Messages: [{ Code: "private" }] }] }, "provider message"],
  [{ MetricDataResults: [left, { ...right, StatusCode: "PartialData" }] }, "right PartialData"],
  [{ MetricDataResults: [{ Id: "left", StatusCode: "Forbidden" }, right] }, "left Forbidden"],
  [{ MetricDataResults: [left, { Id: "right", StatusCode: "InternalError" }] }, "right InternalError"],
  [{ MetricDataResults: [left] }, "malformed"],
  [{ MetricDataResults: [left, left, right] }, "malformed"],
] as const)("withholds totals on limited responses %#", async (value, reason) => {
  const raw = await getRaw(value);
  expect(JSON.stringify(raw)).not.toContain("private");
  expect(review(host, args, raw)?.answer).toBe("invocations unknown, " + reason);
});

it.each(["timeout", "rate_limited", "access_denied"])("retains %s and drops internal details", async reason => {
  const get = vi.fn().mockRejectedValue(Object.assign(Error("private"), { reason }));
  const raw = await read({ get }, host, args, signal);
  expect(raw).toEqual({ ...host, observation: reason });
  expect(review(host, args, raw)?.answer).toBe("invocations unknown, " + reason);
});

it("propagates cancellation before or during the read", async () => {
  const controller = new AbortController();
  const get = vi.fn(async () => { controller.abort(); return page; });
  await expect(read({ get }, host, args, controller.signal)).rejects.toThrow();
  await expect(read({ get }, host, args, controller.signal)).rejects.toThrow();
  expect(get).toHaveBeenCalledTimes(1);
});
