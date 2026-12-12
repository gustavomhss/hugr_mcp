import { expect, it, vi } from "vitest";
import { read, review } from "./collection-pilot.js";

const host = { metricAlias: "latency", unitAlias: "ms", comparisonKey: "queue",
  statistic: "bucket_average", baselineStart: 1700000000, recentStart: 1700000300,
  windowEnd: 1700000480, periodSeconds: 60, deviationThreshold: 2 };
const args = { metricAlias: host.metricAlias };
const source = "fixture:aws-cloudwatch/metric_anomaly_check";
const points = [9, 11, 9, 11, 10, 12, 13, 14].map((value, i) => ({
  start: host.baselineStart + i * 60, value,
}));
const { metricAlias, unitAlias, comparisonKey, statistic, periodSeconds } = host;
const series = { metricAlias, unitAlias, comparisonKey, statistic, periodSeconds };
const baseline = { series, start: host.baselineStart, end: host.recentStart, points: points.slice(0, 5) };
const recent = { series, start: host.recentStart, end: host.windowEnd, points: points.slice(5) };
const sample = { baseline, recent };
const signal = new AbortController().signal;
function collect(windows: object) {
  return read({ get: async () => ({ source, ...windows, note: "omit-me" }) }, host, args, signal);
}

it("recomputes the observed comparison and omits unrelated context", async () => {
  const raw = await collect(sample);
  expect(JSON.stringify(raw)).not.toContain("omit-me");
  expect(review(host, args, raw)?.answer).toBe("Observed buckets only: 5/5 baseline, 3/3 recent, 2/3 outside, mean above_band");
});

it("retains incomplete observations", async () => {
  const raw = await collect({ baseline: { ...baseline, points: baseline.points.slice(1) }, recent });
  expect(review(host, args, raw)?.answer).toBe("Observed buckets only: 4/5 baseline, 3/3 recent, unknown (insufficient_coverage)");
});

it("rejects tampered source, host, request, snapshot and supplied conclusions", async () => {
  const raw = await collect(sample);
  const changed = { ...host, points, unitAlias: "seconds" };
  expect(review({ ...host, unitAlias: "seconds" }, args, raw)).toBeNull();
  expect(review(host, { metricAlias: "elsewhere" }, raw)).toBeNull();
  expect(review(host, args, { ...raw, observation: { source: "other", snapshot: { ...host, points } } })).toBeNull();
  expect(review(host, args, { ...raw, observation: { source, snapshot: changed } })).toBeNull();
  expect(review(host, args, { ...raw, answer: "invented" })).toBeNull();
  expect(review(host, args, { ...raw, failure: "timeout" })).toBeNull();
});

it("avoids reads when cancelled or out of scope", async () => {
  const get = vi.fn(async () => null);
  await expect(read({ get }, host, { metricAlias: "elsewhere" }, signal)).rejects.toThrow();
  await expect(read({ get }, host, args, AbortSignal.abort())).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
});

it("distinguishes malformed data, scope mismatch and typed failures", async () => {
  expect((await collect({ baseline: { ...baseline, points: [...baseline.points, points[0]] }, recent })).failure).toBe("malformed");
  expect((await collect({ baseline, recent: { ...recent, series: { ...series, unitAlias: "seconds" } } })).failure).toBe("scope_mismatch");
  const get = async () => { throw Object.assign(Error("omit-me"), { reason: "timeout" }); };
  const raw = await read({ get }, host, args, signal);
  expect(review(host, args, raw)?.answer).toBe("Observed buckets only: unknown (timeout)");
  expect(JSON.stringify(raw)).not.toContain("omit-me");
});

it("checks each half-open window before joining raw points", async () => {
  const shifted = { ...baseline, end: baseline.end + 60 };
  expect((await collect({ baseline: shifted, recent })).failure).toBe("scope_mismatch");
  const mixed = { ...recent, points: [points[0]] };
  expect((await collect({ baseline, recent: mixed })).failure).toBe("scope_mismatch");
  const raw = await collect({ baseline, recent: { ...recent, points: [] } });
  expect(review(host, args, raw)?.answer).toBe("Observed buckets only: 5/5 baseline, 0/3 recent, unknown (insufficient_coverage)");
});
