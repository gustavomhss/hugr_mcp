import { z } from "zod";

const alias = z.string().min(1).max(32).regex(/^[A-Za-z0-9_-]+$/);
const time = z.int().min(0).max(4_102_444_799);
const coverage = z.enum(["complete", "partial", "unavailable", "access_denied", "timeout", "rate_limited"]);

export const description = "Which production revisions still show a failed deployment after retries? Compares outcomes within one interval and target, without inferring runtime health.";
export const input = z.strictObject({
  project: alias.describe("Authorized project alias"),
  start: time.describe("Inclusive start in Unix seconds"),
  end: time.describe("Inclusive cutoff in Unix seconds"),
}).refine(q => q.start <= q.end);
const attempt = z.strictObject({
  id: alias, revision: alias, target: z.enum(["production", "preview"]),
  at: time.describe("Outcome time or observation time for unfinished attempts, Unix seconds"),
  outcome: z.enum(["succeeded", "failed", "pending", "cancelled", "unknown"]),
});
export const source = z.strictObject({
  project: alias, from: time, through: time, coverage,
  attempts: z.array(attempt).max(48).describe("One outcome per project-unique deployment ID"),
}).refine(d => d.from <= d.through && d.attempts.every(r => r.at >= d.from && r.at <= d.through));
const finding = z.strictObject({
  revision: alias, target: attempt.shape.target, failedAttempts: z.array(alias).max(48),
  latestAttempts: z.array(alias).max(48), latestAt: time,
  status: z.enum(["persistent", "recovered", "pending", "unknown"]),
  episodes: z.strictObject({
    recoveries: z.int().min(0).max(24), relapses: z.int().min(0).max(24),
    longestRecoverySeconds: time.nullable(), openSince: time.nullable(), openSeconds: time.nullable(),
  }).nullable().optional().describe("Failure to first later success on the same target and revision. Open durations end at the query cutoff."),
});
export const answer = z.strictObject({
  history: z.enum(["complete", "partial", "wrong_project", "conflict"]),
  observedFailures: z.int().min(0).max(48), conflictingIds: z.array(alias).max(48),
  persistentProduction: z.array(alias).max(48), groups: z.array(finding).max(48),
  successfulPreviewRevisions: z.array(alias).max(48).describe("Revisions with an observed successful preview. Does not establish production recovery or traffic."),
});

function episodes(rows: z.infer<typeof attempt>[], cutoff: number) {
  let recoveries = 0, relapses = 0;
  let openSince: number | null = null, longestRecoverySeconds: number | null = null;
  for (const at of new Set(rows.map(r => r.at))) {
    const outcomes = new Set(rows.filter(r => r.at === at).map(r => r.outcome));
    if (outcomes.size !== 1 || outcomes.has("unknown")) return null;
    if (outcomes.has("failed") && openSince === null) {
      if (recoveries) relapses++;
      openSince = at;
    }
    if (outcomes.has("succeeded") && openSince !== null) {
      recoveries++;
      longestRecoverySeconds = Math.max(longestRecoverySeconds ?? 0, at - openSince);
      openSince = null;
    }
  }
  return { recoveries, relapses, longestRecoverySeconds, openSince,
    openSeconds: openSince === null ? null : cutoff - openSince };
}

export function analyze(query: z.infer<typeof input>, data: z.infer<typeof source>): z.infer<typeof answer> {
  const q = input.parse(query);
  const d = source.parse(data);
  const result: z.infer<typeof answer> = {
    history: d.coverage === "complete" && d.from <= q.start && d.through >= q.end ? "complete" : "partial",
    observedFailures: 0, conflictingIds: [], persistentProduction: [], successfulPreviewRevisions: [], groups: [],
  };
  if (q.project !== d.project) return { ...result, history: "wrong_project" };
  const rows: typeof d.attempts = [];
  for (const id of [...new Set(d.attempts.map(r => r.id))].sort()) {
    const versions = d.attempts.filter(r => r.id === id);
    if (!versions.some(r => r.at >= q.start && r.at <= q.end)) continue;
    const first = versions[0]!;
    if (versions.some(r => r.at !== first.at || r.target !== first.target ||
      r.revision !== first.revision || r.outcome !== first.outcome)) result.conflictingIds.push(id);
    else rows.push(first);
  }
  if (result.conflictingIds.length) result.history = "conflict";
  for (const target of ["production", "preview"] as const) {
    const attempts = rows.filter(r => r.target === target);
    for (const revision of [...new Set(attempts.map(r => r.revision))].sort()) {
      const group = attempts.filter(r => r.revision === revision).sort((a, b) => a.at - b.at);
      if (target === "preview" && group.some(r => r.outcome === "succeeded"))
        result.successfulPreviewRevisions.push(revision);
      const failedAttempts = group.filter(r => r.outcome === "failed").map(r => r.id);
      if (!failedAttempts.length) continue;
      result.observedFailures += failedAttempts.length;
      // A cancellation alone neither repairs nor supersedes a failure.
      const relevant = group.filter(r => r.outcome !== "cancelled");
      const latestAt = relevant.at(-1)!.at;
      const latest = relevant.filter(r => r.at === latestAt);
      const outcome = latest[0]!.outcome;
      const status = result.history !== "complete" || latest.some(r => r.outcome !== outcome) ? "unknown"
        : outcome === "failed" ? "persistent" : outcome === "succeeded" ? "recovered"
        : outcome === "pending" ? "pending" : "unknown";
      result.groups.push({ revision, target, failedAttempts, latestAt, latestAttempts: latest.map(r => r.id), status,
        episodes: result.history === "complete" ? episodes(relevant, q.end) : null });
      if (target === "production" && status === "persistent") result.persistentProduction.push(revision);
    }
  }
  return result;
}
