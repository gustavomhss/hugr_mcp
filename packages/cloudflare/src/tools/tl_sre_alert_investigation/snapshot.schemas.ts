// Bounded caller-normalized observations, not live Cloudflare API response schemas.
import { z } from "zod";
import { observationId, epochSeconds, sourceState } from "@hugr-datadog/shared/protocol/snapshot";

const policyObservation = z.discriminatedUnion("outcome", [
  z.strictObject({
    outcome: z.literal("found"), returnedAlias: observationId,
    enabled: z.boolean().nullable(), alertTypeAlias: observationId.nullable(),
  }),
  z.strictObject({ outcome: z.literal("confirmed_absent") }),
  z.strictObject({ outcome: z.literal("unknown") }),
]);
const policyRef = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("known"), alias: observationId }),
  z.strictObject({ state: z.literal("none") }),
  z.strictObject({ state: z.literal("unknown") }),
]);
const notification = z.strictObject({
  alias: observationId, policyRef,
  alertTypeAlias: observationId.nullable(), sentAt: epochSeconds.nullable(),
});
const logpushJob = z.strictObject({
  alias: observationId, enabled: z.boolean().nullable(), errorPresent: z.boolean().nullable(),
  lastCompleteAt: epochSeconds.nullable(),
});
const context = {
  scopeAlias: observationId, capturedAt: epochSeconds,
  basis: z.literal("supplied_alert_notification_associations"),
  policyAlias: observationId,
  window: z.strictObject({ startAt: epochSeconds, endAt: epochSeconds }),
  policy: z.strictObject({ state: sourceState, observation: policyObservation }),
};

export const AlertNotificationAssociationInput = z.strictObject({
  ...context,
  notifications: z.strictObject({ state: sourceState, records: z.array(notification).max(12) }),
  logpush: z.strictObject({ state: sourceState, records: z.array(logpushJob).max(6) }),
}).superRefine((s, ctx) => {
  if (s.window.startAt > s.window.endAt) {
    ctx.addIssue({ code: "custom", path: ["window"], message: "The inclusive window must start no later than it ends" });
  }
  if (s.policy.state === "unavailable" && s.policy.observation.outcome !== "unknown") {
    ctx.addIssue({ code: "custom", path: ["policy", "observation"], message: "Unavailable policy lookup must remain unknown" });
  }
  for (const key of ["notifications", "logpush"] as const) {
    const source = s[key];
    if (source.state === "unavailable" && source.records.length > 0) {
      ctx.addIssue({ code: "custom", path: [key, "records"], message: "An unavailable source must have no supplied rows" });
    }
    if (new Set(source.records.map(r => r.alias)).size !== source.records.length) {
      ctx.addIssue({ code: "custom", path: [key, "records"], message: "Observation aliases must be unique within this source" });
    }
  }
});
export type AlertNotificationAssociationInputValue = z.infer<typeof AlertNotificationAssociationInput>;

const notificationCount = z.number().int().min(0).max(12);
const jobCount = z.number().int().min(0).max(6);
const indexes = z.array(z.number().int().min(0).max(11)).max(12);
const offsetSeconds = z.number().int().min(-4_102_444_799).max(4_102_444_799).nullable();
export const notificationFinding = notification.extend({
  membership: z.enum(["focal_policy", "other_policy", "reference_none", "unknown"]),
  windowPosition: z.enum(["in_window", "before_window", "after_window", "unknown"]),
  typeComparison: z.enum(["same", "different", "unknown"]),
  association: z.enum(["matches", "does_not_match", "unknown"]),
  reason: z.enum([
    "other_policy_reference", "no_policy_reference", "outside_window", "focal_in_window",
    "unknown_policy_reference", "unknown_sent_at", "unknown_policy_and_time",
  ]),
  sentOffsetSeconds: offsetSeconds,
});
export const AlertNotificationAssociationFindingsBase = z.strictObject({
  ...context,
  notifications: z.strictObject({ state: sourceState, records: z.array(notificationFinding).max(12) }),
  logpush: z.strictObject({
    state: sourceState,
    records: z.array(logpushJob.extend({ lastCompleteOffsetSeconds: offsetSeconds })).max(6),
  }),
  policyEvidence: z.strictObject({
    identity: z.enum(["matched", "identity_mismatch", "confirmed_absent", "unknown"]),
    enabled: z.boolean().nullable(), alertTypeAlias: observationId.nullable(), notificationIndexes: indexes,
  }),
  presence: z.strictObject({
    state: z.enum(["observed_match", "no_match_in_supplied_selection", "unknown"]),
    reason: z.enum([
      "matching_notifications", "complete_selection_without_possible_match", "incomplete_selection",
      "unresolved_candidates", "incomplete_selection_and_unresolved_candidates",
    ]),
    matchedIndexes: indexes, unresolvedIndexes: indexes,
  }),
  counts: z.strictObject({
    notifications: notificationCount, matches: notificationCount, nonmatches: notificationCount,
    unknown: notificationCount, determinate: notificationCount,
    logpushJobs: jobCount, logpushEnabled: jobCount, logpushDisabled: jobCount, logpushEnabledUnknown: jobCount,
    logpushErrorReported: jobCount, logpushNoErrorReported: jobCount, logpushErrorUnknown: jobCount,
  }),
  coverage: z.strictObject({
    state: z.enum(["complete", "partial"]),
    determinateNotificationFraction: z.number().min(0).max(1).nullable(),
  }),
  associationSharePercent: z.number().min(0).max(100).nullable(),
});
export type AlertNotificationAssociationFindingsValue = z.infer<typeof AlertNotificationAssociationFindingsBase>;
