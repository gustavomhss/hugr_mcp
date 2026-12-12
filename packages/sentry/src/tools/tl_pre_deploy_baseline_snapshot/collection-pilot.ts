// A single local capture. The host attests selection and provenance.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { PredeploySnapshotInput as input, assessPredeploySnapshot } from "./snapshot.js";

export const request = z.strictObject({ releaseAlias: input.shape.releaseAlias });
export const policy = z.strictObject({
  releaseAlias: input.shape.releaseAlias,
  environmentAlias: input.shape.environmentAlias,
  capturedAt: input.shape.capturedAt,
  reviewAbove: input.shape.reviewAbove,
});
type Scope = z.output<typeof policy>;
const projection = z.strictObject({ snapshot: input, note: z.string().max(64).optional() });
const evidence = z.union([
  z.strictObject({ scope: policy, snapshot: input }),
  z.strictObject({ scope: policy, failure: z.enum(["timeout", "not_found", "unavailable",
    "access_denied", "rate_limited", "malformed", "scope_mismatch"]) }),
]);

function matches(scope: Scope, capture: Scope) {
  return scope.releaseAlias === capture.releaseAlias &&
    scope.environmentAlias === capture.environmentAlias &&
    scope.capturedAt === capture.capturedAt &&
    scope.reviewAbove === capture.reviewAbove;
}

export async function read(reader: ObservationReader, host: unknown, args: unknown,
  signal: AbortSignal): Promise<z.output<typeof evidence>> {
  const scope = policy.parse(host);
  if (request.parse(args).releaseAlias !== scope.releaseAlias) throw Error("Outside permitted selection");
  const query = Object.fromEntries(Object.entries(scope).map(([key, value]) => [key, String(value)]));
  const result = await observe(reader, signal, projection, "fixture:baseline", query);
  if (result.state !== "observed") return { scope, failure: result.state };
  const { snapshot } = result.value;
  if (!matches(scope, snapshot)) return { scope, failure: "scope_mismatch" };
  return { scope, snapshot };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const p = policy.safeParse(host), q = request.safeParse(args), e = evidence.safeParse(raw);
  if (!p.success || !q.success || !e.success || !matches(p.data, e.data.scope) ||
    q.data.releaseAlias !== p.data.releaseAlias) return null;
  const prefix = "manifest only, no release approval: ";
  if ("failure" in e.data) return { answer: prefix + "unavailable:" + e.data.failure, reason: e.data.failure };
  if (!matches(p.data, e.data.snapshot)) return null;
  const report = assessPredeploySnapshot(e.data.snapshot, () => new Date(p.data.capturedAt * 1000));
  const f = report.kind === "not_scored" ? report.findings : report.envelope.findings;
  const c = f.counts;
  const total = f.completeScopeTotal ?? (f.observedLowerBound === null
    ? "unknown" : "unknown (at least " + f.observedLowerBound + ")");
  const answer = prefix + c.complete + "/" + c.selected + " complete, total " + total +
    ", above " + f.reviewAbove + " observed " + c.reviewObserved;
  return { answer, findings: f };
}
