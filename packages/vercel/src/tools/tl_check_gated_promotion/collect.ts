// Explicit deployment or latest unambiguous in-scope branch deployment. No promotion action.
import { z } from "zod";
import { observe, type ObservationReader } from "@hugr/kernel/ports";

const id = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const label = z.string().min(1).max(256).refine(s => s.trim() === s);
const alias = z.string().max(253).regex(/^[a-z0-9][a-z0-9.-]*[a-z0-9]$/);
export const selection = z.strictObject({
  projectId: id, deploymentId: id.optional(), branch: label, alias: alias.optional(),
  required: z.array(label).min(1).max(32).refine(a => new Set(a).size === a.length),
});
const deployment = z.object({
  projectId: id, id, state: label, target: label, meta: z.object({ githubCommitRef: label }),
});
const listing = z.object({
  complete: z.boolean(),
  deployments: z.array(deployment.extend({ createdAt: z.number().int().nonnegative().safe() })).max(100),
});
const aliasResponse = z.object({ alias, projectId: id, deploymentId: id });
const checkDetail = z.object({ id, deploymentId: id, name: label, status: label,
  conclusion: label.nullable(), completedAt: z.number().int().nonnegative().safe().nullable() });
const response = z.object({
  // The reader must attest completeness, including any upstream pagination.
  complete: z.boolean(),
  checks: z.array(z.object({
    id, name: label, status: label, conclusion: label.nullable(), blocking: z.boolean().nullable(),
  })).max(100),
});

type Scope = Pick<z.output<typeof selection>, "projectId" | "branch">;

async function readTarget(reader: ObservationReader, signal: AbortSignal, scope: Scope, selected: string) {
  const d = await observe(reader, signal, deployment, "/v13/deployments/" + selected);
  if (d.state !== "observed") return d;
  const target = d.value;
  if (target.id !== selected || target.projectId !== scope.projectId
    || target.meta.githubCommitRef !== scope.branch || target.target !== "production") {
    return { state: "identity_mismatch" } as const;
  }
  return d;
}

async function readAlias(reader: ObservationReader, signal: AbortSignal, projectId: string, host: string) {
  const route = await observe(reader, signal, aliasResponse, "/v4/aliases/" + host);
  if (route.state === "observed" && (route.value.alias !== host || route.value.projectId !== projectId)) {
    return { state: "identity_mismatch" } as const;
  }
  return route;
}

// The caller supplies a scoped reader. Raw observations have no promotion verdict.
export const bundleScope = selection.pick({ projectId: true, branch: true }).extend({ deploymentId: id, alias });
export async function readDeploymentBundle(reader: ObservationReader, raw: unknown, signal: AbortSignal) {
  const scope = bundleScope.parse(raw);
  const d = await readTarget(reader, signal, scope, scope.deploymentId);
  if (d.state !== "observed") {
    return { deployment: d, checks: { state: "skipped" }, alias: { state: "skipped" } } as const;
  }
  const checks = await observe(reader, signal, response, "/v1/deployments/" + d.value.id + "/checks");
  const route = await readAlias(reader, signal, scope.projectId, scope.alias);
  return { deployment: d, checks, alias: route } as const;
}

export function assessChecks(data: z.output<typeof response>, names: string[]) {
  const { complete, checks } = data;
  if (new Set(checks.map(c => c.id)).size !== checks.length) {
    return null;
  }
  const required = new Set([...names, ...checks.filter(c => c.blocking).map(c => c.name)]);
  const missing: string[] = [], blocked: string[] = [], passed: string[] = [];
  for (const name of [...required].sort()) {
    const matches = checks.filter(c => c.name === name);
    const check = matches[0];
    if (matches.length !== 1 || !check) missing.push(name);
    else if (check.status === "completed" && check.conclusion === "succeeded") passed.push(name);
    else blocked.push(name);
  }
  const ambiguous = checks.some(c => c.blocking === null && !required.has(c.name));
  return { complete, ambiguous, missing, blocked, passed };
}

export function decideChecks(result: NonNullable<ReturnType<typeof assessChecks>>, routeUnknown: boolean) {
  if (result.blocked.length) return "BLOCK";
  return result.missing.length || !result.complete || result.ambiguous || routeUnknown ? "UNKNOWN" : "PASS";
}

// Client projection for a scoped batch. Never consult a model, a network or the batch's text.
const failed = z.strictObject({ state: z.enum([
  "timeout", "not_found", "unavailable", "access_denied", "rate_limited", "malformed",
]) });
const observed = <T extends z.ZodType>(value: T) => z.strictObject({ state: z.literal("observed"), value });
const bundle = z.strictObject({
  deployment: observed(deployment),
  checks: z.union([observed(response), failed]),
  alias: z.union([observed(aliasResponse), failed, z.strictObject({ state: z.literal("identity_mismatch") })]),
});
const reviewScope = bundleScope.extend({ required: selection.shape.required });

export function reviewBundle(policy: unknown, raw: unknown) {
  const request = reviewScope.safeParse(policy);
  const parsed = bundle.safeParse(raw);
  if (!request.success || !parsed.success) return null;
  const scope = request.data;
  const { deployment: d, checks, alias: route } = parsed.data;
  if (d.value.id !== scope.deploymentId || d.value.projectId !== scope.projectId ||
      d.value.meta.githubCommitRef !== scope.branch || d.value.target !== "production") return null;
  if (route.state === "observed" &&
      (route.value.projectId !== scope.projectId || route.value.alias !== scope.alias)) return null;
  const routing = route.state !== "observed" ? "unavailable"
    : route.value.deploymentId === d.value.id ? "selected" : "other";
  const assessment = checks.state === "observed" ? assessChecks(checks.value, scope.required) : null;
  const verdict = d.value.state !== "READY" ? "BLOCK"
    : assessment ? decideChecks(assessment, routing === "unavailable") : "UNKNOWN";
  return {
    answer: verdict + "/" + routing,
    stages: { deployment: d.state, checks: checks.state === "observed" && !assessment ? "duplicate_check_id" : checks.state,
      alias: route.state },
    assessment,
  } as const;
}

export async function inspectChecks(reader: ObservationReader, raw: unknown, signal: AbortSignal, includeDetails = false) {
  const scope = selection.parse(raw);
  let selected = scope.deploymentId;
  if (!selected) {
    const list = await observe(reader, signal, listing, "/v6/deployments",
      { projectId: scope.projectId, target: "production", limit: "100" });
    if (list.state !== "observed") return { verdict: "UNKNOWN", reason: list.state } as const;
    const { deployments, complete } = list.value;
    if (!complete || new Set(deployments.map(d => d.id)).size !== deployments.length) {
      return { verdict: "UNKNOWN", reason: "incomplete_selection" } as const;
    }
    const matches = deployments.filter(d => d.projectId === scope.projectId && d.target === "production"
      && d.meta.githubCommitRef === scope.branch).sort((a, b) => b.createdAt - a.createdAt);
    if (!matches[0] || matches[0].createdAt === matches[1]?.createdAt) {
      return { verdict: "UNKNOWN", reason: matches.length ? "ambiguous_branch" : "branch_not_found" } as const;
    }
    selected = matches[0].id;
  }
  const d = await readTarget(reader, signal, scope, selected);
  if (d.state !== "observed") return { verdict: "UNKNOWN", reason: d.state } as const;
  const target = d.value;
  if (target.state !== "READY") return { verdict: "BLOCK", reason: "deployment_not_ready" } as const;

  const r = await observe(reader, signal, response, "/v1/deployments/" + target.id + "/checks");
  if (r.state !== "observed") return { verdict: "UNKNOWN", reason: r.state } as const;
  const assessment = assessChecks(r.value, scope.required);
  if (!assessment) return { verdict: "UNKNOWN", reason: "duplicate_check_id" } as const;
  const { checks } = r.value;
  const { complete, ambiguous, missing, blocked, passed } = assessment;
  const details = [];
  // Review at most three blocking records. A detail may have changed since
  // the list read. Report that race without silently turning BLOCK into PASS.
  if (includeDetails) {
    for (const name of blocked.slice(0, 3)) {
      const ref = checks.find(row => row.name === name)!;
      const detail = await observe(reader, signal, checkDetail,
        "/v1/deployments/" + target.id + "/checks/" + ref.id);
      if (detail.state !== "observed") details.push({ name, state: detail.state });
      else {
        const v = detail.value;
        if (v.id !== ref.id || v.deploymentId !== target.id || v.name !== name) {
          details.push({ name, state: "identity_mismatch" });
        } else if (v.status !== ref.status || v.conclusion !== ref.conclusion) {
          details.push({ name, state: "changed" });
        } else {
          details.push({ name, state: "matched", status: v.status, conclusion: v.conclusion, completedAt: v.completedAt });
        }
      }
    }
  }
  // Routing is a separate observation. A different deployment can be serving
  // while a candidate is evaluated. Never call that candidate live.
  const route = scope.alias
    ? await readAlias(reader, signal, scope.projectId, scope.alias)
    : null;
  const routing = !route ? "not_requested" : route.state !== "observed" ? route.state
    : route.value.deploymentId === selected ? "selected" : "other";
  const routeUnknown = !["not_requested", "selected", "other"].includes(routing);
  const verdict = decideChecks(assessment, routeUnknown);
  return { verdict, deploymentId: target.id, complete, ambiguous, missing, blocked, passed, routing,
    ...(includeDetails ? { details, omittedDetails: blocked.length - details.length } : {}) } as const;
}
