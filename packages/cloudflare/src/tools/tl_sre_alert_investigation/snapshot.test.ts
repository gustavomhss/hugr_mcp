import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import {
  TOOL, AlertNotificationAssociationInput, AlertNotificationAssociationFindings, assessAlertNotificationAssociation,
} from "./snapshot.js";

type Input = z.infer<typeof AlertNotificationAssociationInput>;
type Findings = z.infer<typeof AlertNotificationAssociationFindings>;
const now = () => new Date("2026-01-01T00:00:00Z");
const known = (alias: string) => ({ state: "known" as const, alias });
const context = () => ({
  scopeAlias: "scope", capturedAt: 1000, basis: "supplied_alert_notification_associations" as const,
  policyAlias: "focus", window: { startAt: 900, endAt: 1000 },
  policy: { state: "complete" as const,
    observation: { outcome: "found" as const, returnedAlias: "focus", enabled: false, alertTypeAlias: "type_a" } },
});
const base = (): Input => ({
  ...context(),
  notifications: { state: "complete", records: [
    { alias: "f", policyRef: { state: "none" }, alertTypeAlias: null, sentAt: null },
    { alias: "d", policyRef: { state: "unknown" }, alertTypeAlias: "type_b", sentAt: 1100 },
    { alias: "b", policyRef: known("other"), alertTypeAlias: "type_a", sentAt: 950 },
    { alias: "e", policyRef: known("focus"), alertTypeAlias: "type_b", sentAt: null },
    { alias: "a", policyRef: known("focus"), alertTypeAlias: "type_a", sentAt: 900 },
    { alias: "c", policyRef: { state: "unknown" }, alertTypeAlias: "type_a", sentAt: 950 },
  ] },
  logpush: { state: "partial", records: [
    { alias: "z", enabled: null, errorPresent: null, lastCompleteAt: null },
    { alias: "x", enabled: true, errorPresent: false, lastCompleteAt: 950 },
    { alias: "y", enabled: false, errorPresent: true, lastCompleteAt: 1100 },
  ] },
});
// Full handwritten oracle. Same-type rows b/c do not gain a focal-policy identity.
// The future row d is excluded by its known time even with an unknown reference.
const expected = (): Findings => ({
  ...context(),
  notifications: { state: "complete", records: [
    { alias: "a", policyRef: known("focus"), alertTypeAlias: "type_a", sentAt: 900,
      membership: "focal_policy", windowPosition: "in_window", typeComparison: "same",
      association: "matches", reason: "focal_in_window", sentOffsetSeconds: -100 },
    { alias: "b", policyRef: known("other"), alertTypeAlias: "type_a", sentAt: 950,
      membership: "other_policy", windowPosition: "in_window", typeComparison: "same",
      association: "does_not_match", reason: "other_policy_reference", sentOffsetSeconds: -50 },
    { alias: "c", policyRef: { state: "unknown" }, alertTypeAlias: "type_a", sentAt: 950,
      membership: "unknown", windowPosition: "in_window", typeComparison: "same",
      association: "unknown", reason: "unknown_policy_reference", sentOffsetSeconds: -50 },
    { alias: "d", policyRef: { state: "unknown" }, alertTypeAlias: "type_b", sentAt: 1100,
      membership: "unknown", windowPosition: "after_window", typeComparison: "different",
      association: "does_not_match", reason: "outside_window", sentOffsetSeconds: 100 },
    { alias: "e", policyRef: known("focus"), alertTypeAlias: "type_b", sentAt: null,
      membership: "focal_policy", windowPosition: "unknown", typeComparison: "different",
      association: "unknown", reason: "unknown_sent_at", sentOffsetSeconds: null },
    { alias: "f", policyRef: { state: "none" }, alertTypeAlias: null, sentAt: null,
      membership: "reference_none", windowPosition: "unknown", typeComparison: "unknown",
      association: "does_not_match", reason: "no_policy_reference", sentOffsetSeconds: null },
  ] },
  logpush: { state: "partial", records: [
    { alias: "x", enabled: true, errorPresent: false, lastCompleteAt: 950, lastCompleteOffsetSeconds: -50 },
    { alias: "y", enabled: false, errorPresent: true, lastCompleteAt: 1100, lastCompleteOffsetSeconds: 100 },
    { alias: "z", enabled: null, errorPresent: null, lastCompleteAt: null, lastCompleteOffsetSeconds: null },
  ] },
  policyEvidence: { identity: "matched", enabled: false, alertTypeAlias: "type_a", notificationIndexes: [0, 4] },
  presence: { state: "observed_match", reason: "matching_notifications", matchedIndexes: [0], unresolvedIndexes: [2, 4] },
  counts: { notifications: 6, matches: 1, nonmatches: 3, unknown: 2, determinate: 4,
    logpushJobs: 3, logpushEnabled: 1, logpushDisabled: 1, logpushEnabledUnknown: 1,
    logpushErrorReported: 1, logpushNoErrorReported: 1, logpushErrorUnknown: 1 },
  coverage: { state: "partial", determinateNotificationFraction: 4 / 6 }, associationSharePercent: 25,
});
const single = (): Input => ({
  ...context(),
  notifications: { state: "complete", records: [{ alias: "one", policyRef: known("focus"), alertTypeAlias: "type_a", sentAt: 950 }] },
  logpush: { state: "complete", records: [] },
});
function scored(raw: unknown = base()) {
  const result = assessAlertNotificationAssociation(raw, now);
  if (result.kind !== "validated_candidate") throw Error("Expected a determinate notification association");
  const checked = prepareQualifiedEnvelope(TOOL, result.envelope, AlertNotificationAssociationFindings);
  if (!checked.ok) throw Error(checked.reason);
  expect(checked.envelope).toEqual(result.envelope);
  return checked.envelope;
}
function unscored(raw: unknown) {
  const result = assessAlertNotificationAssociation(raw, now);
  if (result.kind !== "not_scored") throw Error("Expected full unresolved association evidence");
  expect(AlertNotificationAssociationFindings.safeParse(result.findings).success).toBe(true);
  return result;
}
function findings(raw: unknown): Findings {
  const result = assessAlertNotificationAssociation(raw, now);
  return result.kind === "validated_candidate" ? result.envelope.findings : result.findings;
}

describe(TOOL, () => {
  it("matches the full independent scored oracle without inferring policy membership from alert type", () => {
    const e = scored();
    expect(e.findings).toEqual(expected());
    expect(e.decision).toMatchObject({ score: 25, confidence: 4 / 6, counts: expected().counts,
      verdict: "partial_alert_notification_association" });
    expect(e.join.sources).toEqual([
      { source: "supplied_policy_observation", status: "ok", records: 1 },
      { source: "supplied_notification_selection", status: "degraded", records: 6 },
      { source: "supplied_logpush_context", status: "degraded", records: 3 },
    ]);
    expect(e.degraded[0]?.confidence_penalty).toBe(1 - 4 / 6);
    expect(e.impact.affected_resources).toEqual([]);
    expect(e.impact.blast_radius.operational_impact_known).toBe(false);
    expect(e.next_actions).toEqual([]);
    expect(e.memory.persisted).toBe(false);
    expect(e.onset.detected).toBe(false);
    expect(e.generated_at).toBe("2026-01-01T00:00:00.000Z");
  });

  it("preserves the complete handwritten unscored oracle including known policy and independent Logpush observations", () => {
    const input = base();
    input.notifications.records = [
      { alias: "e", policyRef: known("focus"), alertTypeAlias: "type_b", sentAt: null },
      { alias: "c", policyRef: { state: "unknown" }, alertTypeAlias: "type_a", sentAt: 950 },
    ];
    expect(unscored(input)).toEqual({ kind: "not_scored", reason: "insufficient_evidence", findings: {
      ...context(),
      notifications: { state: "complete", records: [
        { alias: "c", policyRef: { state: "unknown" }, alertTypeAlias: "type_a", sentAt: 950,
          membership: "unknown", windowPosition: "in_window", typeComparison: "same",
          association: "unknown", reason: "unknown_policy_reference", sentOffsetSeconds: -50 },
        { alias: "e", policyRef: known("focus"), alertTypeAlias: "type_b", sentAt: null,
          membership: "focal_policy", windowPosition: "unknown", typeComparison: "different",
          association: "unknown", reason: "unknown_sent_at", sentOffsetSeconds: null },
      ] },
      logpush: { state: "partial", records: [
        { alias: "x", enabled: true, errorPresent: false, lastCompleteAt: 950, lastCompleteOffsetSeconds: -50 },
        { alias: "y", enabled: false, errorPresent: true, lastCompleteAt: 1100, lastCompleteOffsetSeconds: 100 },
        { alias: "z", enabled: null, errorPresent: null, lastCompleteAt: null, lastCompleteOffsetSeconds: null },
      ] },
      policyEvidence: { identity: "matched", enabled: false, alertTypeAlias: "type_a", notificationIndexes: [1] },
      presence: { state: "unknown", reason: "unresolved_candidates", matchedIndexes: [], unresolvedIndexes: [0, 1] },
      counts: { notifications: 2, matches: 0, nonmatches: 0, unknown: 2, determinate: 0,
        logpushJobs: 3, logpushEnabled: 1, logpushDisabled: 1, logpushEnabledUnknown: 1,
        logpushErrorReported: 1, logpushNoErrorReported: 1, logpushErrorUnknown: 1 },
      coverage: { state: "partial", determinateNotificationFraction: 0 }, associationSharePercent: null,
    } });
  });

  it.each([
    ["focus", 899, "focal_policy", "before_window", "does_not_match", "outside_window"],
    ["focus", 950, "focal_policy", "in_window", "matches", "focal_in_window"],
    ["focus", 1001, "focal_policy", "after_window", "does_not_match", "outside_window"],
    ["focus", null, "focal_policy", "unknown", "unknown", "unknown_sent_at"],
    ["other", 899, "other_policy", "before_window", "does_not_match", "other_policy_reference"],
    ["other", 950, "other_policy", "in_window", "does_not_match", "other_policy_reference"],
    ["other", 1001, "other_policy", "after_window", "does_not_match", "other_policy_reference"],
    ["other", null, "other_policy", "unknown", "does_not_match", "other_policy_reference"],
    ["none", 899, "reference_none", "before_window", "does_not_match", "no_policy_reference"],
    ["none", 950, "reference_none", "in_window", "does_not_match", "no_policy_reference"],
    ["none", 1001, "reference_none", "after_window", "does_not_match", "no_policy_reference"],
    ["none", null, "reference_none", "unknown", "does_not_match", "no_policy_reference"],
    ["unknown", 899, "unknown", "before_window", "does_not_match", "outside_window"],
    ["unknown", 950, "unknown", "in_window", "unknown", "unknown_policy_reference"],
    ["unknown", 1001, "unknown", "after_window", "does_not_match", "outside_window"],
    ["unknown", null, "unknown", "unknown", "unknown", "unknown_policy_and_time"],
  ] as const)("classifies reference=%s/time=%s without assuming the other component", (ref, sentAt, membership, windowPosition, association, reason) => {
    const s = single();
    s.notifications.records = [{ alias: "one", policyRef: ref === "none" || ref === "unknown" ? { state: ref } : known(ref),
      alertTypeAlias: "type_a", sentAt }];
    const f = findings(s);
    expect(f.notifications.records[0]).toMatchObject({ membership, windowPosition, typeComparison: "same", association, reason });
    expect(f.associationSharePercent).toBe(association === "unknown" ? null : association === "matches" ? 100 : 0);
    expect(f.coverage.determinateNotificationFraction).toBe(association === "unknown" ? 0 : 1);
    expect(f.policyEvidence.notificationIndexes).toEqual(ref === "focus" ? [0] : []);
  });

  it("includes both window endpoints and retains both immediately adjacent excluded rows", () => {
    const s = single();
    s.notifications.records = [900, 1000, 899, 1001].map((sentAt, i) => ({
      alias: "row_" + i, policyRef: known("focus"), alertTypeAlias: "type_a", sentAt,
    }));
    const e = scored(s);
    expect(e.findings.notifications.records.map(r => [r.windowPosition, r.association, r.sentOffsetSeconds])).toEqual([
      ["in_window", "matches", -100], ["in_window", "matches", 0],
      ["before_window", "does_not_match", -101], ["after_window", "does_not_match", 1],
    ]);
    expect(e.decision).toMatchObject({ score: 50, confidence: 1 });
    expect(e.findings.policyEvidence.notificationIndexes).toEqual([0, 1, 2, 3]);
  });

  it("does not use a matching type as a reference or invalidate an explicit reference with a different type", () => {
    const s = single();
    s.notifications.records = [
      { alias: "a", policyRef: known("focus"), alertTypeAlias: "type_b", sentAt: 950 },
      { alias: "b", policyRef: { state: "unknown" }, alertTypeAlias: "type_a", sentAt: 950 },
      { alias: "c", policyRef: known("other"), alertTypeAlias: "type_a", sentAt: 950 },
    ];
    const e = scored(s);
    expect(e.findings.notifications.records.map(r => [r.typeComparison, r.association])).toEqual([
      ["different", "matches"], ["same", "unknown"], ["same", "does_not_match"],
    ]);
    expect(e.decision).toMatchObject({ score: 50, confidence: 2 / 3 });
  });

  it("keeps explicit notification membership independent of absent, unknown, mismatched or unavailable policy lookups", () => {
    const cases: [Input["policy"], Findings["policyEvidence"]["identity"]][] = [
      [{ state: "complete", observation: { outcome: "confirmed_absent" } }, "confirmed_absent"],
      [{ state: "complete", observation: { outcome: "unknown" } }, "unknown"],
      [{ state: "complete", observation: { outcome: "found", returnedAlias: "other", enabled: true, alertTypeAlias: "type_a" } }, "identity_mismatch"],
      [{ state: "unavailable", observation: { outcome: "unknown" } }, "unknown"],
    ];
    for (const [policy, identity] of cases) {
      const e = scored({ ...single(), policy });
      expect(e.findings.policy).toEqual(policy);
      expect(e.findings.policyEvidence).toEqual({ identity, enabled: null, alertTypeAlias: null, notificationIndexes: [0] });
      expect(e.findings.notifications.records[0]).toMatchObject({ association: "matches", typeComparison: "unknown" });
      expect(e.findings.presence.state).toBe("observed_match");
      expect(e.decision).toMatchObject({ score: 100, confidence: 1 });
      expect(e.findings.coverage.state).toBe(identity === "confirmed_absent" ? "complete" : "partial");
    }
  });

  it("preserves disabled and unknown-enabled policy observations without deleting matching notifications", () => {
    for (const enabled of [false, true, null]) {
      const s = single();
      s.policy.observation = { outcome: "found", returnedAlias: "focus", enabled, alertTypeAlias: "type_a" };
      const e = scored(s);
      expect(e.findings.policyEvidence.enabled).toBe(enabled);
      expect(e.decision).toMatchObject({ score: 100, confidence: 1 });
      expect(e.findings.coverage.state).toBe(enabled === null ? "partial" : "complete");
      expect(e.findings.presence.state).toBe("observed_match");
    }
    const s = single();
    s.policy.observation = { outcome: "found", returnedAlias: "focus", enabled: false, alertTypeAlias: null };
    const e = scored(s);
    expect(e.findings.notifications.records[0]).toMatchObject({ typeComparison: "unknown", association: "matches" });
    expect(e.findings.coverage.state).toBe("partial");
  });

  it("uses exact case-sensitive references independently of row aliases and other sources' namespaces", () => {
    const s = single();
    s.notifications.records = [
      { alias: "focus", policyRef: known("Focus"), alertTypeAlias: "type_a", sentAt: 950 },
      { alias: "other", policyRef: known("focus"), alertTypeAlias: "TYPE_A", sentAt: 950 },
    ];
    s.logpush.records = [{ alias: "focus", enabled: false, errorPresent: true, lastCompleteAt: 950 }];
    const e = scored(s);
    expect(e.findings.notifications.records.map(r => [r.membership, r.typeComparison])).toEqual([
      ["other_policy", "same"], ["focal_policy", "different"],
    ]);
    expect(e.findings.policyEvidence.notificationIndexes).toEqual([1]);
    expect(e.decision.score).toBe(50);
  });

  it.each(["complete", "partial", "unavailable"] as const)("keeps empty %s notifications unscored with honest presence and null coverage", state => {
    const s = single();
    s.notifications = { state, records: [] };
    const r = unscored(s);
    expect(r.findings.notifications).toEqual({ state, records: [] });
    expect(r.findings.coverage).toEqual({ state: state === "complete" ? "complete" : "partial", determinateNotificationFraction: null });
    expect(r.findings.associationSharePercent).toBeNull();
    expect(r.findings.counts).toEqual({ notifications: 0, matches: 0, nonmatches: 0, unknown: 0, determinate: 0,
      logpushJobs: 0, logpushEnabled: 0, logpushDisabled: 0, logpushEnabledUnknown: 0,
      logpushErrorReported: 0, logpushNoErrorReported: 0, logpushErrorUnknown: 0 });
    expect(r.findings.presence).toEqual({
      state: state === "complete" ? "no_match_in_supplied_selection" : "unknown",
      reason: state === "complete" ? "complete_selection_without_possible_match" : "incomplete_selection",
      matchedIndexes: [], unresolvedIndexes: [],
    });
  });

  it("keeps confirmed absence as known policy context with a complete empty unscored selection", () => {
    const s = single();
    s.policy.observation = { outcome: "confirmed_absent" };
    s.notifications.records = [];
    const f = unscored(s).findings;
    expect(f.policyEvidence).toEqual({ identity: "confirmed_absent", enabled: null, alertTypeAlias: null, notificationIndexes: [] });
    expect(f.coverage).toEqual({ state: "complete", determinateNotificationFraction: null });
  });

  it.each(["complete", "partial"] as const)("distinguishes a %s source with no match from known per-row nonmatches", state => {
    const s = single();
    s.notifications.state = state;
    s.notifications.records[0]!.policyRef = known("other");
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
    expect(e.findings.presence).toEqual({
      state: state === "complete" ? "no_match_in_supplied_selection" : "unknown",
      reason: state === "complete" ? "complete_selection_without_possible_match" : "incomplete_selection",
      matchedIndexes: [], unresolvedIndexes: [],
    });
  });

  it("requires resolution of compatible unknown rows even for a complete negative selection", () => {
    const s = single();
    s.notifications.records[0]!.policyRef = { state: "unknown" };
    expect(unscored(s).findings.presence).toEqual({ state: "unknown", reason: "unresolved_candidates", matchedIndexes: [], unresolvedIndexes: [0] });
    s.notifications.state = "partial";
    expect(unscored(s).findings.presence).toEqual({ state: "unknown", reason: "incomplete_selection_and_unresolved_candidates", matchedIndexes: [], unresolvedIndexes: [0] });
  });

  it("retains a positive witness with unresolved rows, incomplete selection and unavailable unrelated context", () => {
    const s = single();
    s.notifications.state = "partial";
    s.notifications.records.push({ alias: "two", policyRef: { state: "unknown" }, alertTypeAlias: null, sentAt: null });
    s.policy = { state: "unavailable", observation: { outcome: "unknown" } };
    s.logpush = { state: "unavailable", records: [] };
    const e = scored(s);
    expect(e.findings.presence).toEqual({ state: "observed_match", reason: "matching_notifications", matchedIndexes: [0], unresolvedIndexes: [1] });
    expect(e.decision).toMatchObject({ score: 100, confidence: 1 / 2 });
    expect(e.findings.notifications.records).toHaveLength(2);
    expect(e.join.sources.map(source => source.records)).toEqual([0, 2, 0]);
  });

  it("retains unknown metadata on excluded rows without pretending the row is unresolved", () => {
    const s = single();
    s.notifications.records = [{ alias: "other", policyRef: known("other"), alertTypeAlias: null, sentAt: null }];
    const e = scored(s);
    expect(e.findings.notifications.records[0]).toMatchObject({ association: "does_not_match", reason: "other_policy_reference", sentAt: null, alertTypeAlias: null });
    expect(e.findings.coverage).toEqual({ state: "partial", determinateNotificationFraction: 1 });
    expect(e.findings.presence.state).toBe("no_match_in_supplied_selection");
    expect(e.degraded[0]?.confidence_penalty).toBe(0);
    expect(e.decision.score).toBe(0);
  });

  it("keeps source quality independent of full association coverage", () => {
    for (const field of ["policy", "notifications", "logpush"] as const) {
      const s = single();
      s[field].state = "partial";
      const e = scored(s);
      expect(e.findings.coverage).toEqual({ state: "partial", determinateNotificationFraction: 1 });
      expect(e.degraded[0]?.confidence_penalty).toBe(0);
      expect(e.decision.score).toBe(100);
    }
  });

  it("counts independent Logpush true, false and unknown observations without altering notification results", () => {
    const s = single();
    s.logpush = base().logpush;
    const e = scored(s);
    expect(e.findings.logpush).toEqual(expected().logpush);
    expect(e.findings.counts).toEqual({ notifications: 1, matches: 1, nonmatches: 0, unknown: 0, determinate: 1,
      logpushJobs: 3, logpushEnabled: 1, logpushDisabled: 1, logpushEnabledUnknown: 1,
      logpushErrorReported: 1, logpushNoErrorReported: 1, logpushErrorUnknown: 1 });
    expect(e.decision).toMatchObject({ score: 100, confidence: 1 });
    expect(e.findings.presence.state).toBe("observed_match");
    for (const field of ["enabled", "errorPresent", "lastCompleteAt"] as const) {
      const one = single();
      one.logpush.records = [{ alias: "job", enabled: false, errorPresent: true, lastCompleteAt: 950, [field]: null }];
      expect(scored(one).findings.coverage).toEqual({ state: "partial", determinateNotificationFraction: 1 });
    }
  });

  it("rounds association share to two decimal places while retaining exact fractional coverage", () => {
    const s = single();
    s.notifications.records = [
      { alias: "a", policyRef: known("focus"), alertTypeAlias: "type_a", sentAt: 950 },
      { alias: "b", policyRef: known("other"), alertTypeAlias: "type_a", sentAt: 950 },
      { alias: "c", policyRef: { state: "none" }, alertTypeAlias: "type_a", sentAt: 950 },
      { alias: "d", policyRef: { state: "unknown" }, alertTypeAlias: "type_a", sentAt: 950 },
    ];
    expect(scored(s).decision).toMatchObject({ score: 33.33, confidence: 3 / 4 });
    s.notifications.records.splice(1, 2);
    s.notifications.records.push({ alias: "e", policyRef: known("focus"), alertTypeAlias: "type_a", sentAt: null });
    expect(scored(s).decision).toMatchObject({ score: 100, confidence: 1 / 3 });
  });

  it("preserves signed maximum timestamp offsets without imposing freshness or a capture/window ordering", () => {
    for (const [capturedAt, sentAt, offset] of [[1, 4_102_444_800, 4_102_444_799], [4_102_444_800, 1, -4_102_444_799]] as const) {
      const s = single();
      s.capturedAt = capturedAt;
      s.window = { startAt: sentAt, endAt: sentAt };
      s.notifications.records[0]!.sentAt = sentAt;
      s.logpush.records = [{ alias: "job", enabled: false, errorPresent: true, lastCompleteAt: sentAt }];
      const e = scored(s);
      expect(e.findings.notifications.records[0]!.sentOffsetSeconds).toBe(offset);
      expect(e.findings.logpush.records[0]!.lastCompleteOffsetSeconds).toBe(offset);
      expect(e.findings.coverage.state).toBe("complete");
      expect(e.decision.score).toBe(100);
    }
  });

  it("sorts evidence and witness indexes deterministically without mutation or reporting-clock inference", () => {
    const input = base(), untouched = structuredClone(input);
    const first = scored(input);
    expect(input).toEqual(untouched);
    const reversed = structuredClone(input);
    reversed.notifications.records.reverse();
    reversed.logpush.records.reverse();
    expect(scored(reversed)).toEqual(first);
    const later = assessAlertNotificationAssociation(input, () => new Date("2099-12-31T23:59:59Z"));
    if (later.kind !== "validated_candidate") throw Error("Expected scored observations");
    expect({ ...later.envelope, generated_at: first.generated_at }).toEqual(first);
    expect(input).toEqual(untouched);
  });

  it("rejects duplicate aliases and contradictory unavailable observations", () => {
    const s = base();
    for (const input of [
      { ...s, notifications: { ...s.notifications, records: [s.notifications.records[0], s.notifications.records[0]] } },
      { ...s, logpush: { ...s.logpush, records: [s.logpush.records[0], s.logpush.records[0]] } },
      { ...s, policy: { ...s.policy, state: "unavailable" } },
      { ...s, policy: { state: "unavailable", observation: { outcome: "confirmed_absent" } } },
      { ...s, notifications: { ...s.notifications, state: "unavailable" } },
      { ...s, logpush: { ...s.logpush, state: "unavailable" } },
      { ...s, window: { startAt: 1001, endAt: 1000 } },
    ]) expect(AlertNotificationAssociationInput.safeParse(input).success).toBe(false);
  });

  it("requires every declared field and strict source/reference/lookup variants", () => {
    const s = single();
    const without = (object: object, key: string) => Object.fromEntries(Object.entries(object).filter(([k]) => k !== key));
    for (const key of Object.keys(s)) expect(AlertNotificationAssociationInput.safeParse(without(s, key)).success).toBe(false);
    for (const key of ["state", "records"]) {
      expect(AlertNotificationAssociationInput.safeParse({ ...s, notifications: without(s.notifications, key) }).success).toBe(false);
      expect(AlertNotificationAssociationInput.safeParse({ ...s, logpush: without(s.logpush, key) }).success).toBe(false);
    }
    for (const key of ["alias", "policyRef", "alertTypeAlias", "sentAt"]) {
      expect(AlertNotificationAssociationInput.safeParse({ ...s, notifications: { ...s.notifications, records: [without(s.notifications.records[0]!, key)] } }).success).toBe(false);
    }
    for (const policyRef of [null, undefined, { state: "known" }, { state: "none", alias: "hidden" }, { state: "unknown", alias: "hidden" }, { state: "missing" }]) {
      expect(AlertNotificationAssociationInput.safeParse({ ...s, notifications: { ...s.notifications, records: [{ ...s.notifications.records[0], policyRef }] } }).success).toBe(false);
    }
    for (const observation of [
      { outcome: "found", returnedAlias: "focus", enabled: true }, { outcome: "found", returnedAlias: "focus", alertTypeAlias: "type_a" },
      { outcome: "found", enabled: true, alertTypeAlias: "type_a" }, { outcome: "confirmed_absent", enabled: false },
      { outcome: "unknown", returnedAlias: "focus" }, { outcome: "missing" }, null,
    ]) expect(AlertNotificationAssociationInput.safeParse({ ...s, policy: { ...s.policy, observation } }).success).toBe(false);
    for (const key of ["policy", "notifications", "logpush"] as const) {
      expect(AlertNotificationAssociationInput.safeParse({ ...s, [key]: { ...s[key], state: "missing" } }).success).toBe(false);
    }
    const job = { alias: "job", enabled: true, errorPresent: false, lastCompleteAt: 950 };
    for (const key of Object.keys(job)) {
      expect(AlertNotificationAssociationInput.safeParse({ ...s, logpush: { state: "complete", records: [without(job, key)] } }).success).toBe(false);
    }
  });

  it("rejects undeclared payload, destination and credential fields at every input boundary", () => {
    for (const field of ["raw", "email", "destination_conf", "credential", "message"]) {
      const s = single(), r = s.notifications.records[0]!;
      for (const input of [
        { ...s, [field]: "raw" }, { ...s, window: { ...s.window, [field]: "raw" } },
        { ...s, policy: { ...s.policy, [field]: "raw" } },
        { ...s, policy: { ...s.policy, observation: { ...s.policy.observation, [field]: "raw" } } },
        { ...s, notifications: { ...s.notifications, [field]: "raw" } },
        { ...s, notifications: { ...s.notifications, records: [{ ...r, [field]: "raw" }] } },
        { ...s, notifications: { ...s.notifications, records: [{ ...r, policyRef: { ...r.policyRef, [field]: "raw" } }] } },
        { ...s, logpush: { ...s.logpush, [field]: "raw" } },
        { ...s, logpush: { ...s.logpush, records: [{ alias: "job", enabled: true, errorPresent: false, lastCompleteAt: 950, [field]: "raw" }] } },
      ]) expect(AlertNotificationAssociationInput.safeParse(input).success).toBe(false);
    }
  });

  it("enforces shared alias syntax, epoch-second and collection bounds without coercion", () => {
    const s = single(), r = s.notifications.records[0]!;
    for (const alias of ["", "x".repeat(49), "a.b", "a/b", "a b", "é", undefined]) {
      for (const input of [
        { ...s, scopeAlias: alias }, { ...s, policyAlias: alias },
        { ...s, policy: { state: "complete", observation: { outcome: "found", returnedAlias: alias, enabled: false, alertTypeAlias: "type_a" } } },
        { ...s, policy: { state: "complete", observation: { outcome: "found", returnedAlias: "focus", enabled: false, alertTypeAlias: alias } } },
        { ...s, notifications: { ...s.notifications, records: [{ ...r, alias }] } },
        { ...s, notifications: { ...s.notifications, records: [{ ...r, policyRef: { state: "known", alias } }] } },
        { ...s, notifications: { ...s.notifications, records: [{ ...r, alertTypeAlias: alias }] } },
        { ...s, logpush: { ...s.logpush, records: [{ alias, enabled: false, errorPresent: true, lastCompleteAt: 950 }] } },
      ]) expect(AlertNotificationAssociationInput.safeParse(input).success).toBe(false);
    }
    for (const time of [0, -1, 1.5, 4_102_444_801, 1_700_000_000_000, "950", Infinity, NaN, undefined]) {
      for (const input of [
        { ...s, capturedAt: time }, { ...s, window: { startAt: time, endAt: 1000 } },
        { ...s, window: { startAt: 900, endAt: time } },
        { ...s, notifications: { ...s.notifications, records: [{ ...r, sentAt: time }] } },
        { ...s, logpush: { ...s.logpush, records: [{ alias: "job", enabled: false, errorPresent: true, lastCompleteAt: time }] } },
      ]) expect(AlertNotificationAssociationInput.safeParse(input).success).toBe(false);
    }
    expect(AlertNotificationAssociationInput.safeParse({ ...s, notifications: { ...s.notifications,
      records: Array.from({ length: 13 }, (_, i) => ({ ...r, alias: "row_" + i })) } }).success).toBe(false);
    expect(AlertNotificationAssociationInput.safeParse({ ...s, logpush: { ...s.logpush,
      records: Array.from({ length: 7 }, (_, i) => ({ alias: "job_" + i, enabled: true, errorPresent: false, lastCompleteAt: 950 })) } }).success).toBe(false);
    expect(AlertNotificationAssociationInput.safeParse({ ...s, basis: "provider_verified" }).success).toBe(false);
    expect(AlertNotificationAssociationInput.safeParse({ ...s, capturedAt: null }).success).toBe(false);
  });

  it("rejects fabricated derived findings, unsorted rows and invalid retained source observations", () => {
    const mutations: ((f: Findings) => void)[] = [
      f => { f.notifications.records[0]!.membership = "unknown"; },
      f => { f.notifications.records[0]!.windowPosition = "after_window"; },
      f => { f.notifications.records[0]!.typeComparison = "different"; },
      f => { f.notifications.records[0]!.association = "does_not_match"; },
      f => { f.notifications.records[0]!.reason = "outside_window"; },
      f => { f.notifications.records[0]!.sentOffsetSeconds = 0; },
      f => { f.logpush.records[0]!.lastCompleteOffsetSeconds = 0; },
      f => { f.policyEvidence.identity = "unknown"; },
      f => { f.policyEvidence.enabled = true; },
      f => { f.policyEvidence.alertTypeAlias = "type_b"; },
      f => { f.policyEvidence.notificationIndexes = [0]; },
      f => { f.policyEvidence.notificationIndexes = [4, 0]; },
      f => { f.policyEvidence.notificationIndexes = [0, 0, 4]; },
      f => { f.presence.state = "unknown"; },
      f => { f.presence.reason = "unresolved_candidates"; },
      f => { f.presence.matchedIndexes = [0, 2]; },
      f => { f.presence.unresolvedIndexes = [4]; },
      f => { f.counts.matches = 2; },
      f => { f.counts.nonmatches = 2; },
      f => { f.counts.unknown = 1; },
      f => { f.counts.determinate = 5; },
      f => { f.counts.notifications = 5; },
      f => { f.counts.logpushJobs = 2; },
      f => { f.counts.logpushEnabledUnknown = 0; },
      f => { f.counts.logpushErrorReported = 0; },
      f => { f.coverage.state = "complete"; },
      f => { f.coverage.determinateNotificationFraction = 0.67; },
      f => { f.associationSharePercent = 33.33; },
      f => { f.notifications.records.reverse(); },
      f => { f.logpush.records.reverse(); },
      f => { f.notifications.records[1]!.alias = "a"; },
      f => { f.notifications.state = "unavailable"; },
      f => { f.policy.state = "unavailable"; },
      f => { f.window.startAt = 1001; },
    ];
    for (const mutate of mutations) {
      const f = expected(); mutate(f);
      expect(AlertNotificationAssociationFindings.safeParse(f).success).toBe(false);
    }
    const f = expected();
    for (const forged of [
      { ...f, raw: "hidden" }, { ...f, counts: { ...f.counts, delivered: 1 } },
      { ...f, policyEvidence: { ...f.policyEvidence, health: "ok" } },
      { ...f, presence: { ...f.presence, cause: "quiet" } },
      { ...f, coverage: { ...f.coverage, deliverySuccess: 1 } },
      { ...f, notifications: { ...f.notifications, records: [{ ...f.notifications.records[0], raw: "hidden" }, ...f.notifications.records.slice(1)] } },
    ]) expect(AlertNotificationAssociationFindings.safeParse(forged).success).toBe(false);
  });

  it("bounds complete maximum-cardinality evidence with 48-character aliases below the unchanged byte cap", () => {
    const alias = (prefix: string, index = 0) => (prefix + "_" + String(index).padStart(2, "0")).padEnd(48, "x");
    const dense: Input = {
      scopeAlias: alias("scope"), capturedAt: 4_102_444_800, basis: "supplied_alert_notification_associations",
      policyAlias: alias("policy"), window: { startAt: 1_000_000_000, endAt: 4_102_444_800 },
      policy: { state: "partial", observation: { outcome: "found", returnedAlias: alias("policy"), enabled: false, alertTypeAlias: alias("policy_type") } },
      notifications: { state: "partial", records: Array.from({ length: 12 }, (_, i) => ({
        alias: alias("notification", i), policyRef: known(alias("policy")), alertTypeAlias: alias("notification_type", i), sentAt: 1_000_000_000,
      })) },
      logpush: { state: "partial", records: Array.from({ length: 6 }, (_, i) => ({
        alias: alias("job", i), enabled: false, errorPresent: false, lastCompleteAt: 1_000_000_000,
      })) },
    };
    const wide = structuredClone(dense);
    wide.window.startAt = 4_102_444_799;
    wide.notifications.records.forEach((r, i) => { r.policyRef = known(alias("other_policy", i)); });
    const mixed = structuredClone(dense);
    mixed.notifications.records.forEach((r, i) => { if (i > 0) r.sentAt = null; });
    const unresolved = structuredClone(dense);
    unresolved.notifications.records.forEach(r => { r.sentAt = null; });
    const envelopes = [wide, dense, mixed].map(s => scored(s));
    const unscoredResult = unscored(unresolved);
    const unscoredObject = { protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: unscoredResult.findings };
    const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value), "utf8");
    const measured = {
      maximumNotifications: 12, maximumLogpushJobs: 6, aliasLength: 48, inputBytes: bytes(dense),
      wideCanonicalBytes: bytes(envelopes[0]), denseCanonicalBytes: bytes(envelopes[1]), mixedCanonicalBytes: bytes(envelopes[2]),
      unscoredObjectBytes: bytes(unscoredObject), byteCap: 20_000, noProviderCalls: "source-review-only",
    };
    for (const e of envelopes) {
      expect(e.findings.notifications.records).toHaveLength(12);
      expect(e.findings.logpush.records).toHaveLength(6);
      expect(bytes(e)).toBeLessThanOrEqual(20_000);
      expect(e.findings.notifications.records.every(r => r.alias.length === 48 && r.alertTypeAlias?.length === 48
        && r.policyRef.state === "known" && r.policyRef.alias.length === 48)).toBe(true);
      expect(e.findings.logpush.records.every(r => r.alias.length === 48)).toBe(true);
    }
    expect(envelopes[0]!.findings.counts).toMatchObject({ notifications: 12, nonmatches: 12, determinate: 12 });
    expect(envelopes[1]!.findings.presence.matchedIndexes).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(envelopes[1]!.findings.policyEvidence.notificationIndexes).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(envelopes[2]!.findings.presence.unresolvedIndexes).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(unscoredResult.findings.notifications.records).toHaveLength(12);
    expect(unscoredResult.findings.logpush.records).toHaveLength(6);
    expect(unscoredResult.findings.presence.unresolvedIndexes).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(unscoredResult.findings.policyEvidence.notificationIndexes).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(bytes(unscoredObject)).toBeLessThanOrEqual(20_000);
    process.stdout.write("HUGR_ALERT_NOTIFICATION_ASSOCIATION_BOUND " + JSON.stringify({ tool: TOOL, ...measured }) + "\n");
  });
});
