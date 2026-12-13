// Two synthetic host projections. A missing coverage row never implies a zero refund.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { RefundReviewSnapshotInput as snapshot, assessRefundReviewSnapshot } from "./snapshot.js";

const path = "fixture:stripe/ops_charge_refund_resolver";
const fields = snapshot.shape;
export const request = z.strictObject({ currency: fields.currency });
export const policy = z.strictObject({
  ...request.shape, scopeAlias: fields.scopeAlias,
  capturedAt: fields.capturedAt,
});
const refunds = path + "/refunds";
const row = fields.cases.element.shape;
const ledger = z.strictObject({
  ...policy.shape, selectionState: fields.selectionState,
  cases: z.array(z.strictObject({ alias: row.alias, capturedMinor: row.capturedMinor,
    expectedRefundMinor: row.expectedRefundMinor })).min(1).max(24),
}).refine(v => new Set(v.cases.map(c => c.alias)).size === v.cases.length);
const charges = z.strictObject({ source: z.literal(path), snapshot: ledger });
const observations = z.strictObject({
  source: z.literal(refunds), ...policy.shape,
  coverage: z.array(z.strictObject({ alias: row.alias, state: row.refundState })).max(24),
  records: z.array(z.strictObject({
    alias: row.alias, charge: row.alias, status: z.enum(["confirmed", "pending"]),
    amount: z.number().int().min(0).max(1_000_000_000_000),
  })).max(48),
}).refine(v => new Set(v.records.map(r => r.alias)).size === v.records.length &&
  new Set(v.coverage.map(r => r.alias)).size === v.coverage.length);

function join(charges: z.infer<typeof ledger>, data: z.infer<typeof observations>) {
  const aliases = new Set(charges.cases.map(c => c.alias));
  const states = new Map(data.coverage.map(r => [r.alias, r.state]));
  if (data.coverage.some(r => !aliases.has(r.alias)) ||
      data.records.some(r => (states.get(r.charge) ?? "unavailable") === "unavailable")) return null;
  const cases = charges.cases.map(c => {
    const refundState = states.get(c.alias) ?? "unavailable";
    const sum = (status: "confirmed" | "pending") => refundState === "unavailable" ? null :
      data.records.reduce((n, r) => r.charge === c.alias && r.status === status ? n + r.amount : n, 0);
    return { ...c, refundState, observedConfirmedMinor: sum("confirmed"), observedPendingMinor: sum("pending") };
  });
  return snapshot.safeParse({ ...charges, basis: "disjoint_confirmed_and_pending_refunds", cases }).data;
}

const response = charges.extend({ note: z.string().max(64).optional() });
const failure = z.enum(["timeout", "access_denied", "rate_limited", "not_found", "unavailable", "malformed", "scope_mismatch"]);
const evidence = z.discriminatedUnion("state", [
  charges.extend({ refunds: observations, scope: policy, state: z.literal("observed") }),
  z.strictObject({ source: z.literal(path), scope: policy, state: failure, failedAt: z.enum(["ledger", "refunds"]) }),
]);
type Scope = z.infer<typeof policy>;
function matches(scope: Scope, supplied: Scope) {
  return (Object.keys(scope) as (keyof Scope)[]).every(k => scope[k] === supplied[k]);
}

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal): Promise<z.infer<typeof evidence>> {
  const scope = policy.parse(host);
  if (request.parse(args).currency !== scope.currency) throw Error("Outside permitted projection");
  const query = { scopeAlias: scope.scopeAlias, currency: scope.currency };
  const result = await observe(reader, signal, response, path, query);
  const binding = { scope, source: path } as const;
  if (result.state !== "observed") return { ...binding, failedAt: "ledger", state: result.state };
  if (!matches(scope, result.value.snapshot)) return { ...binding, failedAt: "ledger", state: "scope_mismatch" };
  const observed = await observe(reader, signal, observations, refunds, query);
  if (observed.state !== "observed") return { ...binding, failedAt: "refunds", state: observed.state };
  if (!matches(scope, observed.value)) return { ...binding, failedAt: "refunds", state: "scope_mismatch" };
  if (!join(result.value.snapshot, observed.value)) return { ...binding, failedAt: "refunds", state: "malformed" };
  return { ...binding, state: "observed", snapshot: result.value.snapshot, refunds: observed.value };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const p = policy.safeParse(host), q = request.safeParse(args), e = evidence.safeParse(raw);
  if (!p.success || !q.success || !e.success || q.data.currency !== p.data.currency || !matches(p.data, e.data.scope)) return null;
  const prefix = "Comparable refunds only: ";
  if (e.data.state !== "observed") return { answer: prefix + "unknown (" + e.data.state + ")", reason: e.data.state, failedAt: e.data.failedAt };
  if (!matches(p.data, e.data.snapshot) || !matches(p.data, e.data.refunds)) return null;
  const input = join(e.data.snapshot, e.data.refunds);
  if (!input) return null;
  const report = assessRefundReviewSnapshot(input);
  const f = report.kind === "not_scored" ? report.findings : report.envelope.findings;
  const c = f.counts;
  const answer = prefix + f.selectionState + " " + f.currency + " minor units, confirmed " +
    (f.observedComparableConfirmedMinor ?? "unknown") + " vs expected " + (f.comparableExpectedMinor ?? "unknown") +
    ", pending " + (f.observedComparablePendingMinor ?? "unknown") + ", below " + c.below +
    ", above " + c.above + ", incomplete " + c.incomplete + ", inconsistent " + c.inconsistent;
  return { answer, findings: f };
}
