// Two host-selected synthetic projections. No live provider reads.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { FieldSnapshotInput as input, assessFieldSnapshot } from "./snapshot.js";

const path = "fixture:pd-field-presence";
const prefix = "presence only, ";
export const request = z.strictObject({ scopeAlias: input.shape.scopeAlias });
export const policy = z.strictObject({
  ...request.shape, capturedAt: input.shape.capturedAt,
});
const manifestPath = "fixture:pd-field-manifest";
const alias = input.shape.scopeAlias;
const manifest = z.strictObject({
  ...policy.shape, requiredFields: input.shape.requiredFields,
  services: z.array(z.strictObject({ alias, teamAlias: alias.nullable() })).min(1).max(24),
}).refine(m => new Set(m.requiredFields).size === m.requiredFields.length &&
  new Set(m.services.map(s => s.alias)).size === m.services.length);
const manifestRead = manifest.safeExtend({ note: z.string().max(80).optional() });
const record = z.strictObject({ service: alias, field: alias, state: z.enum(["present", "missing", "unknown"]) });
const labels = z.strictObject({ ...policy.shape, records: z.array(record).max(288) });
const failure = z.enum([
  "timeout", "not_found", "unavailable", "access_denied", "rate_limited", "malformed", "scope_mismatch",
]);
const bound = { scope: policy, manifestSource: z.literal(manifestPath) };
const selected = { ...bound, manifest, source: z.literal(path) };
const evidence = z.union([
  z.strictObject({ ...bound, failure }),
  z.strictObject({ ...selected, failure }),
  z.strictObject({ ...selected, labels }),
]);

type Scope = z.output<typeof policy>;
function matches(scope: Scope, actual: Scope) {
  return scope.scopeAlias === actual.scopeAlias && scope.capturedAt === actual.capturedAt;
}

// Only explicit missing labels count. A sparse record set leaves holes unknown.
function assemble(m: z.output<typeof manifest>, observations: z.output<typeof labels>) {
  const states = new Map<string, z.output<typeof record>["state"]>();
  for (const r of observations.records) {
    const key = r.service + "/" + r.field;
    if (!m.services.some(s => s.alias === r.service) || !m.requiredFields.includes(r.field) || states.has(key))
      return null;
    states.set(key, r.state);
  }
  return { ...m, services: m.services.map(s => ({
    ...s, fieldStates: m.requiredFields.map(field => states.get(s.alias + "/" + field) ?? "unknown"),
  })) };
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal): Promise<z.output<typeof evidence>> {
  const scope = policy.parse(host);
  if (request.parse(args).scopeAlias !== scope.scopeAlias) throw Error("Outside handoff scope");
  const query = { scopeAlias: scope.scopeAlias, capturedAt: String(scope.capturedAt) };
  const binding = { scope, manifestSource: manifestPath } as const;
  const first = await observe(reader, signal, manifestRead, manifestPath, query);
  if (first.state !== "observed") return { ...binding, failure: first.state };
  const { note, ...selection } = first.value;
  if (!matches(scope, selection)) return { ...binding, failure: "scope_mismatch" };
  const context = { ...binding, manifest: selection, source: path } as const;
  const second = await observe(reader, signal, labels, path, query);
  if (second.state !== "observed") return { ...context, failure: second.state };
  if (!matches(scope, second.value)) return { ...context, failure: "scope_mismatch" };
  if (!assemble(selection, second.value)) return { ...context, failure: "malformed" };
  return { ...context, labels: second.value };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const h = policy.safeParse(host), q = request.safeParse(args), e = evidence.safeParse(raw);
  if (!h.success || !q.success || !e.success || q.data.scopeAlias !== h.data.scopeAlias ||
      !matches(h.data, e.data.scope)) return null;
  if ("manifest" in e.data && !matches(h.data, e.data.manifest)) return null;
  if ("failure" in e.data) return { answer: prefix + "unknown (" + e.data.failure + ")", reason: e.data.failure };
  if (!matches(h.data, e.data.labels)) return null;
  const snapshot = assemble(e.data.manifest, e.data.labels);
  if (!snapshot) return null;
  const report = assessFieldSnapshot(snapshot);
  const findings = report.kind === "not_scored" ? report.findings : report.envelope.findings;
  const { known, missing, unknown } = findings.counts;
  const gaps = findings.services.flatMap(service => service.fieldStates.flatMap((state, i) =>
    state === "missing" ? [service.alias + "/" + findings.requiredFields[i]] : []));
  const answer = prefix + (known
    ? `missing ${missing}/${known} known, unknown ${unknown}, gaps ${gaps.join(",") || "none"}`
    : `unknown ${unknown}, no known fields`);
  return { answer, findings };
}
