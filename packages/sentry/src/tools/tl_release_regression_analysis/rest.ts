// Isolated GET projection. Session rates and release issue counts describe
// different populations. Never use an issue count as the session numerator.
import { z } from "zod";
import { observe } from "@hugr/kernel/ports";
import { selection } from "./collect.js";

// Sentry repeats field and groupBy in a single query.
export interface ReleaseReader {
  get(path: string, query: Record<string, string | string[]>, signal: AbortSignal): Promise<unknown>;
}

const hour = 3_600_000;
const stamp = z.iso.datetime().refine(t => Date.parse(t) % hour === 0);
const projectId = z.number().int().positive().safe();
const count = z.number().int().nonnegative().safe();
const version = selection.shape.version;
export const healthPolicy = z.strictObject({
  organization: selection.shape.organization, project: selection.shape.project, projectId,
  environment: z.string().regex(/^[a-zA-Z0-9_.-]{1,64}$/),
  start: stamp, end: stamp,
}).refine(p => {
  const hours = (Date.parse(p.end) - Date.parse(p.start)) / hour;
  return hours >= 1 && hours <= 168;
});
export const healthRequest = z.strictObject({ baseline: version, version })
  .refine(p => p.version !== p.baseline);
type Policy = z.output<typeof healthPolicy>;
type Input = z.output<typeof healthRequest>;

const release = z.object({
  version, projects: z.array(z.object({
    id: projectId, slug: selection.shape.project, newGroups: count.nullish(),
  })).max(100),
});
const links = z.array(z.object({
  id: z.string().regex(/^[1-9][0-9]{0,24}$/),
  project: z.object({ slug: selection.shape.project, id: z.union([projectId, z.string().regex(/^[1-9][0-9]{0,15}$/)]) }),
})).max(10_000);
const rate = z.number().min(0).max(1).nullable();
const groups = z.object({
  start: stamp, end: stamp, query: z.string().max(512), intervals: z.array(stamp).max(168),
  groups: z.array(z.object({
    by: z.strictObject({ project: projectId, environment: z.string(), release: version }),
    totals: z.object({ "sum(session)": count, "crash_rate(session)": rate }),
    series: z.object({ "sum(session)": z.array(count).max(168) }),
  })).max(2),
});

const problem = z.strictObject({ state: z.enum(["access_denied", "not_found", "unavailable", "rate_limited",
  "malformed", "timeout", "scope_mismatch", "duplicate", "window_mismatch", "incomplete"]) });
const cohort = z.strictObject({ sessions: count, crashRate: rate });
const pair = z.strictObject({ state: z.literal("observed"), baseline: cohort, candidate: cohort });
const single = z.strictObject({ state: z.literal("one_cohort"), side: z.enum(["baseline", "candidate"]), value: cohort });
const evidence = z.strictObject({
  scope: healthPolicy, request: healthRequest,
  result: z.union([problem, z.strictObject({
    state: z.literal("observed"), newGroups: count.nullable(),
    resolutionLinks: z.union([problem, z.strictObject({ state: z.literal("observed"), count: count.max(10_000) })]),
    health: z.union([problem, pair, single]),
  })]),
});
const mismatch = { state: "scope_mismatch" } as const;

async function readLinks(reader: ReleaseReader, signal: AbortSignal, p: Policy, encoded: string) {
  // The experimental project endpoint returns an array, including commit links.
  const path = "/api/0/projects/" + p.organization + "/" + p.projectId + "/releases/" + encoded + "/resolved/";
  const r = await observe(reader, signal, links, path);
  if (r.state !== "observed") return r;
  if (r.value.some(row => row.project.slug !== p.project || String(row.project.id) !== String(p.projectId))) return mismatch;
  if (new Set(r.value.map(row => row.id)).size !== r.value.length) return { state: "duplicate" } as const;
  return { state: "observed", count: r.value.length } as const;
}

async function readSessions(reader: ReleaseReader, signal: AbortSignal, p: Policy, args: Input) {
  const query = 'release:["' + args.baseline + '","' + args.version + '"]';
  const path = "/api/0/organizations/" + p.organization + "/sessions/";
  const r = await observe({
    get: (url, params, abort) => reader.get(url, { ...params, field: ["sum(session)", "crash_rate(session)"],
      groupBy: ["project", "environment", "release"] }, abort),
  }, signal, groups, path, {
    project: String(p.projectId), environment: p.environment, start: p.start, end: p.end,
    interval: "1h", per_page: "3", query,
  });
  if (r.state !== "observed") return r;
  const data = r.value;
  const start = Date.parse(p.start), end = Date.parse(p.end);
  if (Date.parse(data.start) !== start || Date.parse(data.end) !== end ||
      data.intervals.length !== (end - start) / hour ||
      data.intervals.some((t, i) => Date.parse(t) !== start + i * hour)) return { state: "window_mismatch" } as const;
  if (data.query !== query || data.groups.some(({ by }) => by.project !== p.projectId ||
      by.environment !== p.environment || ![args.version, args.baseline].includes(by.release))) return mismatch;
  const found = new Map<string, z.output<typeof cohort>>();
  for (const { by, totals, series } of data.groups) {
    if (found.has(by.release)) return { state: "duplicate" } as const;
    const hours = series["sum(session)"];
    const sessions = totals["sum(session)"];
    if (hours.length !== data.intervals.length || hours.reduce((a, b) => a + b, 0) !== sessions) {
      return { state: "incomplete" } as const;
    }
    found.set(by.release, { sessions, crashRate: totals["crash_rate(session)"] });
  }
  const baseline = found.get(args.baseline), candidate = found.get(args.version);
  if (!baseline || !candidate) {
    if (baseline) return { state: "one_cohort", side: "baseline", value: baseline } as const;
    if (candidate) return { state: "one_cohort", side: "candidate", value: candidate } as const;
    return { state: "incomplete" } as const;
  }
  return { state: "observed", baseline, candidate } as const;
}

export function releaseReader(reader: ReleaseReader, rawPolicy: unknown) {
  const scope = healthPolicy.parse(rawPolicy);
  return async (raw: unknown, signal: AbortSignal): Promise<z.output<typeof evidence>> => {
    const request = healthRequest.parse(raw);
    const encoded = encodeURIComponent(request.version);
    const path = "/api/0/organizations/" + scope.organization + "/releases/" + encoded + "/";
    const r = await observe(reader, signal, release, path, { project: String(scope.projectId) });
    if (r.state !== "observed") return { scope, request, result: r };
    const projects = r.value.projects.filter(x => x.slug === scope.project || x.id === scope.projectId);
    const project = projects[0];
    if (r.value.version !== request.version || projects.length !== 1 || !project ||
        project.slug !== scope.project || project.id !== scope.projectId) return { scope, request, result: mismatch };
    const resolutionLinks = await readLinks(reader, signal, scope, encoded);
    const health = await readSessions(reader, signal, scope, request);
    return { scope, request, result: { state: "observed", newGroups: project.newGroups ?? null, resolutionLinks, health } };
  };
}

export function reviewHealth(rawPolicy: unknown, rawRequest: unknown, raw: unknown) {
  const p = healthPolicy.safeParse(rawPolicy), args = healthRequest.safeParse(rawRequest);
  const parsed = evidence.safeParse(raw);
  if (!p.success || !args.success || !parsed.success) return null;
  const { scope, request, result } = parsed.data;
  if (Object.keys(scope).some(key => scope[key as keyof Policy] !== p.data[key as keyof Policy]) ||
      request.version !== args.data.version || request.baseline !== args.data.baseline) return null;
  if (result.state !== "observed") return { answer: "release_" + result.state, issues: null, rates: null };
  const { newGroups, resolutionLinks, health } = result;
  const issues = { newGroups, resolutionLinks };
  if (health.state === "one_cohort") {
    return { answer: "sessions_incomplete", issues, rates: null, available: { [health.side]: health.value } };
  }
  if (health.state !== "observed") return { answer: "sessions_" + health.state, issues, rates: null };
  const { baseline, candidate } = health;
  const rates = { baseline, candidate };
  if (!baseline.sessions || !candidate.sessions || baseline.crashRate === null || candidate.crashRate === null) {
    return { answer: "rate_unavailable", issues, rates };
  }
  const difference = candidate.crashRate - baseline.crashRate;
  const answer = difference > 0 ? "higher_crash_rate" : difference < 0 ? "lower_crash_rate" : "same_crash_rate";
  return { answer, issues, rates, changePercentagePoints: Number((difference * 100).toPrecision(12)) };
}
