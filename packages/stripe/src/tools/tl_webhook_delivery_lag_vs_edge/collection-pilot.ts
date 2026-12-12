// One host-selected local projection with scalar scope keys. No provider access.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { DeliveryDurationDistributionInput, assessDeliveryDurationDistribution } from "./snapshot.js";

const { scopeAlias, windowStart, windowEnd, reviewAboveSeconds } = DeliveryDurationDistributionInput.shape;
export const request = z.strictObject({ scopeAlias });
export const policy = z.strictObject({ scopeAlias, windowStart, windowEnd, reviewAboveSeconds })
  .refine(s => s.windowEnd > s.windowStart && s.windowEnd - s.windowStart <= 86400);

const path = "fixture:stripe/webhook_delivery_lag_vs_edge";
const source = z.literal(path);
const projection = z.strictObject({ source, snapshot: DeliveryDurationDistributionInput });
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
  if (query.scopeAlias !== scope.scopeAlias) throw Error("Outside permitted scope");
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
  if (!matches(p.data, scope) || scope.scopeAlias !== q.data.scopeAlias) return null;
  const prefix = "Known completed bands only: ";
  if (!observation) return { answer: prefix + `unknown (${failure})`, failure };
  if (!matches(scope, observation.snapshot)) return null;
  const report = assessDeliveryDurationDistribution(observation.snapshot);
  const findings = report.kind === "not_scored" ? report.findings : report.envelope.findings;
  const { observedAboveReview, observedCompleted, unknownBands } = findings.counts;
  const share = observedCompleted === 0 ? "share unknown (0 observed)"
    : `${observedAboveReview}/${observedCompleted} above ${findings.reviewAboveSeconds}s`;
  return { answer: prefix + `${findings.selectionState}, ${share}, unknown bands ${unknownBands}`, findings };
}
