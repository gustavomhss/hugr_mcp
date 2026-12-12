// Synthetic reader bound to one account/region. Logical GET path = AWS operation.
// MetricDataQueries is JSON, times are epoch seconds, MaxDatapoints is decimal.
// Four five-minute slots, one page. FunctionName aggregates all versions/aliases.
// https://docs.aws.amazon.com/AmazonCloudWatch/latest/APIReference/API_GetMetricData.html
// https://docs.aws.amazon.com/AmazonCloudWatch/latest/APIReference/API_MetricDataResult.html
// https://docs.aws.amazon.com/lambda/latest/dg/monitoring-metrics-view.html
// https://docs.aws.amazon.com/lambda/latest/dg/monitoring-metrics-types.html
import { type Read, ReadFailure } from "../replay.js";

const args = { leftFunction: "orders-blue", rightFunction: "orders-green" };
export const host = { accountId: "123456789012", region: "us-east-1", ...args, end: 1800000000 };
const query = (Id: string, Value: string) => ({
  Id, AccountId: "123456789012", Label: "arn:aws:lambda:us-east-1:123456789012:function:" + Value,
  MetricStat: {
    Metric: { Namespace: "AWS/Lambda", MetricName: "Invocations", Dimensions: [{ Name: "FunctionName", Value }] },
    Period: 300, Stat: "Sum", Unit: "Count",
  },
});
const left = query("left", "orders-blue");
const right = query("right", "orders-green");
const metrics = (result: unknown): Read => ({
  path: "GetMetricData", query: {
    StartTime: "1799998800", EndTime: "1800000000", ScanBy: "TimestampAscending",
    MaxDatapoints: "8", MetricDataQueries: JSON.stringify([left, right]),
  }, result,
});
const points = ({ Id, Label }: typeof left, Timestamps: number[], Values: number[]) => ({
  Id, Label, Timestamps, Values, StatusCode: "Complete",
});
const times = [1799998800, 1799999100, 1799999400, 1799999700];
const blue = points(left, times, [12, 0, 8, 16]);
const green = points(right, times, [7, 5, 8, 21]);

export const cases: {
  name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string;
}[] = [
  {
    name: "reversed-series", args, reads: [metrics({
      MetricDataResults: [green, blue], RequestId: "private-fixture",
    })], expected: "paired 4/4, invocations left 36, right 41, combined 77, unequal 3/4",
  },
  {
    name: "offset-gaps", args, reads: [metrics({ MetricDataResults: [
      points(left, [1799998800, 1799999100, 1799999700], [93, 0, 5]),
      points(right, [1799999100, 1799999400, 1799999700], [4, 99, 5]),
    ] })], expected: "paired 2/4, invocations left 5, right 9, combined 14, unequal 1/2",
  },
  {
    name: "no-overlap", args, reads: [metrics({ MetricDataResults: [
      points(left, [1799998800], [12]), points(right, [1799999100], [5]),
    ] })], expected: "paired 0/4, invocations unknown",
  },
  {
    name: "partial-series", args, reads: [metrics({
      MetricDataResults: [blue, { ...green, StatusCode: "PartialData" }],
    })], expected: "invocations unknown, right PartialData",
  },
  {
    name: "wrong-function", args, reads: [metrics({
      MetricDataResults: [blue, { ...green, Label: blue.Label }],
    })], expected: "invocations unknown, malformed",
  },
  {
    name: "timeout", args, reads: [metrics(new ReadFailure("timeout"))],
    expected: "invocations unknown, timeout",
  },
];
