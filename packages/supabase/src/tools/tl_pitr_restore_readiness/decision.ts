import { z } from "zod";

const alias = z.string().min(1).max(32).regex(/^[A-Za-z0-9_-]+$/);
const time = z.number().int().min(0).max(4_102_444_799);
const coverage = z.enum(["complete", "partial", "unavailable"]);

export const description = "Which reported recovery point at or before an incident is closest, and is its distance within tolerance? Inclusive seconds. No proof of restore or actual data loss.";
export const input = z.strictObject({
  project: alias.describe("Authorized project alias"),
  incidentAt: time.describe("Incident instant in Unix seconds"),
  marginSeconds: z.int().min(0).max(31_536_000).optional()
    .describe("Require a point at least this many seconds before the incident (default 0)"),
  toleranceSeconds: z.number().int().min(0).max(31_536_000).describe("Maximum permitted distance in seconds"),
});
const interval = z.strictObject({ start: time, end: time });
export const source = z.strictObject({
  project: alias.describe("Owner of this recovery interval export"),
  capturedAt: time.describe("Export capture in Unix seconds"),
  through: time.describe("Latest instant covered by the report in Unix seconds"),
  coverage, intervals: z.array(interval.extend({ id: alias })).max(32),
}).refine(s => s.through <= s.capturedAt && s.intervals.every(r => r.start <= r.end && r.end <= s.through)
  && (s.coverage !== "unavailable" || !s.intervals.length), "Inconsistent recovery report");

export const answer = z.strictObject({
  decision: z.enum(["within", "exceeds", "no_reported_point", "unknown"]),
  candidateAt: time.nullable(), distanceSeconds: time.nullable(),
  merged: z.array(interval).max(32),
  toleranceWindow: z.strictObject({
    eligible: z.array(interval).max(32),
    status: z.enum(["available", "margin_exceeds_tolerance", "before_epoch", "no_overlap"]),
    extraToleranceSeconds: time.nullable(),
    maxMarginSeconds: time.nullable(),
  }).nullable().optional(),
  issues: z.array(z.enum(["scope", "stale", "partial", "unavailable", "conflict"])).max(4),
});
type Answer = z.infer<typeof answer>;

export function analyze(query: z.infer<typeof input>, data: z.infer<typeof source>): Answer {
  const { project, incidentAt, marginSeconds = 0, toleranceSeconds } = input.parse(query);
  const s = source.parse(data);
  const issues: Answer["issues"] = [];
  if (project !== s.project) return { decision: "unknown", candidateAt: null, distanceSeconds: null, merged: [], issues: ["scope"] };
  if (s.through < incidentAt) issues.push("stale");
  if (s.coverage !== "complete") issues.push(s.coverage);
  const usable = s.intervals.filter(a => !s.intervals.some(b =>
    b.id === a.id && (a.start !== b.start || a.end !== b.end)));
  if (usable.length < s.intervals.length) issues.push("conflict");
  const merged: Answer["merged"] = [];
  for (const { start, end } of usable.sort((a, b) => a.start - b.start || a.end - b.end)) {
    const last = merged.at(-1);
    if (last && start <= last.end + 1) last.end = Math.max(last.end, end);
    else merged.push({ start, end });
  }
  const cutoff = incidentAt - marginSeconds;
  const preceding = merged.filter(r => r.start <= cutoff).at(-1);
  const candidateAt = preceding ? Math.min(cutoff, preceding.end) : null;
  const distanceSeconds = candidateAt === null ? null : incidentAt - candidateAt;
  const decision = issues.length ? "unknown" : distanceSeconds === null ? "no_reported_point"
    : distanceSeconds <= toleranceSeconds ? "within" : "exceeds";
  // Distance stays relative to the incident, even when the margin excludes the nearest seconds.
  const eligible = merged.map(r => ({
    start: Math.max(r.start, incidentAt - toleranceSeconds), end: Math.min(r.end, cutoff),
  })).filter(r => r.start <= r.end);
  const toleranceWindow = issues.length ? null : {
    eligible,
    status: marginSeconds > toleranceSeconds ? "margin_exceeds_tolerance"
      : cutoff < 0 ? "before_epoch" : eligible.length ? "available" : "no_overlap",
    extraToleranceSeconds: distanceSeconds === null ? null : Math.max(0, distanceSeconds - toleranceSeconds),
    maxMarginSeconds: eligible.length ? incidentAt - eligible[0]!.start : null,
  };
  return answer.parse({ decision, candidateAt, distanceSeconds, merged, issues, toleranceWindow });
}
