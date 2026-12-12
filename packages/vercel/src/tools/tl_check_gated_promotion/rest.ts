// Offline REST projection. A host owns the team, project, branch, alias and check IDs.
// Both the batch and the composite use the same bounded, read-only observations.
import { z } from "zod";
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { assessChecks, bundleScope, decideChecks } from "./collect.js";

const id = bundleScope.shape.deploymentId;
export const runRequest = z.strictObject({ deploymentId: id });
export const runPolicy = z.strictObject({
  teamId: id, projectId: id, branch: bundleScope.shape.branch,
  alias: bundleScope.shape.alias.refine(s => s.split(".").every(part =>
    /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part))),
  requiredCheckIds: z.array(id).min(1).max(32).refine(xs => new Set(xs).size === xs.length),
});

const deployment = z.object({
  id, ownerId: id, projectId: id, target: z.literal("production"),
  meta: z.object({ githubCommitRef: bundleScope.shape.branch }),
  gitSource: z.object({ ref: z.string().nullish() }).optional(),
  project: z.object({ id }).optional(), team: z.object({ id }).optional(),
  readyState: z.enum(["BLOCKED", "BUILDING", "CANCELED", "ERROR", "INITIALIZING", "QUEUED", "READY"]),
  readySubstate: z.enum(["PROMOTED", "ROLLING", "STAGED"]).optional(),
  checksState: z.enum(["completed", "registered", "running"]).optional(),
  checksConclusion: z.enum(["canceled", "failed", "skipped", "succeeded"]).optional(),
});
const count = z.number().int().nonnegative();
const run = z.object({
  id, checkId: id.optional(), deploymentId: id, ownerId: id, projectId: id.optional(),
  status: z.enum(["completed", "queued", "running"]),
  conclusion: z.enum(["canceled", "failed", "neutral", "skipped", "succeeded", "timeout"]).optional(),
  blocks: z.enum(["build-start", "deployment-alias", "deployment-promotion", "deployment-start", "none"]).optional(),
  taskSummary: z.object({ failed: count, pending: count, succeeded: count, total: count }).optional(),
});
// v2 returns all runs in one array. Do not silently accept a paged variant.
const runs = z.object({ runs: z.array(run).max(100) }).strict();
const route = z.object({
  alias: z.string(), projectId: id.nullable(), deploymentId: id.nullable(),
  deployment: z.object({ id }).nullish(), deletedAt: z.number().nullish(),
  redirect: z.string().nullish(), microfrontends: z.unknown().optional(),
});

const failure = z.strictObject({ state: z.enum(["timeout", "not_found", "access_denied",
  "rate_limited", "unavailable", "malformed", "identity_mismatch"]) });
const skipped = z.strictObject({ state: z.literal("skipped") });
const seen = <T extends z.ZodType>(value: T) => z.strictObject({ state: z.literal("observed"), value });
const target = z.strictObject({
  readyState: deployment.shape.readyState, readySubstate: deployment.shape.readySubstate,
  checksState: deployment.shape.checksState, checksConclusion: deployment.shape.checksConclusion,
});
const check = run.pick({ id: true, checkId: true, status: true, conclusion: true, blocks: true, taskSummary: true }).strict();
const evidence = z.strictObject({
  teamId: id, projectId: id, deploymentId: id, alias: z.string(), branch: z.string(),
  deployment: z.union([seen(target), failure]),
  checks: z.union([seen(z.array(check).max(100)), failure, skipped]),
  route: z.union([seen(id), failure, skipped, z.strictObject({ state: z.literal("indirect") })]),
});
const mismatch = { state: "identity_mismatch" } as const;

export function restDeploymentReader(reader: ObservationReader, policy: unknown) {
  const { teamId, projectId, branch, alias } = runPolicy.parse(policy);
  return async (input: unknown, signal: AbortSignal): Promise<z.output<typeof evidence>> => {
    const { deploymentId } = runRequest.parse(input);
    const scope = { teamId, projectId, deploymentId, alias, branch };
    const d = await observe(reader, signal, deployment, "/v13/deployments/" + deploymentId, { teamId });
    const stop = { checks: { state: "skipped" }, route: { state: "skipped" } } as const;
    if (d.state !== "observed") return { ...scope, deployment: d, ...stop };
    const v = d.value;
    if (v.id !== deploymentId || v.ownerId !== teamId || v.projectId !== projectId ||
        v.meta.githubCommitRef !== branch || (v.gitSource?.ref != null && v.gitSource.ref !== branch) ||
        (v.project && v.project.id !== projectId) || (v.team && v.team.id !== teamId)) {
      return { ...scope, deployment: mismatch, ...stop };
    }
    const deployed = { state: "observed", value: target.strip().parse(v) } as const;
    const r = await observe(reader, signal, runs, "/v2/deployments/" + deploymentId + "/check-runs", { teamId });
    const checks = r.state !== "observed" ? r : r.value.runs.some(row =>
      row.deploymentId !== deploymentId || row.ownerId !== teamId ||
      (row.projectId !== undefined && row.projectId !== projectId)) ? mismatch
      : { state: "observed", value: r.value.runs.map(row => check.strip().parse(row)) } as const;
    const a = await observe(reader, signal, route, "/v4/aliases/" + alias, { teamId, projectId });
    const result = { ...scope, deployment: deployed, checks };
    if (a.state !== "observed") return { ...result, route: a };
    const link = a.value;
    if (link.alias !== alias || link.projectId !== projectId ||
        (link.deployment && link.deployment.id !== link.deploymentId)) return { ...result, route: mismatch };
    if (!link.deploymentId || link.deletedAt != null || link.redirect != null || link.microfrontends != null) {
      return { ...result, route: { state: "indirect" } };
    }
    return { ...result, route: { state: "observed", value: link.deploymentId } };
  };
}

// Only the configured IDs can satisfy the host policy. Display names may collide.
// A run without a stable check ID cannot certify the required set.
export function reviewRuns(policy: unknown, input: unknown, raw: unknown) {
  const p = runPolicy.safeParse(policy);
  const request = runRequest.safeParse(input);
  const parsed = evidence.safeParse(raw);
  if (!p.success || !request.success || !parsed.success) return null;
  const { teamId, projectId, branch, alias, requiredCheckIds } = p.data;
  const e = parsed.data;
  if (e.deploymentId !== request.data.deploymentId || e.teamId !== teamId || e.projectId !== projectId ||
      e.branch !== branch || e.alias !== alias) return null;
  const { deployment: d, checks, route: a } = e;
  if (d.state !== "observed") {
    if (checks.state !== "skipped" || a.state !== "skipped") return null;
    return { answer: "UNKNOWN/unavailable", stages: { deployment: d.state, checks: checks.state, alias: a.state } };
  }
  if (checks.state === "skipped" || a.state === "skipped") return null;
  const v = d.value;
  const direct = a.state === "observed" && a.value === e.deploymentId;
  const conflict = a.state === "observed" && (v.readySubstate === "ROLLING" ||
    (direct && (v.readyState !== "READY" || v.readySubstate === "STAGED")));
  const routing = a.state !== "observed" || conflict ? "unavailable" : direct ? "selected" : "other";
  const rows = checks.state === "observed" ? checks.value : [];
  const incomplete = rows.some(row => !row.checkId);
  const assessment = checks.state !== "observed" ? null : assessChecks({
    complete: !incomplete,
    checks: rows.flatMap(row => {
      if (!row.checkId) return [];
      const tasks = row.taskSummary;
      const consistent = !tasks || (!tasks.failed && !tasks.pending && tasks.succeeded === tasks.total);
      return [{ id: row.id, name: row.checkId, status: row.status,
        conclusion: consistent ? row.conclusion ?? null : null,
        blocking: row.blocks === undefined ? null : row.blocks !== "none" }];
    }),
  }, requiredCheckIds);
  const aggregateConflict = (v.checksState !== undefined || v.checksConclusion !== undefined) &&
    (v.checksState !== "completed" || v.checksConclusion !== "succeeded");
  const verdict = v.readyState !== "READY" ? "BLOCK" : !assessment ? "UNKNOWN"
    : decideChecks(assessment, routing === "unavailable" || aggregateConflict);
  // The shared evaluator groups absent and non-unique keys together. Preserve
  // its conservative verdict but explain the two situations separately.
  const present = new Set(rows.map(row => row.checkId));
  const summary = assessment && {
    ...assessment,
    missing: assessment.missing.filter(key => !present.has(key)),
    multipleRuns: assessment.missing.filter(key => present.has(key)),
  };
  return { answer: verdict + "/" + routing, assessment: summary, aggregateConflict,
    stages: { deployment: v.readyState, alias: conflict ? "conflict" : a.state,
      checks: checks.state !== "observed" ? checks.state : !assessment ? "duplicate_run_id"
        : incomplete ? "unidentified_run" : "observed" } };
}
