// One normalized host projection, scoped independently of the operator's request.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { CancellationRateSnapshotInput as snapshot, assessCancellationRateSnapshot } from "./snapshot.js";

const path = "fixture:stripe/cancellation_spike_analysis";
const fields = snapshot.shape;
export const request = z.strictObject({ comparisonKey: fields.comparisonKey });
export const policy = z.strictObject({
  ...request.shape, scopeAlias: fields.scopeAlias,
  baselineStart: fields.baselineStart,
  baselineEnd: fields.baselineEnd,
  recentStart: fields.recentStart,
  recentEnd: fields.recentEnd,
  minimumPopulation: fields.minimumPopulation,
  increaseThresholdBasisPoints: fields.increaseThresholdBasisPoints,
}).refine(s => s.baselineStart < s.baselineEnd && s.baselineEnd <= s.recentStart &&
  s.baselineEnd - s.baselineStart === s.recentEnd - s.recentStart && s.recentEnd - s.baselineStart <= 2 * 86400);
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
  if (request.parse(args).comparisonKey !== scope.comparisonKey) throw Error("Outside permitted projection");
  const result = await observe(reader, signal, response, path, { scopeAlias: scope.scopeAlias, comparisonKey: scope.comparisonKey });
  if (result.state !== "observed") return { scope, source: path, state: result.state };
  if (!matches(scope, result.value.snapshot)) return { scope, source: path, state: "scope_mismatch" };
  return { scope, source: path, state: "observed", snapshot: result.value.snapshot };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const p = policy.safeParse(host), q = request.safeParse(args), e = evidence.safeParse(raw);
  if (!p.success || !q.success || !e.success || q.data.comparisonKey !== p.data.comparisonKey || !matches(p.data, e.data.scope)) return null;
  const prefix = "Supplied cohorts only: ";
  if (e.data.state !== "observed") return { answer: prefix + "unknown (" + e.data.state + ")", reason: e.data.state };
  if (!matches(p.data, e.data.snapshot)) return null;
  const report = assessCancellationRateSnapshot(e.data.snapshot);
  const f = report.kind === "not_scored" ? report.findings : report.envelope.findings;
  const c = f.counts;
  const fraction = c.comparable ? c.increaseAtThreshold + "/" + c.comparable + " comparable" : "unknown (0 comparable)";
  const answer = prefix + f.selectionState + ", increase >=" + f.increaseThresholdBasisPoints + "bp in " +
    fraction + ", incomplete " + c.incomplete + ", small " + c.insufficientPopulation;
  return { answer, findings: f };
}
