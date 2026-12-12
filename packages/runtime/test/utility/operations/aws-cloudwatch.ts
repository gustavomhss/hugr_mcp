// Synthetic metric alarm in one scoped region. One hour, newest 20 StateUpdate rows.
// Logical GET path = AWS operation. AlarmNames is a singleton list, numeric parameters
// are decimal strings, timestamps are epoch seconds. The default type is MetricAlarm.
// https://docs.aws.amazon.com/AmazonCloudWatch/latest/APIReference/API_DescribeAlarms.html
// https://docs.aws.amazon.com/AmazonCloudWatch/latest/APIReference/API_DescribeAlarmHistory.html
// https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/example_cloudwatch_DescribeAlarmHistory_section.html
import { type Read, ReadFailure } from "../replay.js";

export const host = { alarmArn: "arn:aws:cloudwatch:us-east-1:123456789012:alarm:cart-delay", end: 1800000000 };
const args = { alarmName: "cart-delay" };
const detail = (StateValue: string, extra = {}): Read => ({
  path: "DescribeAlarms", query: { AlarmNames: "cart-delay", MaxRecords: "1" },
  result: { MetricAlarms: [{
    AlarmArn: host.alarmArn, AlarmName: "cart-delay", StateValue, StateUpdatedTimestamp: 1799999900,
    StateReason: "private-fixture", ...extra,
  }] },
});
const history = (result: unknown): Read => ({
  path: "DescribeAlarmHistory", query: {
    AlarmName: "cart-delay", HistoryItemType: "StateUpdate", ScanBy: "TimestampDescending",
    StartDate: "1799996400", EndDate: "1800000000", MaxRecords: "20",
  }, result,
});
const update = (Timestamp: number, from: string, to: string) => ({
  Timestamp, AlarmName: "cart-delay", AlarmType: "MetricAlarm", HistoryItemType: "StateUpdate",
  HistoryData: JSON.stringify({
    version: "1.0", oldState: { stateValue: from }, newState: { stateValue: to, stateReason: "private-fixture" },
  }),
});

export const cases: {
  name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string;
}[] = [
  {
    name: "two-alarm-entries", args, reads: [detail("ALARM"), history({ AlarmHistoryItems: [
      update(1799999900, "OK", "ALARM"), update(1799999500, "ALARM", "OK"),
      update(1799998400, "OK", "ALARM"), update(1799997200, "INSUFFICIENT_DATA", "OK"),
    ] })], expected: "ALARM, updates 4, observed ALARM entries 2",
  },
  {
    name: "partial-evaluation", args, reads: [
      detail("OK", { EvaluationState: "PARTIAL_DATA" }), history({ AlarmHistoryItems: [] }),
    ], expected: "OK (PARTIAL_DATA), updates 0, observed ALARM entries 0",
  },
  {
    name: "history-timeout", args, reads: [detail("INSUFFICIENT_DATA"), history(new ReadFailure("timeout"))],
    expected: "INSUFFICIENT_DATA, history timeout",
  },
  {
    name: "wrong-region", args, reads: [detail("OK", { AlarmArn: host.alarmArn.replace("us-east", "us-west") })],
    expected: "alarm malformed",
  },
  {
    name: "history-cutoff", args, reads: [detail("OK"), history({
      AlarmHistoryItems: [update(1799999900, "ALARM", "OK")], NextToken: "private-fixture",
    })], expected: "OK, updates 1, observed ALARM entries 0, truncated",
  },
  {
    name: "state-disagreement", args, reads: [detail("OK"), history({
      AlarmHistoryItems: [update(1799999800, "OK", "ALARM")],
    })], expected: "OK, updates 1, observed ALARM entries 1, snapshot mismatch",
  },
];
