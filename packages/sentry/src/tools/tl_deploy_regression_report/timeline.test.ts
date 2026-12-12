import { expect, it, vi } from "vitest";
import { readSessionTimeline, sessionTimelineSchema } from "./timeline.js";

const start = "2026-01-01T00:00:00Z", middle = "2026-01-01T01:00:00Z", end = "2026-01-01T02:00:00Z";
const scope = { organization: "demo", projectId: 17, environment: "prod", start, end };
const by = { project: 17, environment: "prod" };
const group = { by, series: { "sum(session)": [50, 100], "crash_rate(session)": [0, 0.05] } };
const data = { start, end, query: "", intervals: [start, middle], groups: [group], other: "private" };
const hours = [{ at: 1767225600, sessions: 50, crashRate: 0 }, { at: 1767229200, sessions: 100, crashRate: 0.05 }];
const signal = new AbortController().signal;

async function read(value: unknown, policy = scope) {
  const get = vi.fn(async () => {
    if (value instanceof Error) throw value;
    return value;
  });
  const result = await readSessionTimeline({ get }, policy, signal);
  expect(get).toHaveBeenCalledTimes(1);
  expect(get).toHaveBeenCalledWith("/api/0/organizations/demo/sessions/", {
    project: "17", environment: "prod", interval: "1h", per_page: "2", includeTotals: "0", includeSeries: "1",
    start: policy.start, end: policy.end, field: ["sum(session)", "crash_rate(session)"], groupBy: ["project", "environment"],
  }, signal);
  expect(sessionTimelineSchema.parse(result)).toEqual(result);
  expect(JSON.stringify(result)).not.toContain("private");
  return result;
}

it("projects only scoped observations in epoch seconds and keeps a measured zero rate", async () => {
  expect(await read(data)).toEqual({ scope, state: "observed", hours });
});

it("accepts exactly 168 UTC hours without an inclusive end bucket", async () => {
  const end = "2026-01-08T00:00:00Z";
  const intervals = Array.from({ length: 168 }, (_, i) => new Date(Date.parse(start) + i * 3600000).toISOString());
  const series = { "sum(session)": Array(168).fill(10), "crash_rate(session)": Array(168).fill(1) };
  const result = await read({ ...data, end, intervals, groups: [{ by, series }] }, { ...scope, end });
  expect(result.state).toBe("observed");
  expect(result.hours).toHaveLength(168);
  expect(result.hours.at(-1)?.at).toBe(Date.parse(end) / 1000 - 3600);
});

it.each([
  { organization: "../" }, { projectId: -1 }, { projectId: 1.1 }, { environment: "" }, { environment: "x&y" },
  { end: start }, { start: end, end: start }, { start: "2026-01-01T00:30:00Z" },
  { end: "2026-01-01T02:00:00.0001Z" }, { end: "2026-01-01T02:00:00+01:00" }, { end: "2026-01-08T01:00:00Z" },
])("rejects invalid scope before a read (%#)", async change => {
  const get = vi.fn();
  await expect(readSessionTimeline({ get }, { ...scope, ...change }, signal)).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
});

it.each([
  [{ start: middle }, "window_mismatch"], [{ end: middle }, "window_mismatch"],
  [{ intervals: [start, end] }, "window_mismatch"], [{ intervals: [middle, start] }, "window_mismatch"],
  [{ intervals: [start, start] }, "window_mismatch"], [{ query: "release:other" }, "scope_mismatch"],
  [{ groups: [{ ...group, by: { ...by, project: 18 } }] }, "scope_mismatch"],
  [{ groups: [{ ...group, by: { ...by, environment: "dev" } }] }, "scope_mismatch"],
  [{ groups: [group, group] }, "duplicate"], [{ groups: [] }, "no_data"],
  [{ groups: [group, group, group] }, "malformed"], [{ intervals: Array(169).fill(start) }, "malformed"],
] as const)("fails closed on ambiguous coverage or identity (%#)", async (change, reason) => {
  expect(await read({ ...data, ...change })).toEqual({ scope, state: "unavailable", reason, hours: [] });
});

it.each([
  [[1, 2], [0], "series_mismatch"], [[1], [0, 1], "series_mismatch"], [[null, null], [null, null], "no_data"],
  [[-1, 1], [0, 1], "malformed"], [[0.5, 2], [0, 1], "malformed"], [[1, 1], [0, 1.1], "malformed"],
  [[1, 1], [-0.1, 0], "malformed"], [[2 ** 53, 1], [1, 0], "malformed"],
] as const)("does not guess the alignment of unusable series (%#)", async (counts, rates, reason) => {
  const series = { "sum(session)": counts, "crash_rate(session)": rates };
  expect(await read({ ...data, groups: [{ by, series }] })).toEqual({ scope, state: "unavailable", reason, hours: [] });
});

it("keeps timestamps on either side of a gap and distinguishes null counts from zeros", async () => {
  const later = "2026-01-01T03:00:00Z";
  expect(await read({ ...data, end: later, intervals: [start, end] }, { ...scope, end: later })).toMatchObject({
    state: "partial", reason: "gap", hours: [hours[0], { ...hours[1], at: 1767232800 }],
  });
  const series = { ...group.series, "sum(session)": [null, 100] };
  expect(await read({ ...data, groups: [{ by, series }] })).toMatchObject({
    state: "partial", reason: "gap", hours: [hours[1]],
  });
});

it.each([
  [{ "sum(session)": [0, 0], "crash_rate(session)": [0, null] }, "no_traffic", [0, 0]],
  [{ "sum(session)": [10, 20], "crash_rate(session)": [null, null] }, "missing_rate", [10, 20]],
  [{ "sum(session)": [10, 20] }, "missing_rate", [10, 20]],
] as const)("preserves denominators without inventing crash rates (%#)", async (series, reason, counts) => {
  expect(await read({ ...data, groups: [{ by, series }] })).toEqual({
    scope, state: "partial", reason, hours: hours.map(({ at }, i) => ({ at, sessions: counts[i], crashRate: null })),
  });
});

it.each(["timeout", "rate_limited", "access_denied", "not_found", "unavailable"])("reports %s without leaking provider errors", async reason => {
  expect(await read(Object.assign(new Error("private"), { reason }))).toEqual({ scope, state: "unavailable", reason, hours: [] });
});

it("propagates cancellation even if the reader returns observations", async () => {
  const controller = new AbortController();
  const get = vi.fn(async () => { controller.abort(); return data; });
  await expect(readSessionTimeline({ get }, scope, controller.signal)).rejects.toThrow();
  await expect(readSessionTimeline({ get }, scope, controller.signal)).rejects.toThrow();
  expect(get).toHaveBeenCalledTimes(1);
});

it.each([
  { hours: [] }, { hours: [hours[0]] }, { hours: [...hours].reverse() }, { hours: [hours[1], hours[1]] },
  { hours: [{ ...hours[0], at: 1767225601 }, hours[1]] }, { hours: [hours[0], { ...hours[1], at: 1767232800 }] },
  { hours: [{ ...hours[0], sessions: 0 }, hours[1]] }, { hours: [hours[0], { ...hours[1], crashRate: null }] },
  { state: "partial", reason: "gap" }, { state: "unavailable", reason: "timeout" }, { reason: "timeout" },
  { cause: "release" },
])("rejects inconsistent client evidence (%#)", change => {
  expect(sessionTimelineSchema.safeParse({ scope, state: "observed", hours, ...change }).success).toBe(false);
});
