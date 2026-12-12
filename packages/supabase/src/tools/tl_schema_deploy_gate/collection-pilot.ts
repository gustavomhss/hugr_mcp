// Two independent local projections. Only explicit records can confirm a gap.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { MigrationSequenceEvidenceInput as input, assessMigrationSequenceEvidence } from "./snapshot.js";

const path = "fixture:schema_deploy_gate";
const applicationPath = "fixture:migration_applications";
export const request = z.strictObject({ scopeAlias: input.shape.scopeAlias });
export const policy = z.strictObject({ ...request.shape, capturedAt: input.shape.capturedAt });
const plan = z.strictObject({
  ...policy.shape, source: z.literal(path), selectionState: input.shape.selectionState,
  aliases: z.array(input.shape.rows.element.shape.alias).min(1).max(24)
    .refine(values => new Set(values).size === values.length),
});
const applications = z.strictObject({
  ...policy.shape, source: z.literal(applicationPath), coverage: input.shape.selectionState,
  rows: z.array(input.shape.rows.element).max(24)
    .refine(rows => new Set(rows.map(r => r.alias)).size === rows.length),
});
const failure = z.enum(["timeout", "unavailable", "malformed", "rate_limited",
  "not_found", "access_denied", "scope_mismatch"]);
const evidence = z.strictObject({
  scope: policy, source: z.literal(path),
  observation: z.union([
    z.strictObject({ plan, applications }),
    z.strictObject({ plan: plan.optional(), failure }),
  ]),
});
type Scope = z.output<typeof policy>;
function same(a: Scope, b: Scope) {
  return a.scopeAlias === b.scopeAlias && a.capturedAt === b.capturedAt;
}
function aligned(p: z.output<typeof plan>, a: z.output<typeof applications>) {
  return same(p, a) && a.rows.every(row => p.aliases.includes(row.alias));
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal):
  Promise<z.output<typeof evidence>> {
  const scope = policy.parse(host);
  const { scopeAlias } = request.parse(args);
  if (scopeAlias !== scope.scopeAlias) throw Error("Outside permitted projection");
  const query = { scopeAlias, capturedAt: String(scope.capturedAt) };
  const binding = { scope, source: path } as const;
  const first = await observe(reader, signal, plan.extend({ note: z.string().max(64).optional() }), path, query);
  if (first.state !== "observed") return { ...binding, observation: { failure: first.state } };
  const { note, ...ordered } = first.value;
  if (!same(scope, ordered)) return { ...binding, observation: { failure: "scope_mismatch" } };
  const second = await observe(reader, signal, applications, applicationPath, query);
  if (second.state !== "observed") return { ...binding, observation: { plan: ordered, failure: second.state } };
  if (!aligned(ordered, second.value)) return { ...binding, observation: { plan: ordered, failure: "scope_mismatch" } };
  return { ...binding, observation: { plan: ordered, applications: second.value } };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const p = policy.safeParse(host), q = request.safeParse(args), e = evidence.safeParse(raw);
  if (!p.success || !q.success || !e.success) return null;
  const { scope, observation } = e.data;
  if (!same(p.data, scope) || q.data.scopeAlias !== scope.scopeAlias) return null;
  const prefix = "Execution order unknown. ";
  if (observation.plan && !same(scope, observation.plan)) return null;
  if ("failure" in observation) return { answer: prefix + observation.failure, reason: observation.failure };
  const { plan, applications } = observation;
  if (!aligned(plan, applications)) return null;
  const states = new Map(applications.rows.map(r => [r.alias, r.state]));
  const report = assessMigrationSequenceEvidence({
    ...scope, basis: "operator_supplied_ordered_migration_plan",
    selectionState: applications.coverage === "partial" ? "partial" : plan.selectionState,
    rows: plan.aliases.map(alias => ({ alias, state: states.get(alias) ?? "unknown" })),
  }, () => new Date(scope.capturedAt * 1000));
  const findings = report.kind === "not_scored" ? report.findings : report.envelope.findings;
  const c = findings.counts;
  const answer = prefix + `${findings.selectionState} selection, applied ${c.applied}/${c.selected}, prefix ${c.knownAppliedPrefix}, ` +
    `gaps ${c.confirmedNotApplied}, applied after gap ${c.appliedAfterConfirmedGap}, unknown ${c.unknown}`;
  return { answer, findings };
}
