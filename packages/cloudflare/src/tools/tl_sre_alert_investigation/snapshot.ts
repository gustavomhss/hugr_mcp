// Explicit policy-reference/time-window association evidence only.
// No provider access, alert-delivery success claim, silence inference or incident cause.
import { z } from "zod";
import { compare, pct, snapshotReport, type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
import {
  AlertNotificationAssociationInput, AlertNotificationAssociationFindingsBase, notificationFinding,
  type AlertNotificationAssociationInputValue as Input,
  type AlertNotificationAssociationFindingsValue as Findings,
} from "./snapshot.schemas.js";

export { AlertNotificationAssociationInput };
export const TOOL = "cf_alert_notification_association_snapshot";

function policyUnknown(s: Input): boolean {
  const p = s.policy.observation;
  return p.outcome === "unknown" || (p.outcome === "found"
    && (p.returnedAlias !== s.policyAlias || p.enabled === null || p.alertTypeAlias === null));
}
const notificationUnknown = (r: Input["notifications"]["records"][number]) =>
  r.policyRef.state === "unknown" || r.alertTypeAlias === null || r.sentAt === null;
const logpushUnknown = (r: Input["logpush"]["records"][number]) =>
  r.enabled === null || r.errorPresent === null || r.lastCompleteAt === null;

function classify(s: Input, r: Input["notifications"]["records"][number]): z.infer<typeof notificationFinding> {
  const membership = r.policyRef.state === "known"
    ? r.policyRef.alias === s.policyAlias ? "focal_policy" : "other_policy"
    : r.policyRef.state === "none" ? "reference_none" : "unknown";
  const windowPosition = r.sentAt === null ? "unknown"
    : r.sentAt < s.window.startAt ? "before_window"
    : r.sentAt > s.window.endAt ? "after_window" : "in_window";
  const p = s.policy.observation;
  const typeComparison = p.outcome !== "found" || p.returnedAlias !== s.policyAlias
    || p.alertTypeAlias === null || r.alertTypeAlias === null ? "unknown"
    : p.alertTypeAlias === r.alertTypeAlias ? "same" : "different";
  let association: z.infer<typeof notificationFinding>["association"];
  let reason: z.infer<typeof notificationFinding>["reason"];
  // A known incompatible component resolves AND=false even if the other is unknown.
  if (membership === "other_policy") {
    association = "does_not_match"; reason = "other_policy_reference";
  } else if (membership === "reference_none") {
    association = "does_not_match"; reason = "no_policy_reference";
  } else if (windowPosition === "before_window" || windowPosition === "after_window") {
    association = "does_not_match"; reason = "outside_window";
  } else if (membership === "focal_policy" && windowPosition === "in_window") {
    association = "matches"; reason = "focal_in_window";
  } else {
    association = "unknown";
    reason = membership === "unknown" && windowPosition === "unknown" ? "unknown_policy_and_time"
      : membership === "unknown" ? "unknown_policy_reference" : "unknown_sent_at";
  }
  return { ...r, membership, windowPosition, typeComparison, association, reason,
    sentOffsetSeconds: r.sentAt === null ? null : r.sentAt - s.capturedAt };
}

function derive(s: Input): Findings {
  const notifications = {
    state: s.notifications.state,
    records: [...s.notifications.records].sort((a, b) => compare(a.alias, b.alias)).map(r => classify(s, r)),
  };
  const logpush = {
    state: s.logpush.state,
    records: [...s.logpush.records].sort((a, b) => compare(a.alias, b.alias)).map(r => ({
      ...r, lastCompleteOffsetSeconds: r.lastCompleteAt === null ? null : r.lastCompleteAt - s.capturedAt,
    })),
  };
  const p = s.policy.observation;
  const matchedPolicy = p.outcome === "found" && p.returnedAlias === s.policyAlias;
  const policyEvidence: Findings["policyEvidence"] = {
    identity: p.outcome === "found" ? matchedPolicy ? "matched" : "identity_mismatch" : p.outcome,
    enabled: matchedPolicy ? p.enabled : null,
    alertTypeAlias: matchedPolicy ? p.alertTypeAlias : null,
    notificationIndexes: notifications.records.flatMap((r, i) => r.membership === "focal_policy" ? [i] : []),
  };
  const matchedIndexes = notifications.records.flatMap((r, i) => r.association === "matches" ? [i] : []);
  const unresolvedIndexes = notifications.records.flatMap((r, i) => r.association === "unknown" ? [i] : []);
  let presenceState: Findings["presence"]["state"], presenceReason: Findings["presence"]["reason"];
  if (matchedIndexes.length > 0) {
    presenceState = "observed_match"; presenceReason = "matching_notifications";
  } else if (s.notifications.state === "complete" && unresolvedIndexes.length === 0) {
    presenceState = "no_match_in_supplied_selection"; presenceReason = "complete_selection_without_possible_match";
  } else {
    presenceState = "unknown";
    presenceReason = s.notifications.state !== "complete" && unresolvedIndexes.length > 0
      ? "incomplete_selection_and_unresolved_candidates"
      : s.notifications.state !== "complete" ? "incomplete_selection" : "unresolved_candidates";
  }
  const determinate = notifications.records.length - unresolvedIndexes.length;
  const counts = {
    notifications: notifications.records.length, matches: matchedIndexes.length,
    nonmatches: determinate - matchedIndexes.length, unknown: unresolvedIndexes.length, determinate,
    logpushJobs: logpush.records.length,
    logpushEnabled: logpush.records.filter(r => r.enabled === true).length,
    logpushDisabled: logpush.records.filter(r => r.enabled === false).length,
    logpushEnabledUnknown: logpush.records.filter(r => r.enabled === null).length,
    logpushErrorReported: logpush.records.filter(r => r.errorPresent === true).length,
    logpushNoErrorReported: logpush.records.filter(r => r.errorPresent === false).length,
    logpushErrorUnknown: logpush.records.filter(r => r.errorPresent === null).length,
  };
  const partial = [s.policy.state, s.notifications.state, s.logpush.state].some(state => state !== "complete")
    || policyUnknown(s) || s.notifications.records.some(notificationUnknown) || s.logpush.records.some(logpushUnknown);
  return {
    ...s, notifications, logpush, policyEvidence,
    presence: { state: presenceState, reason: presenceReason, matchedIndexes, unresolvedIndexes },
    counts,
    coverage: { state: partial ? "partial" : "complete",
      determinateNotificationFraction: counts.notifications > 0 ? determinate / counts.notifications : null },
    associationSharePercent: determinate > 0 ? pct(counts.matches, determinate) : null,
  };
}

export const AlertNotificationAssociationFindings = AlertNotificationAssociationFindingsBase.superRefine((f, ctx) => {
  const { notifications, logpush, policyEvidence: _policy, presence: _presence,
    counts: _counts, coverage: _coverage, associationSharePercent: _share, ...base } = f;
  const parsed = AlertNotificationAssociationInput.safeParse({
    ...base,
    notifications: { state: notifications.state, records: notifications.records.map(({
      membership: _membership, windowPosition: _window, typeComparison: _type,
      association: _association, reason: _reason, sentOffsetSeconds: _offset, ...r
    }) => r) },
    logpush: { state: logpush.state, records: logpush.records.map(({ lastCompleteOffsetSeconds: _offset, ...r }) => r) },
  });
  if (!parsed.success) {
    ctx.addIssue({ code: "custom", message: "Findings contain inconsistent supplied observations" });
    return;
  }
  const expected = derive(parsed.data);
  for (const key of ["notifications", "logpush", "policyEvidence", "presence", "counts", "coverage", "associationSharePercent"] as const) {
    if (JSON.stringify(f[key]) !== JSON.stringify(expected[key])) {
      ctx.addIssue({ code: "custom", path: [key], message: "Derived evidence must match retained observations" });
    }
  }
});

export function assessAlertNotificationAssociation(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const s = AlertNotificationAssociationInput.parse(raw);
  const findings = AlertNotificationAssociationFindings.parse(derive(s));
  if (findings.associationSharePercent === null) return { kind: "not_scored", reason: "insufficient_evidence", findings };
  const confidence = findings.coverage.determinateNotificationFraction!;
  const partial = findings.coverage.state === "partial";
  return snapshotReport({
    tool: TOOL,
    scope: { scope: s.scopeAlias, policy: s.policyAlias, captured_at: s.capturedAt,
      window_start: s.window.startAt, window_end: s.window.endAt, source: "supplied notification association evidence" },
    decision: {
      verdict: partial ? "partial_alert_notification_association" : "observed_alert_notification_association",
      headline: findings.counts.matches + " / " + findings.counts.determinate
        + " determinate supplied notification rows explicitly reference the selected policy within the inclusive window.",
      score: findings.associationSharePercent,
      score_semantics: "Explicit focal-policy references within the selected inclusive window / determinate supplied notification rows (%). An association share, not delivery success, failure, alert frequency, risk, service health or incident cause.",
      confidence, counts: findings.counts,
      rationale: [
        "Confidence is determinate associations / all supplied notification rows. A known incompatible reference or outside-window time excludes a row even when the other component is unknown; compatible unresolved rows remain visible.",
        "Only explicit exact policy aliases establish membership. Equal alert types do not identify a policy, and differing types do not erase explicit references. Policy lookup identity, enabled state and Logpush metadata remain separate observations.",
        "An observed match survives incomplete sources. No-match presence requires a complete supplied notification selection with no unresolved candidates and establishes no silence, delivery failure, resolution or account-wide absence.",
      ],
    },
    sources: [
      { source: "supplied_policy_observation", status: s.policy.state === "complete" && !policyUnknown(s) ? "ok" : "degraded",
        records: s.policy.state === "unavailable" ? 0 : 1 },
      { source: "supplied_notification_selection", status: s.notifications.state === "complete"
        && !s.notifications.records.some(notificationUnknown) ? "ok" : "degraded", records: s.notifications.records.length },
      { source: "supplied_logpush_context", status: s.logpush.state === "complete"
        && !s.logpush.records.some(logpushUnknown) ? "ok" : "degraded", records: s.logpush.records.length },
    ],
    degraded: partial ? [{
      source: s.basis, code: "partial_data",
      reason: "Incomplete source selections, unresolved policy identity or unknown metadata remain visible, including excluded notification rows and independent Logpush context.",
      impact: "Only determinate notification associations contribute to the share. Full row determinacy may coexist with incomplete independent context.",
      confidence_penalty: 1 - confidence,
    }] : [],
    affected: [],
    impact: "Supplied association evidence only; no notification delivery outcome, alert suppression, outage, recovery, flapping, threshold breach, Logpush health, escalation need or incident cause is established.",
    skillPath: "packages/cloudflare/src/tools/tl_sre_alert_investigation/MIGRATION.md",
    rules: [
      "Supply one selected policy alias, at most 12 notification rows and 6 Logpush observations. Source completeness covers only the caller-selected evidence, not verified provenance, account inventory or completed provider paging.",
      "Use stable non-sensitive aliases of at most 48 characters. Alias syntax does not certify anonymization. Raw messages, destinations, emails, credentials and original payloads are not accepted as dedicated fields.",
      "The preserved history model lacks a policy reference. Normalize an unavailable explicit relationship as unknown; never substitute an alert type, display name, position or policy lookup result for it.",
      "Use inclusive supplied epoch-second bounds. Signed offsets are observed timestamps minus capturedAt, including future values; no wall-clock filtering, freshness, event ordering or temporal causality is inferred.",
      "Retain every notification, Logpush row, unknown field, source state, policy lookup and witness index, including full unscored findings. Enabled/error flags and completion timestamps are independent context, not throughput or health measurements.",
      "No provider call, notification send, silence lookup, credential access, file read, persistence, executable action, policy edit or remediation is performed.",
    ], findings,
  }, now);
}
