// One host-selected synthetic projection. No live provider reads.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { RelatedReviewCoverageInput as input, assessRelatedReviewCoverage } from "./snapshot.js";

const path = "fixture:pd-pair-reviews";
const prefix = "review labels only, ";
export const request = z.strictObject({ scopeAlias: input.shape.scopeAlias });
export const policy = z.strictObject({
  ...request.shape, windowStart: input.shape.windowStart, windowEnd: input.shape.windowEnd,
}).refine(s => s.windowStart < s.windowEnd && s.windowEnd - s.windowStart <= 86400);
const projection = z.strictObject({ snapshot: input, note: z.string().max(80).optional() });
const evidence = z.union([
  z.strictObject({ scope: policy, source: z.literal(path), snapshot: input }),
  z.strictObject({ scope: policy, source: z.literal(path), failure: z.enum([
    "timeout", "not_found", "unavailable", "access_denied", "rate_limited", "malformed", "scope_mismatch",
  ]) }),
]);

type Scope = z.output<typeof policy>;
function matches(scope: Scope, actual: Scope) {
  return scope.scopeAlias === actual.scopeAlias && scope.windowStart === actual.windowStart &&
    scope.windowEnd === actual.windowEnd;
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal): Promise<z.output<typeof evidence>> {
  const scope = policy.parse(host);
  if (request.parse(args).scopeAlias !== scope.scopeAlias) throw Error("Outside handoff scope");
  const result = await observe(reader, signal, projection, path, {
    scopeAlias: scope.scopeAlias, windowStart: String(scope.windowStart), windowEnd: String(scope.windowEnd),
  });
  if (result.state !== "observed") return { scope, source: path, failure: result.state };
  const { snapshot } = result.value;
  if (!matches(scope, snapshot)) return { scope, source: path, failure: "scope_mismatch" };
  return { scope, source: path, snapshot };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const h = policy.safeParse(host), q = request.safeParse(args), e = evidence.safeParse(raw);
  if (!h.success || !q.success || !e.success || q.data.scopeAlias !== h.data.scopeAlias ||
      !matches(h.data, e.data.scope)) return null;
  if ("failure" in e.data) return { answer: prefix + "unknown (" + e.data.failure + ")", reason: e.data.failure };
  if (!matches(h.data, e.data.snapshot)) return null;
  const report = assessRelatedReviewCoverage(e.data.snapshot);
  const findings = report.kind === "not_scored" ? report.findings : report.envelope.findings;
  const { reviewed, selectedPairs, reviewedRelated, reviewedSeparate, unreviewed } = findings.counts;
  const answer = prefix + `${findings.selectionState} selection, reviewed ${reviewed}/${selectedPairs}, ` +
    `related ${reviewedRelated}, separate ${reviewedSeparate}, pending ${unreviewed}`;
  return { answer, findings };
}
