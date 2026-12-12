// An explicit deployment and a host-selected check policy. No promotion action.
import { z } from "zod";
import { observe, type ObservationReader } from "@hugr/kernel/ports";

const id = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const label = z.string().min(1).max(256).refine(s => s.trim() === s);
const selection = z.strictObject({
  projectId: id, deploymentId: id, branch: label,
  required: z.array(label).min(1).max(32).refine(a => new Set(a).size === a.length),
});
const deployment = z.object({
  projectId: id, id, state: label, target: label, meta: z.object({ githubCommitRef: label }),
});
const response = z.object({
  // The reader must attest completeness, including any upstream pagination.
  complete: z.boolean(),
  checks: z.array(z.object({
    id, name: label, status: label, conclusion: label.nullable(), blocking: z.boolean().nullable(),
  })).max(100),
});

export async function inspectChecks(reader: ObservationReader, raw: unknown, signal: AbortSignal) {
  const scope = selection.parse(raw);
  const d = await observe(reader, signal, deployment, "/v13/deployments/" + scope.deploymentId);
  if (d.state !== "observed") return { verdict: "UNKNOWN", reason: d.state } as const;
  const target = d.value;
  if (target.id !== scope.deploymentId || target.projectId !== scope.projectId
    || target.meta.githubCommitRef !== scope.branch || target.target !== "production") {
    return { verdict: "UNKNOWN", reason: "identity_mismatch" } as const;
  }
  if (target.state !== "READY") return { verdict: "BLOCK", reason: "deployment_not_ready" } as const;

  const r = await observe(reader, signal, response, "/v1/deployments/" + target.id + "/checks");
  if (r.state !== "observed") return { verdict: "UNKNOWN", reason: r.state } as const;
  const { complete, checks } = r.value;
  if (new Set(checks.map(c => c.id)).size !== checks.length) {
    return { verdict: "UNKNOWN", reason: "duplicate_check_id" } as const;
  }
  const required = new Set([...scope.required, ...checks.filter(c => c.blocking).map(c => c.name)]);
  const missing: string[] = [], blocked: string[] = [], passed: string[] = [];
  for (const name of [...required].sort()) {
    const matches = checks.filter(c => c.name === name);
    const check = matches[0];
    if (matches.length !== 1 || !check) missing.push(name);
    else if (check.status === "completed" && check.conclusion === "succeeded") passed.push(name);
    else blocked.push(name);
  }
  const ambiguous = checks.some(c => c.blocking === null && !required.has(c.name));
  const verdict = blocked.length ? "BLOCK" : missing.length || !complete || ambiguous ? "UNKNOWN" : "PASS";
  return { verdict, deploymentId: target.id, complete, ambiguous, missing, blocked, passed } as const;
}
