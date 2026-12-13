import { describe, expect, it, vi } from "vitest";
import { read, review } from "./health.js";

const host = {
  organization: "scope", project: "web", environment: "prod", spanOp: "db",
  end: "2026-06-01T00:00:00Z", minSpans: 50,
};
const args = { quantile: "p99" };
const signal = new AbortController().signal;
const end = Date.parse(host.end), start = end - 7_200_000;
function page(yAxis: string, before: number, after: number) {
  const count = yAxis === "count()";
  return {
    meta: { dataset: "spans", start, end, ingestion: { status: "healthy", completeThrough: end } },
    timeSeries: [{
      yAxis, groupBy: [{ key: "project", value: "web" }], debug: "private",
      meta: { interval: 3600, valueUnit: count ? null : "millisecond", valueType: count ? "integer" : "duration" },
      values: [{ timestamp: start, value: before, incomplete: false },
        { timestamp: start + 3_600_000, value: after, incomplete: false }],
    }],
  };
}
const counts = page("count()", 50, 120);
const duration = page("p99(span.duration)", 3.75, 2.5);
const collect = (first: unknown = counts, second: unknown = duration) =>
  read({ get: vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second) }, host, args, signal);

describe("sampled span duration by hour", () => {
  it("queries adjacent UTC buckets, filters host scope, and reports signed changes", async () => {
    const get = vi.fn().mockResolvedValueOnce(counts).mockResolvedValueOnce(duration);
    const data = await read({ get }, host, args, signal);
    expect(get.mock.calls).toEqual(["count()", "p99(span.duration)"].map(yAxis => [
      "/api/0/organizations/scope/events-timeseries/", {
        dataset: "spans", project: "web", environment: "prod", query: "span.op:db",
        interval: "1h", start: "2026-05-31T22:00:00.000Z", end: host.end, disableAggregateExtrapolation: "1",
        topEvents: "1", groupBy: "project", excludeOther: "1", sort: yAxis, yAxis,
      }, signal,
    ]));
    expect(JSON.stringify(data)).not.toContain("private");
    expect(review(host, args, data)).toEqual({
      answer: "p99_ms:3.75->2.5 delta_ms:-1.25 change_pct:-33.33 sampled_spans:50->120",
      sampledSpans: { before: 50, after: 120 }, deltaMs: -1.25, changePct: -33.33,
    });
  });

  it("keeps zero baseline absolute change and withholds low-volume comparisons", async () => {
    expect(review(host, args, await collect(counts, page("p99(span.duration)", 0, 5))))
      .toMatchObject({ deltaMs: 5, changePct: null });
    expect(review(host, args, await collect(page("count()", 0, 120))))
      .toMatchObject({ answer: "unavailable:low_volume sampled_spans:0->120" });
  });

  it("requires both complete buckets, matching scope, axis, units, and ingestion coverage", async () => {
    const { meta, timeSeries: [s] } = duration;
    const [a, b] = s!.values;
    const patch = (change: object) => ({ meta, timeSeries: [{ ...s, ...change }] });
    for (const [body, reason] of [
      [patch({ values: [b, a] }), "window_mismatch"],
      [patch({ values: [a, a] }), "window_mismatch"],
      [patch({ values: [a] }), "incomplete"],
      [patch({ values: [a, { ...b, incomplete: true }] }), "incomplete"],
      [patch({ values: [a, { ...b, value: null }] }), "no_data"],
      [patch({ values: [a, { ...b, value: -1 }] }), "malformed"],
      [patch({ groupBy: [{ key: "project", value: "another" }] }), "scope_mismatch"],
      [patch({ yAxis: "p95(span.duration)" }), "scope_mismatch"],
      [patch({ meta: { ...s!.meta, valueUnit: "second" } }), "malformed"],
      [patch({ meta: { ...s!.meta, interval: 1800 } }), "malformed"],
      [{ meta, timeSeries: [] }, "no_data"],
      [{ meta, timeSeries: [s, s] }, "malformed"],
      [{ ...duration, meta: { ...meta, end: end + 1 } }, "window_mismatch"],
      [{ ...duration, meta: { ...meta, ingestion: { status: "healthy", completeThrough: end - 1 } } }, "incomplete"],
    ] as const) {
      expect(review(host, args, await collect(counts, body))).toMatchObject({ reason, sampledSpans: { before: 50, after: 120 } });
    }
    expect(review(host, args, await collect(page("count()", 50, 100.5)))).toMatchObject({ reason: "malformed" });
  });

  it("rejects invalid scopes and requests before any read", async () => {
    const get = vi.fn();
    for (const patch of [{ project: "-1" }, { organization: "../x" }, { environment: "*" }, { spanOp: "db OR x" },
      { end: "2026-06-01T00:05:00Z" }, { minSpans: 0 }]) {
      await expect(read({ get }, { ...host, ...patch }, args, signal)).rejects.toThrow();
    }
    for (const input of [{}, { quantile: "avg" }, { ...args, project: "other" }]) {
      await expect(read({ get }, host, input, signal)).rejects.toThrow();
    }
    expect(get).not.toHaveBeenCalled();
  });

  it("rejects forged bindings, conclusions, measurements and statuses", async () => {
    const data = await collect();
    const { result } = data;
    if (result.state !== "observed") throw Error("Expected counts");
    for (const patch of [{ project: "other" }, { environment: "qa" }, { minSpans: 1 }, { end: "2026-06-01T01:00:00Z" }]) {
      expect(review({ ...host, ...patch }, args, data)).toBeNull();
    }
    expect(review(host, { quantile: "p50" }, data)).toBeNull();
    expect(review(host, args, { ...data, answer: "ok" })).toBeNull();
    for (const patch of [{ axis: "p50(span.duration)" }, { before: -2 }, { end: start }, { project: "wrong" },
      { state: "other" }, { changePct: 1 }]) {
      expect(review(host, args, { ...data, result: { ...result, latency: { ...result.latency, ...patch } } })).toBeNull();
    }
    expect(review(host, args, { ...data, result: { ...result, counts: { ...result.counts, after: 1.5 } } })).toBeNull();
  });

  it.each(["access_denied", "rate_limited", "timeout", "not_found", "unavailable"])("stops on %s", async reason => {
    const get = vi.fn().mockRejectedValue(Object.assign(new Error("private"), { reason }));
    const data = await read({ get }, host, args, signal);
    expect(get).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(data)).not.toContain("private");
    expect(review(host, args, data)).toEqual({ answer: "unavailable:" + reason, reason });
  });

  it("propagates cancellation before or during collection", async () => {
    const controller = new AbortController();
    const get = vi.fn(async () => { controller.abort(); return counts; });
    await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    await expect(read({ get }, host, args, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(get).toHaveBeenCalledTimes(1);
  });
});
