// Synthetic logs:FilterLogEvents reader pinned to one account, region, group and stream.
// Logical GET = AWS operation, with one JSON string array and decimal millisecond
// bounds (inclusive endTime). Two pages of 12 at most, including empty pages.
// AWS applies the fixed BatchCompleted filter. No inference about missing logs.
// https://docs.aws.amazon.com/AmazonCloudWatchLogs/latest/APIReference/API_FilterLogEvents.html
// https://docs.aws.amazon.com/AmazonCloudWatchLogs/latest/APIReference/API_FilteredLogEvent.html
import { type Read, ReadFailure } from "../replay.js";

export const host = {
  groupArn: "arn:aws:logs:us-east-1:123456789012:log-group:/app/batches",
  stream: "worker-blue", endMs: 1800000000000,
};
const args = { minutes: 5 };
const event = (eventId: string, timestamp: number) => ({
  eventId, timestamp, logStreamName: host.stream, message: "BatchCompleted private-fixture",
});
const first = event("one", 1799999700000);
const page = (result: unknown, nextToken?: string): Read => ({
  path: "FilterLogEvents", query: {
    logGroupIdentifier: host.groupArn, logStreamNames: '["worker-blue"]',
    startTime: "1799999700000", endTime: "1799999999999",
    filterPattern: "BatchCompleted", limit: "12", ...(nextToken ? { nextToken } : {}),
  }, result,
});
const partial = page({ events: [first], nextToken: "more" });

export const cases: {
  name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string;
}[] = [
  {
    name: "tied-events-across-pages", args, reads: [
      page({ events: [first, event("two", 1799999760000)], nextToken: "more" }),
      page({ events: [event("three", 1799999760000), event("four", 1799999999999)] }, "more"),
    ], expected: "BatchCompleted matches 4, span 299999 ms, returned logs only",
  },
  {
    name: "empty-first-page", args, reads: [
      page({ events: [], nextToken: "more" }), page({ events: [first] }, "more"),
    ], expected: "BatchCompleted matches 1, span 0 ms, returned logs only",
  },
  {
    name: "no-matches", args, reads: [page({ events: [] })],
    expected: "BatchCompleted matches 0, no observed span, returned logs only",
  },
  {
    name: "page-budget", args, reads: [
      partial, page({ events: [event("two", 1799999760000)], nextToken: "again" }, "more"),
    ], expected: "BatchCompleted matches 2, span 60000 ms, partial (page limit), total unknown",
  },
  {
    name: "wrong-stream", args, reads: [page({ events: [{ ...first, logStreamName: "other" }] })],
    expected: "BatchCompleted matches unknown (malformed)",
  },
  {
    name: "continuation-timeout", args, reads: [partial, page(new ReadFailure("timeout"), "more")],
    expected: "BatchCompleted matches 1, span 0 ms, partial (timeout), total unknown",
  },
];
