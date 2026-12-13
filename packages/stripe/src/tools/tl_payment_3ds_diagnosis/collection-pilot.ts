// One local projection per authorized selection. The host attests provenance.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { PaymentActionEvidenceInput as input, assessPaymentActionEvidence } from "./snapshot.js";

const path = "fixture:stripe/action-fields";
export const request = z.strictObject({ scopeAlias: input.shape.scopeAlias });
export const policy = z.strictObject({ ...request.shape, capturedAt: input.shape.capturedAt });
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
  return s.scopeAlias === scope.scopeAlias && s.capturedAt === scope.capturedAt;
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
  const prefix = "Field presence only. ";
  if (result.state !== "observed") return { answer: prefix + `unavailable (${result.state})`, reason: result.state };
  if (!matches(scope, result.value)) return null;
  const { snapshot } = result.value;
  const report = assessPaymentActionEvidence(snapshot);
  const findings = report.kind === "not_scored" ? report.findings : report.envelope.findings;
  const { counts } = findings;
  const { presentActionMaterial, absentActionMaterial, unknownActionMaterial, otherStatus } = counts;
  const answer = prefix + (snapshot.selectionState === "unavailable" ? "selection unavailable" :
    `${snapshot.selectionState} selection, ${presentActionMaterial} present, ${absentActionMaterial} absent, ` +
    `${unknownActionMaterial} unresolved, ${otherStatus} other status`);
  return { answer, findings };
}
