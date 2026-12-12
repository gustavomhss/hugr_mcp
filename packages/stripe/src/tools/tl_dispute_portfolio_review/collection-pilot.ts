// One normalized host projection, scoped independently of the operator's request.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { DisputeAmountReconciliationInput as snapshot, assessDisputeAmountReconciliation } from "./snapshot.js";

const path = "fixture:stripe/dispute_portfolio_review";
const fields = snapshot.shape;
export const request = z.strictObject({ currency: fields.currency });
export const policy = z.strictObject({
  ...request.shape, scopeAlias: fields.scopeAlias,
  windowStart: fields.windowStart,
  windowEnd: fields.windowEnd,
}).refine(s => s.windowStart < s.windowEnd && s.windowEnd - s.windowStart <= 86400);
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
  if (request.parse(args).currency !== scope.currency) throw Error("Outside permitted projection");
  const result = await observe(reader, signal, response, path, { scopeAlias: scope.scopeAlias, currency: scope.currency });
  if (result.state !== "observed") return { scope, source: path, state: result.state };
  if (!matches(scope, result.value.snapshot)) return { scope, source: path, state: "scope_mismatch" };
  return { scope, source: path, state: "observed", snapshot: result.value.snapshot };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const p = policy.safeParse(host), q = request.safeParse(args), e = evidence.safeParse(raw);
  if (!p.success || !q.success || !e.success || q.data.currency !== p.data.currency || !matches(p.data, e.data.scope)) return null;
  const prefix = "Supplied disputes only: ";
  if (e.data.state !== "observed") return { answer: prefix + "unknown (" + e.data.state + ")", reason: e.data.state };
  if (!matches(p.data, e.data.snapshot)) return null;
  const report = assessDisputeAmountReconciliation(e.data.snapshot);
  const f = report.kind === "not_scored" ? report.findings : report.envelope.findings;
  const a = f.amounts;
  const fraction = a.adjudicatedMinor ? a.lostMinor + "/" + a.adjudicatedMinor + " adjudicated" : "unknown (0 adjudicated)";
  const answer = prefix + f.selectionState + " " + f.currency + " minor units, lost " + fraction +
    ", open " + a.openMinor + ", other closed " + a.otherClosedMinor + ", unknown " + a.unknownMinor;
  return { answer, findings: f };
}
