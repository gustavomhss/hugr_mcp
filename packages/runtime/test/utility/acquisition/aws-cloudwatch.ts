// Synthetic logical GET = FilterLogEvents. JSON stream array, inclusive epoch-ms
// bounds, decimal limit. One account, region, group and stream. AWS applies one
// fixed app error term. One page across both windows, no log messages required.
// https://docs.aws.amazon.com/AmazonCloudWatchLogs/latest/APIReference/API_FilterLogEvents.html
// https://docs.aws.amazon.com/AmazonCloudWatchLogs/latest/APIReference/API_FilteredLogEvent.html
import { type Read, ReadFailure } from "../replay.js";

export const host = {
  groupArn: "arn:aws:logs:us-east-1:123456789012:log-group:/demo/previews",
  stream: "renderer", end: 1800000000,
};
const args = { windowMinutes: 5 };
const get = (result: unknown): Read => ({
  path: "FilterLogEvents", query: {
    logGroupIdentifier: host.groupArn, logStreamNames: '["renderer"]', filterPattern: "PreviewRenderError",
    startTime: "1799999400000", endTime: "1799999999999", limit: "24",
  }, result,
});
const event = (eventId: string, timestamp: number) => ({ eventId, timestamp, logStreamName: host.stream });
const early = event("a", 1799999400000);
const boundary = event("b", 1799999700000);
const late = event("c", 1799999999999);

export const cases: {
  name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string;
}[] = [
  {
    name: "recurrence-at-boundary", args, reads: [get({
      events: [early, boundary, event("d", 1799999700000), late], note: "private-fixture",
    })],
    expected: "PreviewRenderError prior 1 single, recent 3 repeated, delta +2, returned events only",
  },
  {
    name: "earlier-repeats", args,
    reads: [get({ events: [early, event("e", 1799999699999)] })],
    expected: "PreviewRenderError prior 2 repeated, recent 0, delta -2, returned events only",
  },
  {
    name: "empty-selection", args, reads: [get({ events: [] })],
    expected: "PreviewRenderError prior 0, recent 0, delta 0, returned events only",
  },
  {
    name: "partial-page", args, reads: [get({ events: [early], nextToken: "more" })],
    expected: "PreviewRenderError prior 1, recent 0 observed, partial page, delta unknown",
  },
  {
    name: "duplicate-event", args, reads: [get({ events: [early, early] })],
    expected: "PreviewRenderError recurrence unknown (malformed)",
  },
  {
    name: "timeout", args, reads: [get(new ReadFailure("timeout"))],
    expected: "PreviewRenderError recurrence unknown (timeout)",
  },
];
