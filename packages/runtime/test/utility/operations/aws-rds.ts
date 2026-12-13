// Logical GET path = RDS action, query = action parameters. Synthetic DescribeEventsResult,
// timestamps serialized as UTC milliseconds. One configured DB, closed interval, 3 x 20 rows.
// Failover category rows can include starts and completions of the same incident.
// https://docs.aws.amazon.com/AmazonRDS/latest/APIReference/API_DescribeEvents.html
// https://docs.aws.amazon.com/AmazonRDS/latest/APIReference/API_Event.html
// https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_Events.Messages.html
import { type Read, ReadFailure } from "../replay.js";

export const host = {
  instanceArn: "arn:aws:rds:us-east-1:000000000000:db:shop-demo",
  asOf: "2026-11-01T04:00:00.000Z",
};
const args = { minutes: 60 };
const query = {
  SourceType: "db-instance", SourceIdentifier: "shop-demo", MaxRecords: "20",
  StartTime: "2026-11-01T03:00:00.000Z", EndTime: host.asOf,
};
const row = {
  SourceType: "db-instance", SourceIdentifier: "shop-demo", SourceArn: host.instanceArn,
  Date: "2026-11-01T03:55:00.000Z", EventCategories: ["failover"], Message: "private-fixture",
};
const backup = { ...row, Date: query.StartTime, EventCategories: ["backup"] };
function page(result: unknown, Marker?: string): Read {
  return { path: "DescribeEvents", query: Marker ? { ...query, Marker } : query, result };
}

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "out_of_order_failover", args, reads: [
    page({ Events: [row, backup], Marker: "next" }),
    page({ Events: [{ ...row, Date: "2026-11-01T03:15:00.000Z", EventCategories: ["availability", "failover"] }] }, "next"),
  ], expected: "RDS rows 3, failover category 2" },
  { name: "backup_only", args, reads: [page({ Events: [backup] })], expected: "RDS rows 1, failover category 0" },
  { name: "empty_window", args, reads: [page({ Events: [] })], expected: "RDS rows 0, failover category 0" },
  { name: "unavailable", args, reads: [page(new ReadFailure("unavailable"))], expected: "RDS history unavailable" },
  { name: "second_page_timeout", args, reads: [
    page({ Events: [row], Marker: "more" }), page(new ReadFailure("timeout"), "more"),
  ], expected: "RDS rows 1, failover category 1, partial timeout" },
  { name: "different_instance", args, reads: [page({ Events: [{ ...row, SourceIdentifier: "other" }] })],
    expected: "RDS history wrong_source" },
];
