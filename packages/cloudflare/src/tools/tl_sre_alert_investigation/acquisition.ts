// The synthetic host supplies a maintenance-only selection, not account-wide history.
// IDs are aliases. A missing reference is unknown even when the type is identical.
import { epochSeconds, observationId } from "@hugr-datadog/shared/protocol/snapshot";
import { observe, type ObservationReader } from "@hugr/kernel/ports";
import { z } from "zod";
import { assessAlertNotificationAssociation } from "./snapshot.js";

export const request = z.strictObject({ policyId: observationId });
export const policy = z.strictObject({
  feed: observationId, policyId: observationId, start: epochSeconds, end: epochSeconds,
}).refine(({ start, end }) => start <= end && end - start <= 86_400);

function scope(host: unknown, args: unknown) {
  const p = policy.safeParse(host), q = request.safeParse(args);
  return p.success && q.success && p.data.policyId === q.data.policyId ? p.data : null;
}

const notice = z.strictObject({
  id: observationId, policyId: observationId.nullable(), sent: epochSeconds.nullable(),
});
const history = z.strictObject({
  feed: observationId, asOf: epochSeconds, type: z.literal("maintenance_event_notification"),
  state: z.enum(["complete", "partial"]), rows: z.array(notice).max(12),
}).refine(({ rows, asOf }) => new Set(rows.map(r => r.id)).size === rows.length &&
  rows.every(r => r.sent === null || (r.sent <= asOf && asOf - r.sent <= 86_400)));
const response = history.safeExtend({ note: z.string().max(100).optional() });
const failure = z.enum(["timeout", "unavailable", "access_denied", "not_found", "rate_limited",
  "malformed", "scope_mismatch"]);
const evidence = z.union([
  z.strictObject({ scope: policy, reason: failure }),
  z.strictObject({ scope: policy, history }),
]);

export async function read(reader: ObservationReader, host: unknown, args: unknown, signal: AbortSignal):
Promise<z.infer<typeof evidence>> {
  const selected = scope(host, args);
  if (!selected) throw Error("Invalid maintenance selection");
  const result = await observe(reader, signal, response, "fixture:maintenance-history",
    { feed: selected.feed, asOf: String(selected.end), limit: "12" });
  if (result.state !== "observed") return { scope: selected, reason: result.state };
  const { note: _note, ...sample } = result.value;
  if (sample.feed !== selected.feed || sample.asOf !== selected.end)
    return { scope: selected, reason: "scope_mismatch" };
  return { scope: selected, history: sample };
}

export function review(host: unknown, args: unknown, raw: unknown) {
  const selected = scope(host, args), parsed = evidence.safeParse(raw);
  if (!selected || !parsed.success) return null;
  const data = parsed.data;
  const { feed, policyId, start, end } = selected;
  if (data.scope.feed !== feed || data.scope.policyId !== policyId ||
      data.scope.start !== start || data.scope.end !== end) return null;
  if ("reason" in data) return { ...data,
    answer: `Maintenance history unavailable (${data.reason}). Delivery unknown.` };
  const sample = data.history;
  if (sample.feed !== feed || sample.asOf !== end) return null;

  const report = assessAlertNotificationAssociation({
    basis: "supplied_alert_notification_associations", capturedAt: end,
    scopeAlias: feed, policyAlias: policyId, window: { startAt: start, endAt: end },
    policy: { state: "unavailable", observation: { outcome: "unknown" } },
    logpush: { state: "unavailable", records: [] },
    notifications: { state: sample.state, records: sample.rows.map(row => ({
      alias: row.id, alertTypeAlias: sample.type, sentAt: row.sent,
      policyRef: row.policyId === null ? { state: "unknown" } : { state: "known", alias: row.policyId },
    })) },
  }, () => new Date(end * 1000));
  const findings = report.kind === "not_scored" ? report.findings : report.envelope.findings;
  const { matches, nonmatches, unknown } = findings.counts;
  const status = findings.presence.state === "observed_match" ? "Policy match observed"
    : findings.presence.state === "no_match_in_supplied_selection" ? "No match in sample" : "Policy match unknown";
  const coverage = sample.state === "complete" ? "Complete" : "Partial";
  const answer = `${coverage} sample, ${matches} matched, ${nonmatches} excluded, ${unknown} unresolved. ${status}. Delivery unknown.`;
  return { scope: selected, notifications: findings.notifications, presence: findings.presence, answer };
}
