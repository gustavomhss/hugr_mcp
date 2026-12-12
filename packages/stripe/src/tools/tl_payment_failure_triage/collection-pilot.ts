// One local projection per authorized selection. The host attests provenance.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { PaymentAttemptOutcomeInput as input, assessPaymentAttemptOutcome } from "./snapshot.js";

const path = "fixture:stripe/attempt-outcomes";
export const request = z.strictObject({ scopeAlias: input.shape.scopeAlias });
export const policy = z.strictObject({
  ...request.shape, windowStart: input.shape.windowStart, windowEnd: input.shape.windowEnd,
}).refine(s => s.windowEnd > s.windowStart && s.windowEnd - s.windowStart <= 86400);
const projection = z.strictObject({ snapshot: input });
const source = projection.extend({ note: z.string().max(64).optional() });
const evidence = z.strictObject({
  path: z.literal(path), scope: policy,
  result: z.union([
    z.strictObject({ state: z.literal("observed"), value: projection }),
    z.strictObject({ state: z.enum(["timeout", "unavailable", "not_found", "access_denied",
      "rate_limited", "malformed", "scope_mismatch"]) }),
  ]),
});
type Evidence = z.output<typeof evidence>;

function matches(scope: Evidence["scope"], value: z.output<typeof projection>) {
  const s = value.snapshot;
  return s.scopeAlias === scope.scopeAlias && s.windowStart === scope.windowStart && s.windowEnd === scope.windowEnd;
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal): Promise<Evidence> {
  const scope = policy.parse(host);
  const query = request.parse(args);
  if (scope.scopeAlias !== query.scopeAlias) throw Error("Outside permitted selection");
  const result = await observe(reader, signal, source, path, query);
  if (result.state !== "observed") return { path, scope, result };
  const { note, ...value } = result.value;
  if (!matches(scope, value)) return { path, scope, result: { state: "scope_mismatch" } };
  return { path, scope, result: { state: "observed", value } };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const p = policy.safeParse(host), q = request.safeParse(args), e = evidence.safeParse(raw);
  if (!p.success || !q.success || !e.success) return null;
  const { scope, result } = e.data;
  if (scope.scopeAlias !== q.data.scopeAlias || JSON.stringify(p.data) !== JSON.stringify(scope)) return null;
  const prefix = "Selected attempts only. ";
  if (result.state !== "observed") return { answer: prefix + `unavailable (${result.state})`, reason: result.state };
  if (!matches(scope, result.value)) return null;
  const { snapshot } = result.value;
  const report = assessPaymentAttemptOutcome(snapshot);
  const findings = report.kind === "not_scored" ? report.findings : report.envelope.findings;
  const { counts } = findings;
  const { failed, comparable, pending, unknown } = counts;
  const share = comparable ? `${failed}/${comparable} resolved attempts failed` : "failure share unknown";
  const answer = prefix + `${snapshot.selectionState} selection, ${share}, ${pending} pending, ${unknown} unknown`;
  return { answer, findings };
}
