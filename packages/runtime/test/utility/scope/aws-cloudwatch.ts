// Synthetic reader pinned to one account, region and application. Logical GET path
// = AWS operation, arrays encoded as JSON and times normalized to epoch seconds.
// Require Label equal to the metric name. AWS does not echo the dimension.
// One read, up to twelve five-minute buckets with integral positive sample counts.
// https://docs.aws.amazon.com/AmazonCloudWatch/latest/APIReference/API_GetMetricStatistics.html
// https://docs.aws.amazon.com/AmazonCloudWatch/latest/APIReference/API_Datapoint.html
// https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/Statistics-definitions.html
import { type Read, ReadFailure } from "../replay.js";

export const host = { accountId: "123456789012", region: "us-east-1", app: "checkout", end: 1800000000 };
const args = { buckets: 3 };
const get = (result: unknown): Read => ({
  path: "GetMetricStatistics", query: {
    Namespace: "Demo/App", MetricName: "RequestLatency", Unit: "Milliseconds",
    Dimensions: '[{"Name":"Application","Value":"checkout"}]',
    Statistics: '["SampleCount","Sum","Minimum","Maximum"]',
    StartTime: "1799999100", EndTime: "1800000000", Period: "300",
  }, result,
});
const point = (Timestamp: number, SampleCount: number, Sum: number, Minimum: number, Maximum: number) =>
  ({ Timestamp, SampleCount, Sum, Minimum, Maximum, Unit: "Milliseconds" });
const a = point(1799999100, 1, 120, 120, 120);
const b = point(1799999400, 7, 70, 1, 24);
const c = point(1799999700, 2, 110, 10, 100);
const Label = "RequestLatency";

export const cases: {
  name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string;
}[] = [
  {
    name: "unequal-sample-counts", args,
    reads: [get({ Label, Datapoints: [c, a, b], RequestId: "private-fixture" })],
    expected: "latency 3/3 buckets, 10 samples, mean 30 ms, min 1 ms, max 120 ms, observed samples only",
  },
  {
    name: "middle-gap", args, reads: [get({ Label, Datapoints: [c, a] })],
    expected: "latency 2/3 buckets, 3 samples, mean 76.67 ms, min 10 ms, max 120 ms, observed samples only",
  },
  {
    name: "no-points", args, reads: [get({ Label, Datapoints: [] })],
    expected: "latency 0/3 buckets, unknown, no observed samples",
  },
  {
    name: "duplicate-start", args, reads: [get({ Label, Datapoints: [b, b] })],
    expected: "latency unknown (malformed)",
  },
  {
    name: "impossible-extrema", args, reads: [get({ Label, Datapoints: [{ ...c, Sum: 120 }] })],
    expected: "latency unknown (malformed)",
  },
  {
    name: "timeout", args, reads: [get(new ReadFailure("timeout"))],
    expected: "latency unknown (timeout)",
  },
];
