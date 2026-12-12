// Synthetic org:read. One project group, fixed environment and span operation, two hourly buckets.
// Separate sampled axes are not atomic. Counts describe recorded spans, not all traffic or cause.
// https://docs.sentry.io/api/explore/query-explore-events-in-timeseries-format/
import { type Read, ReadFailure } from "../replay.js";

export const host = {
  organization: "shop", project: "checkout", environment: "prod", spanOp: "http.server",
  end: "2026-11-08T02:00:00Z", minSpans: 100,
};
const args = { quantile: "p95" };
function series(yAxis: string, before: number, after: number, incomplete = false, project = "checkout"): Read {
  const count = yAxis === "count()";
  return {
    path: "/api/0/organizations/shop/events-timeseries/",
    query: {
      dataset: "spans", project: "checkout", environment: "prod", query: "span.op:http.server",
      start: "2026-11-08T00:00:00.000Z", end: host.end, interval: "1h", disableAggregateExtrapolation: "1",
      groupBy: "project", topEvents: "1", excludeOther: "1", sort: yAxis, yAxis,
    },
    result: {
      meta: { dataset: "spans", start: 1794096000000, end: 1794103200000,
        ingestion: { status: "healthy", completeThrough: 1794103200000 } },
      timeSeries: [{
        yAxis, groupBy: [{ key: "project", value: project }],
        meta: { interval: 3600, valueUnit: count ? null : "millisecond", valueType: count ? "integer" : "duration" },
        values: [
          { timestamp: 1794096000000, value: before, incomplete: false },
          { timestamp: 1794099600000, value: after, incomplete },
        ],
        debug: "private-fixture",
      }],
    },
  };
}
const counts = series("count()", 1200, 900);
const p95 = "p95(span.duration)";

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "higher_tail_lower_volume", args, reads: [counts, series(p95, 200, 350)],
    expected: "p95_ms:200->350 delta_ms:150 change_pct:75 sampled_spans:1200->900" },
  { name: "zero_baseline", args: { quantile: "p50" }, reads: [counts, series("p50(span.duration)", 0, 14)],
    expected: "p50_ms:0->14 delta_ms:14 change_pct:unknown sampled_spans:1200->900" },
  { name: "thin_sample", args, reads: [series("count()", 100, 99), series(p95, 200, 3000)],
    expected: "unavailable:low_volume sampled_spans:100->99" },
  { name: "pending_bucket", args, reads: [counts, series(p95, 200, 170, true)],
    expected: "unavailable:incomplete sampled_spans:1200->900" },
  { name: "other_project", args, reads: [series("count()", 400, 800, false, "other")],
    expected: "unavailable:scope_mismatch" },
  { name: "timeout", args, reads: [counts, { ...series(p95, 200, 350), result: new ReadFailure("timeout") }],
    expected: "unavailable:timeout sampled_spans:1200->900" },
];
