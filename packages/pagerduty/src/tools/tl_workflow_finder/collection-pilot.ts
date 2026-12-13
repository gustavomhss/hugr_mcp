// A single local capture. The host attests selection and provenance.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { WorkflowRehearsalRepeatabilityInput as input, assessWorkflowRehearsalRepeatability } from "./snapshot.js";

export const request = z.strictObject({ comparisonKey: input.shape.comparisonKey });
export const policy = z.strictObject({
  comparisonKey: input.shape.comparisonKey,
  scopeAlias: input.shape.scopeAlias,
  capturedAt: input.shape.capturedAt,
});
type Scope = z.output<typeof policy>;
const projection = z.strictObject({ snapshot: input, note: z.string().max(64).optional() });
const evidence = z.union([
  z.strictObject({ scope: policy, snapshot: input }),
  z.strictObject({ scope: policy, failure: z.enum(["timeout", "not_found", "unavailable",
    "access_denied", "rate_limited", "malformed", "scope_mismatch"]) }),
]);

function matches(scope: Scope, capture: Scope) {
  return scope.comparisonKey === capture.comparisonKey &&
    scope.scopeAlias === capture.scopeAlias &&
    scope.capturedAt === capture.capturedAt;
}

export async function read(reader: ObservationReader, host: unknown, args: unknown,
  signal: AbortSignal): Promise<z.output<typeof evidence>> {
  const scope = policy.parse(host);
  if (request.parse(args).comparisonKey !== scope.comparisonKey) throw Error("Outside permitted selection");
  const query = Object.fromEntries(Object.entries(scope).map(([key, value]) => [key, String(value)]));
  const result = await observe(reader, signal, projection, "fixture:rehearsals", query);
  if (result.state !== "observed") return { scope, failure: result.state };
  const { snapshot } = result.value;
  if (!matches(scope, snapshot)) return { scope, failure: "scope_mismatch" };
  return { scope, snapshot };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const p = policy.safeParse(host), q = request.safeParse(args), e = evidence.safeParse(raw);
  if (!p.success || !q.success || !e.success || !matches(p.data, e.data.scope) ||
    q.data.comparisonKey !== p.data.comparisonKey) return null;
  const prefix = "rehearsals only, no readiness claim: ";
  if ("failure" in e.data) return { answer: prefix + "unavailable:" + e.data.failure, reason: e.data.failure };
  if (!matches(p.data, e.data.snapshot)) return null;
  const report = assessWorkflowRehearsalRepeatability(e.data.snapshot, () => new Date(p.data.capturedAt * 1000));
  const f = report.kind === "not_scored" ? report.findings : report.envelope.findings;
  const c = f.counts;
  const answer = prefix + f.selectionState + " selection, stable pass " + c.stablePass +
    ", stable fail " + c.stableFail + ", pass to fail " + c.passToFail +
    ", fail to pass " + c.failToPass + ", incomparable " + c.incomparable;
  return { answer, findings: f };
}
