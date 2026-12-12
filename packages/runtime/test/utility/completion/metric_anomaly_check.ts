// Local synthetic host projection. No provider endpoint.
import { type Read, ReadFailure } from "../replay.js";

export const description = "Compare recent metric buckets against a baseline sample deviation band.";
export const limitation = /Observed buckets only/;
export const host = { metricAlias: "latency", unitAlias: "ms", comparisonKey: "queue",
  statistic: "bucket_average", baselineStart: 1700000000, recentStart: 1700000300,
  windowEnd: 1700000480, periodSeconds: 60, deviationThreshold: 2 };
const args = { metricAlias: host.metricAlias };
const path = "fixture:aws-cloudwatch/metric_anomaly_check";
const query = { ...args };
const points = [9, 11, 9, 11, 10, 12, 13, 14].map((value, i) => ({
  start: host.baselineStart + i * 60, value,
}));
const { metricAlias, unitAlias, comparisonKey, statistic, periodSeconds } = host;
const series = { metricAlias, unitAlias, comparisonKey, statistic, periodSeconds };
const baseline = { series, start: host.baselineStart, end: host.recentStart, points: points.slice(0, 5) };
const recent = { series, start: host.recentStart, end: host.windowEnd, points: points.slice(5) };
const sample = { baseline, recent };
function projection(windows: object, extra = {}): Read {
  return { path, query, result: { source: path, ...windows, ...extra } };
}

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "strict_band", args, reads: [projection(sample, { note: "private-fixture" })],
    expected: "Observed buckets only: 5/5 baseline, 3/3 recent, 2/3 outside, mean above_band" },
  { name: "gap", args, reads: [projection({ baseline: { ...baseline, points: baseline.points.slice(1) }, recent })],
    expected: "Observed buckets only: 4/5 baseline, 3/3 recent, unknown (insufficient_coverage)" },
  { name: "constant", args, reads: [projection({ baseline: { ...baseline, points: baseline.points.map(p => ({ ...p, value: 8 })) }, recent })],
    expected: "Observed buckets only: 5/5 baseline, 3/3 recent, unknown (flat_baseline)" },
  { name: "wrong_scope", args, reads: [projection({ baseline, recent: { ...recent, series: { ...series, unitAlias: "seconds" } } })],
    expected: "Observed buckets only: unknown (scope_mismatch)" },
  { name: "unavailable", args, reads: [{ path, query, result: new ReadFailure("unavailable") }],
    expected: "Observed buckets only: unknown (unavailable)" },
  { name: "timeout", args, reads: [{ path, query, result: new ReadFailure("timeout") }],
    expected: "Observed buckets only: unknown (timeout)" },
];
