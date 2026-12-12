// One production READY page. Elapsed time includes everything from buildingAt to ready.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { assessBuildSnapshot, BuildSnapshotInput } from "./snapshot.js";

const limit = 31;
const millis = z.int().min(1000).max(4_102_444_800_000);
const id = z.string().regex(/^dpl_[A-Za-z0-9_-]{1,44}$/);
const teamId = z.string().regex(/^team_[A-Za-z0-9_-]{1,44}$/);
const projectId = z.string().regex(/^prj_[A-Za-z0-9_-]{1,44}$/);
const { thresholdPercent } = BuildSnapshotInput.shape;
export const request = z.strictObject({ currentId: id, thresholdPercent });
export const policy = z.strictObject({ teamId, projectId, currentId: id, sinceMs: millis, untilMs: millis })
  .refine(s => s.sinceMs < s.untilMs && s.untilMs - s.sinceMs <= 7 * 86_400_000);

const row = z.strictObject({
  id, ownerId: teamId, projectId, target: z.literal("production"), readyState: z.literal("READY"),
  createdAt: millis, buildingAt: millis.optional(), ready: millis.optional(),
});
type Row = z.output<typeof row>;
const wireRow = z.object({
  ...row.shape, uid: id, team: z.object({ id: teamId }), created: millis, state: z.literal("READY").optional(),
}).refine(r => r.uid === r.id && r.team.id === r.ownerId && r.created === r.createdAt)
  .transform(r => row.strip().parse(r));
const pagination = z.strictObject({ count: z.int().min(0).max(limit), next: millis.nullable(), prev: millis.nullable() });
const wire = z.object({ deployments: z.array(wireRow).max(limit), pagination: pagination.strip() });
const page = z.strictObject({ deployments: z.array(row).max(limit), pagination });
const evidence = z.strictObject({
  scope: policy, thresholdPercent,
  history: z.union([
    z.strictObject({ state: z.literal("observed"), value: page }),
    z.strictObject({ state: z.enum(["timeout", "unavailable", "access_denied", "not_found",
      "rate_limited", "malformed", "scope_mismatch"]) }),
  ]),
});

function issue(s: z.output<typeof policy>, p: z.output<typeof page>) {
  const { deployments, pagination: { count, next, prev } } = p;
  const inside = (t: number) => s.sinceMs < t && t < s.untilMs;
  if (deployments.some(r => r.ownerId !== s.teamId || r.projectId !== s.projectId || !inside(r.createdAt))) {
    return "scope_mismatch";
  }
  if (count !== deployments.length || new Set(deployments.map(r => r.id)).size !== count ||
      (next !== null && !inside(next)) || (prev !== null && !inside(prev))) return "malformed";
  for (const r of deployments) {
    const start = r.buildingAt ?? r.createdAt;
    if (start < r.createdAt || start > s.untilMs ||
        (r.ready !== undefined && (r.ready < start || r.ready > s.untilMs))) return "malformed";
  }
  return null;
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal) {
  const scope = policy.parse(host), input = request.parse(args);
  if (scope.currentId !== input.currentId) throw Error("Unexpected deployment");
  const history = await observe(reader, signal, wire, "/v7/deployments", {
    teamId: scope.teamId, projectId: scope.projectId, target: "production", state: "READY",
    since: String(scope.sinceMs), until: String(scope.untilMs), limit: String(limit),
  });
  const problem = history.state === "observed" && issue(scope, history.value);
  return evidence.parse({ scope, thresholdPercent: input.thresholdPercent, history: problem ? { state: problem } : history });
}

// The snapshot uses completion seconds. Conservatively exclude same-second peers.
function build(r: Row) {
  if (r.ready === undefined) return null;
  return {
    id: r.id, completedAt: Math.floor(r.ready / 1000), outcome: "success",
    durationMs: r.buildingAt !== undefined && r.ready > r.buildingAt ? r.ready - r.buildingAt : null,
  };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const h = policy.safeParse(host), a = request.safeParse(args), e = evidence.safeParse(raw);
  if (!h.success || !a.success || !e.success) return null;
  const { scope: s, history, thresholdPercent } = e.data;
  if (s.teamId !== h.data.teamId || s.projectId !== h.data.projectId || s.currentId !== h.data.currentId ||
      s.sinceMs !== h.data.sinceMs || s.untilMs !== h.data.untilMs ||
      s.currentId !== a.data.currentId || thresholdPercent !== a.data.thresholdPercent) return null;
  if (history.state !== "observed") return { answer: "unknown/" + history.state + " | cache unknown", reason: history.state };
  if (issue(s, history.value)) return null;
  const { deployments, pagination: { next, prev } } = history.value;
  const partial = next !== null || prev !== null;
  const prefix = partial ? "build-to-ready partial page" : "build-to-ready page";
  const selected = deployments.find(r => r.id === s.currentId);
  const current = selected && build(selected);
  if (!current) {
    const reason = selected ? "current_time_missing" : "current_missing";
    return { answer: prefix + " | unknown/" + reason + " | cache unknown", partial, reason };
  }
  const baseline = deployments.flatMap(r => {
    const b = build(r);
    return b && b.completedAt < current.completedAt ? [b] : [];
  });
  const report = assessBuildSnapshot({
    projectAlias: s.projectId, comparisonKey: "production_build_to_ready", current, baseline,
    thresholdPercent, cacheStatus: "unknown",
  }, () => new Date(s.untilMs));
  const f = report.kind === "not_scored" ? report.findings : report.envelope.findings;
  const ms = (n: number | null) => n === null ? "unknown" : n + "ms";
  const exceeded = f.thresholdExceeded === null ? "unknown" : f.thresholdExceeded ? "yes" : "no";
  const earlier = f.counts.assessableBaseline, peers = deployments.length - 1;
  return {
    answer: `${prefix} | current=${ms(current.durationMs)} earlier=${earlier}/${peers}` +
      ` median=${ms(f.medianMs)} >${thresholdPercent}%=${exceeded} | cache unknown`,
    partial, earlier, peers, currentMs: current.durationMs, medianMs: f.medianMs, thresholdExceeded: f.thresholdExceeded,
  };
}
