// One normalized host projection, scoped independently of the operator's request.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { CardAuthorizationEvidenceInput as snapshot, assessCardAuthorizationEvidence } from "./snapshot.js";

const path = "fixture:stripe/card_cancellation_verifier";
const fields = snapshot.shape;
export const request = z.strictObject({ focalCardAlias: fields.focalCardAlias });
export const policy = z.strictObject({
  ...request.shape, scopeAlias: fields.scopeAlias,
  capturedAt: fields.capturedAt,
});
const projection = z.strictObject({ source: z.literal(path), snapshot });
const response = projection.extend({ note: z.string().max(64).optional() });
const failure = z.enum(["timeout", "access_denied", "rate_limited", "not_found", "unavailable", "malformed", "scope_mismatch"]);
const evidence = z.discriminatedUnion("state", [
  projection.extend({ scope: policy, state: z.literal("observed") }),
  z.strictObject({ source: z.literal(path), scope: policy, state: failure }),
]);
type Scope = z.infer<typeof policy>;
function matches(scope: Scope, supplied: Scope) {
  return (Object.keys(scope) as (keyof Scope)[]).every(k => scope[k] === supplied[k]);
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal): Promise<z.infer<typeof evidence>> {
  const scope = policy.parse(host);
  if (request.parse(args).focalCardAlias !== scope.focalCardAlias) throw Error("Outside permitted projection");
  const result = await observe(reader, signal, response, path, { scopeAlias: scope.scopeAlias, focalCardAlias: scope.focalCardAlias });
  if (result.state !== "observed") return { scope, source: path, state: result.state };
  if (!matches(scope, result.value.snapshot)) return { scope, source: path, state: "scope_mismatch" };
  return { scope, source: path, state: "observed", snapshot: result.value.snapshot };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const p = policy.safeParse(host), q = request.safeParse(args), e = evidence.safeParse(raw);
  if (!p.success || !q.success || !e.success || q.data.focalCardAlias !== p.data.focalCardAlias || !matches(p.data, e.data.scope)) return null;
  const prefix = "Supplied references only: ";
  if (e.data.state !== "observed") return { answer: prefix + "unknown (" + e.data.state + ")", reason: e.data.state };
  if (!matches(p.data, e.data.snapshot)) return null;
  const report = assessCardAuthorizationEvidence(e.data.snapshot);
  const f = report.kind === "not_scored" ? report.findings : report.envelope.findings;
  const c = f.counts;
  const fraction = c.comparableAuthorizations
    ? c.pendingFocalAuthorizations + "/" + c.comparableAuthorizations + " comparable" : "unknown (0 comparable)";
  const answer = prefix + "card " + f.cardEvidence.identity + "/" + f.cardEvidence.focalStatus + ", " +
    f.authorizationsState + " selection, pending " + fraction + ", unresolved " +
    c.unresolvedPendingCandidates + ", " + f.pendingPresence.state;
  return { answer, findings: f };
}
