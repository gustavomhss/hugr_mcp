// One host-selected local projection with scalar scope keys. No provider access.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { WorkerBindingTargetInput, assessWorkerBindingTarget } from "./snapshot.js";

const { scopeAlias, workerAlias, capturedAt } = WorkerBindingTargetInput.shape;
export const request = z.strictObject({ workerAlias });
export const policy = z.strictObject({ scopeAlias, workerAlias, capturedAt });

const path = "fixture:cloudflare/worker_dependency_diagnosis";
const source = z.literal(path);
const projection = z.strictObject({ source, snapshot: WorkerBindingTargetInput });
const input = projection.extend({ note: z.string().max(64).optional() });
const evidence = z.union([
  z.strictObject({ scope: policy, observation: projection, failure: z.null() }),
  z.strictObject({ scope: policy, observation: z.null(), failure: z.enum([
    "timeout", "not_found", "unavailable", "access_denied", "rate_limited", "malformed", "scope_mismatch",
  ]) }),
]);
type Scope = z.output<typeof policy>;

function matches(scope: Scope, value: Scope) {
  return (Object.keys(scope) as (keyof Scope)[]).every(k => scope[k] === value[k]);
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal):
  Promise<z.output<typeof evidence>> {
  const scope = policy.parse(host);
  const query = request.parse(args);
  if (query.workerAlias !== scope.workerAlias) throw Error("Outside permitted scope");
  const result = await observe(reader, signal, input, path, query);
  if (result.state !== "observed") return { scope, observation: null, failure: result.state };
  const { source, snapshot } = result.value;
  if (!matches(scope, snapshot)) return { scope, observation: null, failure: "scope_mismatch" };
  return { scope, observation: { source, snapshot }, failure: null };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const p = policy.safeParse(host), q = request.safeParse(args), e = evidence.safeParse(raw);
  if (!p.success || !q.success || !e.success) return null;
  const { scope, observation, failure } = e.data;
  if (!matches(p.data, scope) || scope.workerAlias !== q.data.workerAlias) return null;
  const prefix = "Identity only, health unknown: ";
  if (!observation) return { answer: prefix + `unknown (${failure})`, failure };
  if (!matches(scope, observation.snapshot)) return null;
  const report = assessWorkerBindingTarget(observation.snapshot);
  const findings = report.kind === "not_scored" ? report.findings : report.envelope.findings;
  const c = findings.counts;
  const answer = prefix + `${findings.bindingsState}/${findings.lookupsState}, matched ${c.matchedBindings}, ` +
    `missing ${c.missingReferenceBindings}, not found ${c.notFoundBindings}, mismatch ${c.mismatchedBindings}, ` +
    `unresolved ${c.inconclusiveBindings}, excluded ${c.notApplicableBindings}`;
  return { answer, findings };
}
