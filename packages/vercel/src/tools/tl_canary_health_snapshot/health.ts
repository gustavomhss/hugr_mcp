// The host identifies the pair. These checks say nothing about serving traffic or release approval.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";

const deployment = z.string().regex(/^dpl_[A-Za-z0-9_-]{1,100}$/);
const id = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
export const request = z.strictObject({ canaryId: deployment, baselineId: deployment });
export const policy = z.strictObject({
  ...request.shape,
  teamId: z.string().regex(/^team_[A-Za-z0-9_-]{1,100}$/),
  projectId: z.string().regex(/^prj_[A-Za-z0-9_-]{1,100}$/),
  checkIds: z.array(id).min(1).max(40).refine(ids => new Set(ids).size === ids.length),
}).refine(s => s.canaryId !== s.baselineId);
type Scope = z.output<typeof policy>;

const count = z.int().nonnegative();
const tasks = z.strictObject({ succeeded: count, failed: count, pending: count, total: count });
const run = z.strictObject({
  id, checkId: id, deploymentId: deployment,
  ownerId: policy.shape.teamId, projectId: policy.shape.projectId,
  status: z.enum(["completed", "queued", "running"]),
  conclusion: z.enum(["succeeded", "failed", "skipped", "neutral", "canceled", "timeout"]).optional(),
  taskSummary: tasks.optional(),
});
const wire = z.strictObject({ runs: z.array(run.strip().extend({ checkId: id.optional(), taskSummary: tasks.strip().optional() })).max(100) });
const observation = z.union([
  z.strictObject({ state: z.literal("observed"), runs: z.array(run).max(100) }),
  z.strictObject({ state: z.enum(["timeout", "not_found", "unavailable", "access_denied",
    "rate_limited", "malformed", "scope_mismatch"]) }),
]);
const evidence = z.strictObject({ scope: policy, canary: observation, baseline: observation });
type Observation = z.output<typeof observation>;

function scopeFor(host: unknown, args: unknown) {
  const h = policy.safeParse(host), a = request.safeParse(args);
  if (!h.success || !a.success || h.data.canaryId !== a.data.canaryId || h.data.baselineId !== a.data.baselineId) return null;
  return h.data;
}

function issue(s: Scope, deploymentId: string, rows: z.output<typeof wire>["runs"]) {
  if (rows.some(r => r.ownerId !== s.teamId || r.projectId !== s.projectId ||
      r.deploymentId !== deploymentId)) return "scope_mismatch";
  if (new Set(rows.map(r => r.id)).size !== rows.length ||
      rows.some(r => r.status !== "completed" && r.conclusion !== undefined)) return "malformed";
  return null;
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal) {
  const scope = scopeFor(host, args);
  if (!scope) throw new Error("Invalid deployment comparison scope");
  const list = async (deploymentId: string): Promise<Observation> => {
    const result = await observe(reader, signal, wire, "/v2/deployments/" + deploymentId + "/check-runs",
      { teamId: scope.teamId });
    if (result.state !== "observed") return result;
    const runs = result.value.runs;
    const problem = issue(scope, deploymentId, runs);
    if (problem) return { state: problem };
    const selected = runs.filter(r => r.checkId !== undefined && scope.checkIds.includes(r.checkId));
    return { state: "observed", runs: selected.map(r => run.parse(r)) };
  };
  const canary = await list(scope.canaryId), baseline = await list(scope.baselineId);
  if (canary.state === "observed" && baseline.state === "observed") {
    const ids = new Set(canary.runs.map(r => r.id));
    if (baseline.runs.some(r => ids.has(r.id))) {
      return { scope, canary: { state: "malformed" }, baseline: { state: "malformed" } } as const;
    }
  }
  return { scope, canary, baseline };
}

// Any completed failure remains visible even when reruns make a comparison ambiguous.
// No timestamps or list position are used to guess which attempt should count.
function summarize(source: Observation, checkId: string) {
  if (source.state !== "observed") return { result: source.state, failures: [] };
  const matches = source.runs.filter(r => r.checkId === checkId);
  const failures = matches.filter(r => r.status === "completed" && r.conclusion === "failed").map(r => r.id).sort();
  const [r] = matches;
  if (!r) return { result: "missing", failures };
  if (matches.length !== 1) return { result: "multiple", failures };
  if (r.status !== "completed") return { result: r.status, failures };
  const t = r.taskSummary;
  const conflict = r.conclusion === "succeeded" && t && (t.failed || t.pending || t.succeeded !== t.total);
  return { result: conflict ? "task_conflict" : r.conclusion ?? "inconclusive", failures };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const s = scopeFor(host, args), parsed = evidence.safeParse(raw);
  if (!s || !parsed.success) return null;
  const { scope, canary, baseline } = parsed.data;
  if (scope.teamId !== s.teamId || scope.projectId !== s.projectId || scope.canaryId !== s.canaryId ||
      scope.baselineId !== s.baselineId || scope.checkIds.length !== s.checkIds.length ||
      scope.checkIds.some((id, i) => id !== s.checkIds[i]) ||
      (canary.state === "observed" && issue(s, s.canaryId, canary.runs)) ||
      (baseline.state === "observed" && issue(s, s.baselineId, baseline.runs))) return null;

  const selected = [canary, baseline].flatMap(o => o.state === "observed" ? o.runs : []);
  if (selected.some(r => !s.checkIds.includes(r.checkId)) ||
      new Set(selected.map(r => r.id)).size !== selected.length) return null;

  const checks = s.checkIds.map(checkId => ({
    checkId, canary: summarize(canary, checkId), baseline: summarize(baseline, checkId),
  }));
  const comparable = (result: string) => result === "succeeded" || result === "failed";
  const passed = checks.filter(c => c.canary.result === "succeeded").length;
  const failed = checks.filter(c => c.canary.failures.length > 0).length;
  const gaps = checks.filter(c => !comparable(c.canary.result)).length;
  const pairs = checks.filter(c => comparable(c.canary.result) && comparable(c.baseline.result));
  const passToFail = pairs.filter(c => c.baseline.result === "succeeded" && c.canary.result === "failed");
  const failToPass = pairs.filter(c => c.baseline.result === "failed" && c.canary.result === "succeeded");
  const comparison = baseline.state !== "observed" ? "UNKNOWN/baseline:" + baseline.state
    : `PAIRED ${pairs.length}/${checks.length} pass-to-fail=${passToFail.length} fail-to-pass=${failToPass.length}`;
  const answer = canary.state !== "observed" ? "UNKNOWN/canary:" + canary.state
    : `CANARY passed=${passed} failed=${failed} gaps=${gaps} / ${comparison}`;
  return { answer, checks, paired: pairs.length, passToFail: passToFail.map(c => c.checkId),
    failToPass: failToPass.map(c => c.checkId) };
}
