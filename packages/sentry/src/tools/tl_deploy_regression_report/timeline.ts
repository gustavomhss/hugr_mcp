// Project/environment observations only. A change here cannot identify a release or a cause.
import { observe } from "@hugr/kernel/ports";
import { z } from "zod";
import { healthPolicy, type ReleaseReader } from "../tl_release_regression_analysis/rest.js";

const hour = 3600;
const epoch = (s: string) => Date.parse(s) / 1000;
const { organization, projectId, environment } = healthPolicy.shape;
// Date.parse alone would silently truncate nonzero sub-millisecond fractions.
const stamp = z.iso.datetime().regex(/T\d\d:00:00(?:\.0{1,9})?Z$/);
const scopeSchema = z.strictObject({ organization, projectId, environment, start: stamp, end: stamp })
  .refine(p => epoch(p.start) < epoch(p.end) && epoch(p.end) - epoch(p.start) <= 168 * hour);
type Scope = z.output<typeof scopeSchema>;
const sessions = z.number().int().nonnegative().safe();
const crashRate = z.number().min(0).max(1).nullable();
const point = z.strictObject({ at: z.number().int().multipleOf(hour), sessions, crashRate })
  .refine(p => p.sessions > 0 || p.crashRate === null);
type Point = z.output<typeof point>;

const response = z.object({
  start: stamp, end: stamp, query: z.string().max(512), intervals: z.array(stamp).max(168),
  groups: z.array(z.object({
    by: z.strictObject({ project: projectId, environment }),
    series: z.object({
      "sum(session)": z.array(sessions.nullable()).max(168),
      "crash_rate(session)": z.array(crashRate).max(168).optional(),
    }),
  })).max(2),
});
const failure = z.enum(["timeout", "not_found", "unavailable", "access_denied", "rate_limited", "malformed",
  "window_mismatch", "scope_mismatch", "duplicate", "series_mismatch", "no_data"]);

function coverage(scope: Scope, hours: Point[]) {
  if (hours.length * hour !== epoch(scope.end) - epoch(scope.start)) return "gap";
  if (hours.some(h => h.sessions && h.crashRate === null)) return "missing_rate";
  if (hours.some(h => h.sessions === 0)) return "no_traffic";
  return undefined;
}

export const sessionTimelineSchema = z.strictObject({
  scope: scopeSchema, state: z.enum(["observed", "partial", "unavailable"]),
  reason: z.union([failure, z.enum(["gap", "missing_rate", "no_traffic"])]).optional(),
  hours: z.array(point).max(168),
}).refine(({ scope, state, reason, hours }) => {
  if (state === "unavailable") return !hours.length && failure.safeParse(reason).success;
  const start = epoch(scope.start), end = epoch(scope.end);
  if (!hours.length || hours.some(({ at }, i) =>
    at < start || at >= end || (i > 0 && at <= hours[i - 1]!.at))) return false;
  const expected = coverage(scope, hours);
  return reason === expected && state === (expected ? "partial" : "observed");
});

export async function readSessionTimeline(reader: ReleaseReader, rawScope: Scope, signal: AbortSignal):
  Promise<z.output<typeof sessionTimelineSchema>> {
  const scope = scopeSchema.parse(rawScope);
  const unavailable = (reason: z.output<typeof failure>) => ({ scope, state: "unavailable" as const, reason, hours: [] });
  const r = await observe({
    get: (path, query, abort) => reader.get(path, { ...query, field: ["sum(session)", "crash_rate(session)"],
      groupBy: ["project", "environment"] }, abort),
  }, signal, response, "/api/0/organizations/" + scope.organization + "/sessions/", {
    project: String(scope.projectId), environment: scope.environment, start: scope.start, end: scope.end,
    interval: "1h", per_page: "2", includeTotals: "0", includeSeries: "1",
  });
  if (r.state !== "observed") return unavailable(r.state);
  const { start, end, intervals, groups, query } = r.value;
  const times = intervals.map(epoch);
  if (epoch(start) !== epoch(scope.start) || epoch(end) !== epoch(scope.end) ||
      times.some((t, i) => t < epoch(start) || t >= epoch(end) || (i > 0 && t <= times[i - 1]!))) {
    return unavailable("window_mismatch");
  }
  if (query !== "" || groups.some(({ by }) => by.project !== scope.projectId || by.environment !== scope.environment)) {
    return unavailable("scope_mismatch");
  }
  if (groups.length > 1) return unavailable("duplicate");
  if (!groups[0]) return unavailable("no_data");
  const counts = groups[0].series["sum(session)"], rates = groups[0].series["crash_rate(session)"];
  // Short arrays have no per-value timestamps. Guessing which index is absent can shift an entire trend.
  if (counts.length !== times.length || (rates && rates.length !== times.length)) return unavailable("series_mismatch");
  const hours: Point[] = [];
  counts.forEach((n, i) => {
    if (n !== null) hours.push({ at: times[i]!, sessions: n, crashRate: n === 0 ? null : rates?.[i] ?? null });
  });
  if (!hours.length) return unavailable("no_data");
  const reason = coverage(scope, hours);
  return reason ? { scope, hours, state: "partial", reason } : { scope, hours, state: "observed" };
}
