// Test-only local projection. The host attests the normalized basis and capture.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { StorageVolumeReconciliationInput as input, assessStorageVolumeReconciliation } from "./snapshot.js";

const path = "fixture:storage_compliance_snapshot";
export const request = z.strictObject({ scopeAlias: input.shape.scopeAlias });
export const policy = z.strictObject({ ...request.shape, capturedAt: input.shape.capturedAt });
const source = z.literal(path);
const projection = z.strictObject({ source, snapshot: input, note: z.string().max(64).optional() });
const evidence = z.strictObject({
  scope: policy, source,
  observation: z.union([
    z.strictObject({ snapshot: input }),
    z.strictObject({ failure: z.enum(["timeout", "unavailable", "malformed", "rate_limited",
      "not_found", "access_denied", "scope_mismatch"]) }),
  ]),
});
type Scope = z.output<typeof policy>;
function same(a: Scope, b: Scope) {
  return a.scopeAlias === b.scopeAlias && a.capturedAt === b.capturedAt;
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal):
  Promise<z.output<typeof evidence>> {
  const scope = policy.parse(host);
  const { scopeAlias } = request.parse(args);
  if (scopeAlias !== scope.scopeAlias) throw Error("Outside permitted projection");
  const result = await observe(reader, signal, projection, path, { scopeAlias, capturedAt: String(scope.capturedAt) });
  const binding = { scope, source: path } as const;
  if (result.state !== "observed") return { ...binding, observation: { failure: result.state } };
  const { snapshot } = result.value;
  if (!same(scope, snapshot)) return { ...binding, observation: { failure: "scope_mismatch" } };
  return { ...binding, observation: { snapshot } };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const p = policy.safeParse(host), q = request.safeParse(args), e = evidence.safeParse(raw);
  if (!p.success || !q.success || !e.success) return null;
  const { scope, observation } = e.data;
  if (!same(p.data, scope) || q.data.scopeAlias !== scope.scopeAlias) return null;
  const prefix = "Integrity unknown. ";
  if ("failure" in observation) return { answer: prefix + observation.failure, reason: observation.failure };
  if (!same(scope, observation.snapshot)) return null;
  const report = assessStorageVolumeReconciliation(observation.snapshot, () => new Date(scope.capturedAt * 1000));
  const findings = report.kind === "not_scored" ? report.findings : report.envelope.findings;
  const c = findings.counts;
  const t = findings.comparableTotals;
  const answer = prefix + `${findings.selectionState} selection, ` + (c.comparable === 0 ? `no comparable pairs, incomplete ${c.incomplete}` :
    `differ ${c.comparable - c.matched}/${c.comparable}, incomplete ${c.incomplete}, ` +
    `shortfall/excess objects ${t.objectShortfall}/${t.objectExcess}, logical bytes ${t.byteShortfall}/${t.byteExcess}`);
  return { answer, findings };
}
