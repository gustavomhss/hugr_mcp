// A single local capture. The host attests selection and provenance.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { IncidentPhaseDurationInput as input, assessIncidentPhaseDuration } from "./snapshot.js";

export const request = z.strictObject({ scopeAlias: input.shape.scopeAlias });
export const policy = z.strictObject({
  scopeAlias: input.shape.scopeAlias,
  capturedAt: input.shape.capturedAt,
  reviewDurationAtLeastSeconds: input.shape.reviewDurationAtLeastSeconds,
});
type Scope = z.output<typeof policy>;
const projection = z.strictObject({ snapshot: input, note: z.string().max(64).optional() });
const evidence = z.union([
  z.strictObject({ scope: policy, snapshot: input }),
  z.strictObject({ scope: policy, failure: z.enum(["timeout", "not_found", "unavailable",
    "access_denied", "rate_limited", "malformed", "scope_mismatch"]) }),
]);

function matches(scope: Scope, capture: Scope) {
  return scope.scopeAlias === capture.scopeAlias &&
    scope.capturedAt === capture.capturedAt &&
    scope.reviewDurationAtLeastSeconds === capture.reviewDurationAtLeastSeconds;
}

export async function read(reader: ObservationReader, host: unknown, args: unknown,
  signal: AbortSignal): Promise<z.output<typeof evidence>> {
  const scope = policy.parse(host);
  if (request.parse(args).scopeAlias !== scope.scopeAlias) throw Error("Outside permitted selection");
  const query = Object.fromEntries(Object.entries(scope).map(([key, value]) => [key, String(value)]));
  const result = await observe(reader, signal, projection, "fixture:incidents", query);
  if (result.state !== "observed") return { scope, failure: result.state };
  const { snapshot } = result.value;
  if (!matches(scope, snapshot)) return { scope, failure: "scope_mismatch" };
  return { scope, snapshot };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const p = policy.safeParse(host), q = request.safeParse(args), e = evidence.safeParse(raw);
  if (!p.success || !q.success || !e.success || !matches(p.data, e.data.scope) ||
    q.data.scopeAlias !== p.data.scopeAlias) return null;
  const prefix = "selected incidents only: ";
  if ("failure" in e.data) return { answer: prefix + "unavailable:" + e.data.failure, reason: e.data.failure };
  if (!matches(p.data, e.data.snapshot)) return null;
  const report = assessIncidentPhaseDuration(e.data.snapshot, () => new Date(p.data.capturedAt * 1000));
  const f = report.kind === "not_scored" ? report.findings : report.envelope.findings;
  const c = f.counts;
  const comparison = c.comparable
    ? c.atOrAboveDuration + "/" + c.comparable + " comparable at least " + f.reviewDurationAtLeastSeconds + "s"
    : "no comparable durations";
  const answer = prefix + f.selectionState + " selection, " + comparison +
    ", missing endpoints " + c.missingEndpoints + ", inconsistent " + c.inconsistent +
    ", incomplete milestones " + c.missingMilestones;
  return { answer, findings: f };
}
