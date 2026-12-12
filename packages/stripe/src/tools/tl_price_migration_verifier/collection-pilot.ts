// One local projection per authorized selection. The host attests provenance.
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { observationId } from "../../offline/snapshot-report.js";
import { PriceSnapshotInput as input, assessPriceSnapshot } from "./snapshot.js";

const path = "fixture:stripe/price-items";
export const request = z.strictObject({ scopeAlias: observationId });
const { cutover, asOf, oldPriceId, target } = input.shape;
export const policy = z.strictObject({ ...request.shape, cutover, asOf, oldPriceId, target })
  .refine(s => s.oldPriceId !== s.target.priceId && s.asOf >= s.cutover && s.asOf - s.cutover <= 86400);
// The local export carries two independently ordered tables. A missing
// line has no subtotal evidence and must never become a zero amount.
const item = input.shape.items.element;
const line = z.strictObject({ itemId: observationId, invoice: item.shape.invoice.unwrap() });
const selection = z.strictObject({
  cutover, asOf, oldPriceId, target,
  items: z.array(item.omit({ invoice: true })).min(1).max(24),
  invoices: z.strictObject({ scopeAlias: observationId, asOf, lines: z.array(line).max(24) }),
}).refine(s => {
  const selected = new Set(s.items.map(row => row.id));
  const { lines } = s.invoices;
  return selected.size === s.items.length && new Set(lines.map(row => row.itemId)).size === lines.length
    && lines.every(row => selected.has(row.itemId) && row.invoice.createdAt <= s.asOf && row.invoice.periodStart <= s.asOf);
});
const projection = z.strictObject({
  scopeAlias: observationId, selectionState: z.enum(["complete", "partial"]), snapshot: selection,
});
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
  return value.scopeAlias === scope.scopeAlias && s.invoices.scopeAlias === scope.scopeAlias &&
    s.invoices.asOf === scope.asOf && s.cutover === scope.cutover && s.asOf === scope.asOf &&
    s.oldPriceId === scope.oldPriceId && s.target.priceId === scope.target.priceId &&
    s.target.currency === scope.target.currency && s.target.unitAmountMinor === scope.target.unitAmountMinor;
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
  const prefix = "Selected items and eligible lines only. ";
  if (result.state !== "observed") return { answer: prefix + `unavailable (${result.state})`, reason: result.state };
  if (!matches(scope, result.value)) return null;
  const { invoices, items, ...context } = result.value.snapshot;
  const byItem = new Map(invoices.lines.map(row => [row.itemId, row.invoice]));
  const report = assessPriceSnapshot({
    ...context, items: items.map(row => ({ ...row, invoice: byItem.get(row.id) ?? null })),
  });
  const findings = report.kind === "not_scored" ? report.findings : report.envelope.findings;
  const { counts } = findings;
  const { selected, migrated, assessable, invoiceMatches, invoiceComparable } = counts;
  const share = assessable ? `${migrated}/${assessable} migrated` : "migration share unknown";
  const lines = invoiceComparable ? `${invoiceMatches}/${invoiceComparable} subtotals match` : "no comparable subtotals";
  const answer = prefix + `${result.value.selectionState} selection, ${share}, ${selected - assessable} excluded, ${lines}`;
  return { answer, findings };
}
