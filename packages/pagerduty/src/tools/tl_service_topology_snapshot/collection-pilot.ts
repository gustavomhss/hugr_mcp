// One host-selected synthetic projection. No live provider reads.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { DependencyReachabilityInput as input, assessDependencyReachability } from "./snapshot.js";

const path = "fixture:pd-dependency-sketch";
const prefix = "supplied paths only, ";
export const request = z.strictObject({ scopeAlias: input.shape.scopeAlias });
export const policy = z.strictObject({
  ...request.shape, capturedAt: input.shape.capturedAt,
});
const projection = z.strictObject({ snapshot: input, note: z.string().max(80).optional() });
const evidence = z.union([
  z.strictObject({ scope: policy, source: z.literal(path), snapshot: input }),
  z.strictObject({ scope: policy, source: z.literal(path), failure: z.enum([
    "timeout", "not_found", "unavailable", "access_denied", "rate_limited", "malformed", "scope_mismatch",
  ]) }),
]);

type Scope = z.output<typeof policy>;
function matches(scope: Scope, actual: Scope) {
  return scope.scopeAlias === actual.scopeAlias && scope.capturedAt === actual.capturedAt;
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal): Promise<z.output<typeof evidence>> {
  const scope = policy.parse(host);
  if (request.parse(args).scopeAlias !== scope.scopeAlias) throw Error("Outside handoff scope");
  const result = await observe(reader, signal, projection, path, {
    scopeAlias: scope.scopeAlias, capturedAt: String(scope.capturedAt),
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
  const report = assessDependencyReachability(e.data.snapshot);
  const findings = report.kind === "not_scored" ? report.findings : report.envelope.findings;
  const { coverage, counts, directDependents, transitiveDependents, withoutObservedPath } = findings;
  const list = (aliases: string[]) => aliases.join(",") || "-";
  const paths = counts.nonFocusServices === 0 ? "no non-focus services" :
    counts.unavailableDependencyLists === counts.selectedServices ? "paths unknown" :
    `direct ${list(directDependents)}, all ${list(transitiveDependents)}, no observed path ${list(withoutObservedPath)}`;
  const answer = prefix + `${coverage.state}, ${paths}, cycles ${counts.cycleComponents}`;
  return { answer, findings };
}
