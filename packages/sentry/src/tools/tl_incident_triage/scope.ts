// One local incident projection and at most one allowlisted Sentry alert.
// Signed offsets are relative to local capture, never incident duration or firing time.
import { epochSeconds, observationId } from "@hugr-datadog/shared/protocol/snapshot";
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";

const id = z.string().regex(/^[1-9][0-9]{0,24}$/);
export const policy = z.strictObject({
  organizationId: id, workflowId: id, capturedAt: epochSeconds,
  incidentAliases: z.array(observationId).min(1).max(6).refine(a => new Set(a).size === a.length),
});
export const request = z.strictObject({ incidentAlias: observationId });
const incident = z.object({
  organizationId: id, incidentAlias: observationId, capturedAt: epochSeconds,
  startedAt: epochSeconds.nullable(), detectedAt: epochSeconds.nullable(),
  workflowRef: z.union([id, z.enum(["none", "unknown"])]),
});
const alert = z.object({ organizationId: id, id, type: z.literal("alert"), enabled: z.boolean() });
const failure = z.strictObject({ state: z.enum(["timeout", "unavailable", "not_found", "access_denied",
  "rate_limited", "malformed", "scope_mismatch"]) });
const workflow = z.union([failure,
  z.strictObject({ state: z.literal("observed"), value: alert.strict() })]);
const evidence = z.strictObject({
  scope: policy, request,
  result: z.union([failure.extend({ state: failure.shape.state.or(z.literal("capture_mismatch")) }), z.strictObject({
    state: z.literal("observed"),
    value: incident.strict().extend({ workflowRef: z.union([incident.shape.workflowRef, z.literal("out_of_scope")]) }),
    workflow: workflow.nullable(),
  })]),
});
type Evidence = z.output<typeof evidence>;

function mismatch(scope: Evidence["scope"], input: Evidence["request"], value: z.output<typeof incident>) {
  if (value.organizationId !== scope.organizationId || value.incidentAlias !== input.incidentAlias) return "scope_mismatch";
  if (value.capturedAt !== scope.capturedAt) return "capture_mismatch";
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal): Promise<Evidence> {
  const scope = policy.parse(host), input = request.parse(args);
  if (!scope.incidentAliases.includes(input.incidentAlias)) throw Error("Unapproved incident");
  const binding = { scope, request: input };
  const row = await observe(reader, signal, incident, "fixture:incident", {
    organizationId: scope.organizationId, incidentAlias: input.incidentAlias, capturedAt: String(scope.capturedAt),
  });
  if (row.state !== "observed") return { ...binding, result: row };
  const issue = mismatch(scope, input, row.value);
  if (issue) return { ...binding, result: { state: issue } };
  const ref = row.value.workflowRef;
  if (ref !== scope.workflowId) {
    const workflowRef = ref === "none" || ref === "unknown" ? ref : "out_of_scope";
    return { ...binding, result: { ...row, value: { ...row.value, workflowRef }, workflow: null } };
  }
  const lookup = await observe(reader, signal, alert,
    `/api/0/organizations/${scope.organizationId}/workflows/${scope.workflowId}/`);
  if (lookup.state === "observed" && (lookup.value.organizationId !== scope.organizationId || lookup.value.id !== ref)) {
    return { ...binding, result: { ...row, workflow: { state: "scope_mismatch" } } };
  }
  return { ...binding, result: { ...row, workflow: lookup } };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const p = policy.safeParse(host), q = request.safeParse(args), e = evidence.safeParse(raw);
  if (!p.success || !q.success || !e.success) return null;
  const { scope, request: input, result } = e.data;
  if (JSON.stringify(p.data) !== JSON.stringify(scope) || input.incidentAlias !== q.data.incidentAlias ||
      !scope.incidentAliases.includes(input.incidentAlias)) return null;
  if (result.state !== "observed") {
    return { answer: `incident:unavailable(${result.state}) rule:unknown association_only`, reason: result.state };
  }
  const { value, workflow } = result;
  if (mismatch(scope, input, value)) return null;
  const ref = value.workflowRef;
  if (ref !== scope.workflowId && !["none", "unknown", "out_of_scope"].includes(ref)) return null;
  if ((ref === scope.workflowId) !== (workflow !== null)) return null;
  if (workflow?.state === "observed" &&
      (workflow.value.organizationId !== scope.organizationId || workflow.value.id !== ref)) return null;

  const startOffset = value.startedAt === null ? null : value.startedAt - scope.capturedAt;
  const detectedOffset = value.detectedAt === null ? null : value.detectedAt - scope.capturedAt;
  const enabled = workflow?.state === "observed" ? workflow.value.enabled : null;
  const rule = enabled !== null ? `matched enabled:${enabled}` : ref === "none" ? "none" :
    `unknown(${workflow?.state ?? (ref === "unknown" ? "missing_reference" : ref)})`;
  const warnings: string[] = [];
  if (startOffset !== null && startOffset > 0) warnings.push("start_after_capture");
  if (detectedOffset !== null && detectedOffset > 0) warnings.push("detection_after_capture");
  if (startOffset !== null && detectedOffset !== null && startOffset > detectedOffset) warnings.push("start_after_detection");
  const warning = warnings.length ? " chronology_warning:" + warnings.join(",") : "";
  const answer = `rule:${rule} start_offset_s:${startOffset ?? "unknown"} detected_offset_s:${detectedOffset ?? "unknown"}${warning} association_only`;
  return { answer, startOffset, detectedOffset, enabled, warnings };
}
