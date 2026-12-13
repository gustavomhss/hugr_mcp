// Synthetic logical GETs: paths are AWS operations, parameters use flattened query members,
// timestamps are UTC milliseconds. The reader pins account and region for BOTH operations.
// Single non-cluster DB. Compare the last completed minute's minimum with observed allocation,
// which may differ from usable capacity or historical allocation. No health or growth inference.
// https://docs.aws.amazon.com/AmazonRDS/latest/APIReference/API_DescribeDBInstances.html
// https://docs.aws.amazon.com/AmazonRDS/latest/APIReference/API_DBInstance.html
// https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/rds-metrics.html
// https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/dimensions.html
// https://docs.aws.amazon.com/AmazonCloudWatch/latest/APIReference/API_GetMetricStatistics.html
import { type Read, ReadFailure } from "../replay.js";

export const host = {
  instanceArn: "arn:aws:rds:us-east-1:000000000000:db:ledger-demo",
  asOf: "2026-11-01T04:00:00.000Z",
};
const args = { minutes: 3 };
const db = {
  DBInstanceIdentifier: "ledger-demo", DBInstanceArn: host.instanceArn, Engine: "postgres",
  AllocatedStorage: 80, InstanceCreateTime: "2026-10-01T04:00:00.000Z", DBName: "private-fixture",
};
const describe: Read = {
  path: "DescribeDBInstances", query: { DBInstanceIdentifier: host.instanceArn }, result: { DBInstances: [db] },
};
const query = {
  Namespace: "AWS/RDS", MetricName: "FreeStorageSpace", Period: "60", Unit: "Bytes",
  "Dimensions.member.1.Name": "DBInstanceIdentifier", "Dimensions.member.1.Value": "ledger-demo",
  "Statistics.member.1": "Minimum", StartTime: "2026-11-01T03:57:00.000Z", EndTime: host.asOf,
};
function metrics(...Datapoints: unknown[]): Read {
  return { path: "GetMetricStatistics", query, result: { Label: "FreeStorageSpace", Datapoints } };
}
const first = { Timestamp: query.StartTime, Minimum: 17179869184, Unit: "Bytes" };
const second = { ...first, Timestamp: "2026-11-01T03:58:00.000Z", Minimum: 4294967296 };
const last = { ...first, Timestamp: "2026-11-01T03:59:00.000Z", Minimum: 10737418240 };

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "unordered_storage_rebound", args, reads: [describe, metrics(last, first, second)],
    expected: "Last minute minimum free 12.50% of 80 GiB allocated, 3/3 minutes observed" },
  { name: "zero_free_partial", args, reads: [describe, metrics({ ...last, Minimum: 0 }, first)],
    expected: "Last minute minimum free 0.00% of 80 GiB allocated, 2/3 minutes observed" },
  { name: "stale_minimum", args, reads: [describe, metrics(first, second)],
    expected: "Last minute unavailable, 2/3 minutes observed" },
  { name: "no_samples", args, reads: [describe, metrics()],
    expected: "Last minute unavailable, 0/3 minutes observed" },
  { name: "metric_timeout", args, reads: [describe, { ...metrics(), result: new ReadFailure("timeout") }],
    expected: "FreeStorageSpace timeout" },
  { name: "foreign_instance", args, reads: [{ ...describe, result: {
    DBInstances: [{ ...db, DBInstanceArn: host.instanceArn.replace("east", "west") }],
  } }], expected: "RDS allocation wrong_source" },
];
