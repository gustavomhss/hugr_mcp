import { expect, it, vi } from "vitest";
import { read, review } from "./operations.js";

const host = { alarmArn: "arn:aws:cloudwatch:us-east-1:123456789012:alarm:queue", end: 4000 };
const args = { alarmName: "queue" };
const signal = new AbortController().signal;
const alarm = {
  AlarmName: "queue", AlarmArn: host.alarmArn, StateValue: "ALARM", StateUpdatedTimestamp: 4000,
  StateReason: "private",
};
const event = {
  AlarmName: "queue", AlarmType: "MetricAlarm", HistoryItemType: "StateUpdate", Timestamp: 4000,
  HistoryData: JSON.stringify({
    version: "1.0", oldState: { stateValue: "OK" }, newState: { stateValue: "ALARM", stateReason: "private" },
  }),
};
const page = (result: unknown) => ({
  get: vi.fn().mockResolvedValueOnce({ MetricAlarms: [alarm] }).mockResolvedValueOnce(result),
});

it("bounds reads, retains the timeline and reveals gaps without exposing provider text", async () => {
  const reader = page({ AlarmHistoryItems: [
    event, { ...event, Timestamp: 3999.01 }, { ...event, Timestamp: 400, HistoryData: "private" },
  ], NextToken: "private" });
  const raw = await read(reader, host, args, signal);
  expect(reader.get.mock.calls).toEqual([
    ["DescribeAlarms", { AlarmNames: "queue", MaxRecords: "1" }, signal],
    ["DescribeAlarmHistory", {
      AlarmName: "queue", HistoryItemType: "StateUpdate", ScanBy: "TimestampDescending",
      StartDate: "400", EndDate: "4000", MaxRecords: "20",
    }, signal],
  ]);
  expect(JSON.stringify(raw)).not.toContain("private");
  expect(review(host, args, raw)).toMatchObject({
    answer: "ALARM, updates 3, observed ALARM entries 2, truncated, unknown update, discontinuous history",
    latestAlarmEntry: 4000,
    observation: { history: { rows: [
      { at: 4000, change: { from: "OK", to: "ALARM" } },
      { at: 3999.01, change: { from: "OK", to: "ALARM" } }, { at: 400, change: null },
    ] } },
  });
});

it("binds operator, scope and window before reading and again at review", async () => {
  const reader = page({ AlarmHistoryItems: [event] });
  for (const [scope, input] of [
    [host, { alarmName: "other" }], [host, { ...args, end: 4000 }],
    [{ ...host, end: 3599 }, args], [{ ...host, alarmArn: "queue" }, args],
  ]) {
    await expect(read(reader, scope, input, signal)).rejects.toThrow();
    expect(review(scope, input, { ...host, observation: "timeout" })).toBeNull();
  }
  expect(reader.get).not.toHaveBeenCalled();
  const raw = await read(reader, host, args, signal);
  expect(review({ ...host, end: 4001 }, args, raw)).toBeNull();
  expect(review(host, args, { ...raw, alarmArn: host.alarmArn.replace("123", "456") })).toBeNull();
  expect(review(host, args, { ...raw, answer: "OK" })).toBeNull();
  const forged = JSON.parse(JSON.stringify(raw));
  forged.observation.history.rows[0].at = 399;
  expect(review(host, args, forged)).toBeNull();
});

it.each([
  [{ MetricAlarms: [] }, "not_found"],
  [{ MetricAlarms: [], NextToken: "opaque" }, "truncated"],
  [{ MetricAlarms: [alarm, alarm] }, "malformed"],
  [{ MetricAlarms: [{ ...alarm, AlarmArn: host.alarmArn.replace("123", "456") }] }, "malformed"],
  [{ MetricAlarms: [{ ...alarm, AlarmName: "unknown" }] }, "malformed"],
  [{ MetricAlarms: [{ ...alarm, StateUpdatedTimestamp: 4001 }] }, "malformed"],
])("stops on an unverified alarm %#", async (result, expected) => {
  const get = vi.fn().mockResolvedValueOnce(result);
  expect(review(host, args, await read({ get }, host, args, signal))?.answer).toBe("alarm " + expected);
  expect(get).toHaveBeenCalledTimes(1);
});

it.each([
  [{ ...event, Timestamp: 399 }], [{ ...event, Timestamp: 4001 }],
  [{ ...event, AlarmName: "other" }], [{ ...event, AlarmType: "CompositeAlarm" }],
  [{ ...event, HistoryItemType: "Action" }], [event, event],
  [{ ...event, Timestamp: 3900 }, event], Array.from({ length: 21 }, (_, i) => ({ ...event, Timestamp: 4000 - i })),
].map(rows => ({ rows })))("rejects invalid history and preserves current state %#", async ({ rows }) => {
  const raw = await read(page({ AlarmHistoryItems: rows }), host, args, signal);
  expect(review(host, args, raw)?.answer).toBe("ALARM, history malformed");
});

it.each(["timeout", "access_denied", "rate_limited"])("preserves scoped failure %s", async reason => {
  const get = vi.fn().mockResolvedValueOnce({ MetricAlarms: [alarm] })
    .mockRejectedValueOnce(Object.assign(new Error("private"), { reason }));
  const raw = await read({ get }, host, args, signal);
  expect(JSON.stringify(raw)).not.toContain("private");
  expect(review(host, args, raw)?.answer).toBe("ALARM, history " + reason);
});

it("honors cancellation before and during an observation", async () => {
  const controller = new AbortController();
  const get = vi.fn(async () => { controller.abort(); return { MetricAlarms: [alarm] }; });
  await expect(read({ get }, host, args, controller.signal)).rejects.toThrow();
  await expect(read({ get }, host, args, controller.signal)).rejects.toThrow();
  expect(get).toHaveBeenCalledTimes(1);
});
