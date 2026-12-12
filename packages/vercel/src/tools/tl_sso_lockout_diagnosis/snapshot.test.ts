import { describe, it, expect } from "vitest";
import { z } from "zod";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { TOOL, SsoAccessEvidenceInput, SsoAccessEvidenceFindings, assessSsoAccessEvidence } from "./snapshot.js";

type Input = z.infer<typeof SsoAccessEvidenceInput>;
type Findings = z.infer<typeof SsoAccessEvidenceFindings>;
const now = () => new Date("2026-01-01T00:00:00Z");
const base = (): Input => ({
  scopeAlias: "example", capturedAt: 1000, basis: "supplied_sso_access_evidence",
  selections: { state: "complete", userAliases: ["f", "e", "d", "c", "b", "a"] },
  team: { requestedAlias: "team_a", outcome: "found", returnedAlias: "team_a", samlEnforced: true, connectionStatus: "active" },
  memberships: { state: "complete", records: [
    { requestedAlias: "z", outcome: "found", returnedAlias: "z", confirmed: true, roleAlias: null, joinedAt: 1100 },
    { requestedAlias: "e", outcome: "found", returnedAlias: "e", confirmed: null, roleAlias: "reader", joinedAt: 100 },
    { requestedAlias: "d", outcome: "found", returnedAlias: "wrong_d", confirmed: true, roleAlias: "reader", joinedAt: 100 },
    { requestedAlias: "c", outcome: "confirmed_absent", returnedAlias: null, confirmed: null, roleAlias: null, joinedAt: null },
    { requestedAlias: "b", outcome: "found", returnedAlias: "b", confirmed: false, roleAlias: "reader", joinedAt: 100 },
    { requestedAlias: "a", outcome: "found", returnedAlias: "a", confirmed: true, roleAlias: "reader", joinedAt: 100 },
  ] },
  invitations: { state: "complete", records: [
    { requestedAlias: "z", outcome: "found", returnedAlias: "z", status: "other", roleAlias: "reader", createdAt: 900 },
    { requestedAlias: "e", outcome: "unknown", returnedAlias: null, status: "unknown", roleAlias: null, createdAt: null },
    { requestedAlias: "d", outcome: "found", returnedAlias: "d", status: "expired", roleAlias: "reader", createdAt: 900 },
    { requestedAlias: "c", outcome: "confirmed_absent", returnedAlias: null, status: "unknown", roleAlias: null, createdAt: null },
    { requestedAlias: "b", outcome: "found", returnedAlias: "b", status: "accepted", roleAlias: "reader", createdAt: 900 },
    { requestedAlias: "a", outcome: "found", returnedAlias: "a", status: "pending", roleAlias: "reader", createdAt: 900 },
  ] },
});
const expectedCounts = {
  selected: 6, confirmed: 1, notConfirmed: 2, unknown: 3, determinate: 3,
  memberships: 6, usedMemberships: 5, unusedMemberships: 1,
  invitations: 6, usedInvitations: 5, unusedInvitations: 1,
};
const expected = (): Findings => ({
  scopeAlias: "example", capturedAt: 1000, basis: "supplied_sso_access_evidence",
  selections: { state: "complete", userAliases: ["a", "b", "c", "d", "e", "f"] },
  team: { requestedAlias: "team_a", outcome: "found", returnedAlias: "team_a", samlEnforced: true, connectionStatus: "active", identityResolution: "identity_matched", configurationState: "enforced_active_connection" },
  memberships: { state: "complete", records: [
    { requestedAlias: "a", outcome: "found", returnedAlias: "a", confirmed: true, roleAlias: "reader", joinedAt: 100, selectionIndex: 0, joinedOffsetSeconds: -900 },
    { requestedAlias: "b", outcome: "found", returnedAlias: "b", confirmed: false, roleAlias: "reader", joinedAt: 100, selectionIndex: 1, joinedOffsetSeconds: -900 },
    { requestedAlias: "c", outcome: "confirmed_absent", returnedAlias: null, confirmed: null, roleAlias: null, joinedAt: null, selectionIndex: 2, joinedOffsetSeconds: null },
    { requestedAlias: "d", outcome: "found", returnedAlias: "wrong_d", confirmed: true, roleAlias: "reader", joinedAt: 100, selectionIndex: 3, joinedOffsetSeconds: -900 },
    { requestedAlias: "e", outcome: "found", returnedAlias: "e", confirmed: null, roleAlias: "reader", joinedAt: 100, selectionIndex: 4, joinedOffsetSeconds: -900 },
    { requestedAlias: "z", outcome: "found", returnedAlias: "z", confirmed: true, roleAlias: null, joinedAt: 1100, selectionIndex: null, joinedOffsetSeconds: 100 },
  ] },
  invitations: { state: "complete", records: [
    { requestedAlias: "a", outcome: "found", returnedAlias: "a", status: "pending", roleAlias: "reader", createdAt: 900, selectionIndex: 0, createdOffsetSeconds: -100 },
    { requestedAlias: "b", outcome: "found", returnedAlias: "b", status: "accepted", roleAlias: "reader", createdAt: 900, selectionIndex: 1, createdOffsetSeconds: -100 },
    { requestedAlias: "c", outcome: "confirmed_absent", returnedAlias: null, status: "unknown", roleAlias: null, createdAt: null, selectionIndex: 2, createdOffsetSeconds: null },
    { requestedAlias: "d", outcome: "found", returnedAlias: "d", status: "expired", roleAlias: "reader", createdAt: 900, selectionIndex: 3, createdOffsetSeconds: -100 },
    { requestedAlias: "e", outcome: "unknown", returnedAlias: null, status: "unknown", roleAlias: null, createdAt: null, selectionIndex: 4, createdOffsetSeconds: null },
    { requestedAlias: "z", outcome: "found", returnedAlias: "z", status: "other", roleAlias: "reader", createdAt: 900, selectionIndex: null, createdOffsetSeconds: -100 },
  ] },
  users: [
    { userAlias: "a", membershipIndex: 0, membershipResolution: "identity_matched", invitationIndex: 0, invitationResolution: "identity_matched", confirmation: "confirmed", confirmationReason: "confirmed_member", invitationObservation: "pending" },
    { userAlias: "b", membershipIndex: 1, membershipResolution: "identity_matched", invitationIndex: 1, invitationResolution: "identity_matched", confirmation: "not_confirmed", confirmationReason: "unconfirmed_member", invitationObservation: "accepted" },
    { userAlias: "c", membershipIndex: 2, membershipResolution: "confirmed_absent", invitationIndex: 2, invitationResolution: "confirmed_absent", confirmation: "not_confirmed", confirmationReason: "confirmed_membership_absence", invitationObservation: "absent" },
    { userAlias: "d", membershipIndex: 3, membershipResolution: "identity_mismatch", invitationIndex: 3, invitationResolution: "identity_matched", confirmation: "unknown", confirmationReason: "unresolved_membership", invitationObservation: "expired" },
    { userAlias: "e", membershipIndex: 4, membershipResolution: "identity_matched", invitationIndex: 4, invitationResolution: "lookup_unknown", confirmation: "unknown", confirmationReason: "unknown_confirmation", invitationObservation: "unresolved" },
    { userAlias: "f", membershipIndex: null, membershipResolution: "lookup_not_supplied", invitationIndex: null, invitationResolution: "lookup_not_supplied", confirmation: "unknown", confirmationReason: "unresolved_membership", invitationObservation: "unresolved" },
  ],
  counts: { ...expectedCounts }, coverage: { state: "partial", confirmationFraction: 0.5 }, unconfirmedMembershipSharePercent: 66.67,
});
const known = (): Input => ({
  ...base(), selections: { state: "complete", userAliases: ["a"] },
  memberships: { state: "complete", records: [{ requestedAlias: "a", outcome: "found", returnedAlias: "a", confirmed: true, roleAlias: "reader", joinedAt: 100 }] },
  invitations: { state: "complete", records: [{ requestedAlias: "a", outcome: "confirmed_absent", returnedAlias: null, status: "unknown", roleAlias: null, createdAt: null }] },
});
function scored(raw: unknown = base()) {
  const result = assessSsoAccessEvidence(raw, now);
  if (result.kind !== "validated_candidate") throw Error("Expected determinate membership confirmation");
  const prepared = prepareQualifiedEnvelope(TOOL, result.envelope, SsoAccessEvidenceFindings);
  if (!prepared.ok) throw Error(prepared.reason);
  return result.envelope;
}
function unscored(raw: unknown) {
  const result = assessSsoAccessEvidence(raw, now);
  if (result.kind !== "not_scored") throw Error("Expected insufficient confirmation evidence");
  expect(SsoAccessEvidenceFindings.safeParse(result.findings).success).toBe(true);
  return result;
}

describe(TOOL, () => {
  it("preserves full handwritten identity, confirmation, invitation and SAML evidence", () => {
    const e = scored();
    expect(e.findings).toEqual(expected());
    expect(e.decision).toMatchObject({ score: 66.67, confidence: 0.5, counts: expectedCounts, verdict: "partial_sso_access_evidence" });
    expect(e.join.sources).toEqual([
      { source: "supplied_user_selection", status: "degraded", records: 6 },
      { source: "supplied_team_lookup", status: "ok", records: 1 },
      { source: "supplied_membership_lookups", status: "degraded", records: 6 },
      { source: "supplied_invitation_lookups", status: "degraded", records: 6 },
    ]);
    expect(e.next_actions).toEqual([]);
    expect(e.impact.affected_resources).toEqual([]);
    expect(e.impact.blast_radius.operational_impact_known).toBe(false);
    expect(e.memory.persisted).toBe(false);
    expect(e.onset.detected).toBe(false);
  });

  it("keeps complete unscored findings with unused rows, identity mismatches and independent invitations", () => {
    const input = base();
    input.memberships.records = input.memberships.records.map(r => r.requestedAlias === "a" || r.requestedAlias === "b"
      ? { ...r, confirmed: null } : r.requestedAlias === "c" ? { ...r, outcome: "unknown" } : r);
    const f = expected();
    f.memberships.records[0]!.confirmed = null; f.memberships.records[1]!.confirmed = null; f.memberships.records[2]!.outcome = "unknown";
    f.users[0] = { ...f.users[0]!, confirmation: "unknown", confirmationReason: "unknown_confirmation" };
    f.users[1] = { ...f.users[1]!, confirmation: "unknown", confirmationReason: "unknown_confirmation" };
    f.users[2] = { ...f.users[2]!, membershipResolution: "lookup_unknown", confirmation: "unknown", confirmationReason: "unresolved_membership" };
    f.counts = { ...expectedCounts, confirmed: 0, notConfirmed: 0, unknown: 6, determinate: 0 };
    f.coverage = { state: "partial", confirmationFraction: 0 }; f.unconfirmedMembershipSharePercent = null;
    expect(unscored(input)).toEqual({ kind: "not_scored", reason: "insufficient_evidence", findings: f });
  });

  it.each([true, false] as const)("scores the supplied confirmation flag %s without inferring authentication", confirmed => {
    const input = known(); input.memberships.records[0]!.confirmed = confirmed;
    const e = scored(input);
    expect(e.decision).toMatchObject({ score: confirmed ? 0 : 100, confidence: 1, verdict: confirmed ? "observed_confirmed_memberships" : "observed_membership_confirmation_gaps" });
    expect(e.findings.coverage).toEqual({ state: "complete", confirmationFraction: 1 });
    expect(e.findings.users[0]).toMatchObject({ confirmation: confirmed ? "confirmed" : "not_confirmed", confirmationReason: confirmed ? "confirmed_member" : "unconfirmed_member" });
  });

  it("explicitly confirmed membership absence is a known confirmation gap", () => {
    const input = known();
    input.memberships.records[0] = { requestedAlias: "a", outcome: "confirmed_absent", returnedAlias: null, confirmed: null, roleAlias: null, joinedAt: null };
    const e = scored(input);
    expect(e.decision).toMatchObject({ score: 100, confidence: 1 });
    expect(e.findings.users[0]).toMatchObject({ confirmation: "not_confirmed", confirmationReason: "confirmed_membership_absence", membershipResolution: "confirmed_absent" });
    expect(e.findings.coverage.state).toBe("complete");
  });

  it.each(["complete", "partial", "unavailable"] as const)("missing membership in %s never becomes absent", state => {
    const input = known(); input.memberships = { state, records: [] };
    const f = unscored(input).findings;
    expect(f.users[0]).toMatchObject({ membershipIndex: null, membershipResolution: state === "unavailable" ? "source_unavailable" : "lookup_not_supplied", confirmation: "unknown", confirmationReason: "unresolved_membership" });
    expect(f.counts).toMatchObject({ confirmed: 0, notConfirmed: 0, unknown: 1, determinate: 0 });
    expect(f.coverage).toEqual({ state: "partial", confirmationFraction: 0 });
  });

  it.each(["complete", "partial", "unavailable"] as const)("missing invitation in %s remains independent of the membership score", state => {
    const input = known(); input.invitations = { state, records: [] };
    const e = scored(input);
    expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
    expect(e.findings.users[0]).toMatchObject({ invitationIndex: null, invitationResolution: state === "unavailable" ? "source_unavailable" : "lookup_not_supplied", invitationObservation: "unresolved", confirmation: "confirmed" });
    expect(e.findings.coverage.state).toBe("partial");
  });

  it("requires the requested key and returned identity for both lookup sources", () => {
    const input = known();
    input.memberships.records[0]!.returnedAlias = "wrong";
    input.invitations.records[0] = { requestedAlias: "a", outcome: "found", returnedAlias: "wrong", status: "accepted", roleAlias: "reader", createdAt: 100 };
    const f = unscored(input).findings;
    expect(f.users[0]).toMatchObject({ membershipIndex: 0, membershipResolution: "identity_mismatch", confirmation: "unknown", invitationIndex: 0, invitationResolution: "identity_mismatch", invitationObservation: "unresolved" });
    expect(f.memberships.records[0]!.selectionIndex).toBe(0); expect(f.invitations.records[0]!.selectionIndex).toBe(0);
    input.memberships.records[0] = { ...input.memberships.records[0]!, requestedAlias: "different", returnedAlias: "a" };
    input.invitations.records[0] = { ...input.invitations.records[0]!, requestedAlias: "different", returnedAlias: "a" };
    const g = unscored(input).findings;
    expect(g.users[0]).toMatchObject({ membershipIndex: null, membershipResolution: "lookup_not_supplied", invitationIndex: null, invitationResolution: "lookup_not_supplied" });
    expect(g.memberships.records[0]!.selectionIndex).toBeNull(); expect(g.invitations.records[0]!.selectionIndex).toBeNull();
    expect(g.counts).toMatchObject({ usedMemberships: 0, unusedMemberships: 1, usedInvitations: 0, unusedInvitations: 1 });
  });

  it("accepted invitations and active SAML never supply missing membership confirmation", () => {
    const input = known(); input.memberships.records[0]!.confirmed = null;
    input.invitations.records[0] = { requestedAlias: "a", outcome: "found", returnedAlias: "a", status: "accepted", roleAlias: "admin", createdAt: 100 };
    const f = unscored(input).findings;
    expect(f.users[0]).toMatchObject({ confirmation: "unknown", confirmationReason: "unknown_confirmation", invitationObservation: "accepted" });
    expect(f.team.configurationState).toBe("enforced_active_connection");
    expect(f.invitations.records[0]!.roleAlias).toBe("admin");
  });

  it.each(["pending", "accepted", "revoked", "expired", "other", "unknown"] as const)("keeps invitation status %s without changing confirmation", status => {
    const input = known();
    input.invitations.records[0] = { requestedAlias: "a", outcome: "found", returnedAlias: "a", status, roleAlias: "reader", createdAt: 900 };
    const e = scored(input);
    expect(e.findings.users[0]).toMatchObject({ invitationObservation: status, confirmation: "confirmed" });
    expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
    expect(e.findings.coverage.state).toBe(status === "unknown" ? "partial" : "complete");
  });

  it("keeps unavailable SAML enforcement unknown and interprets known false independently", () => {
    const input = known(); input.team.samlEnforced = null; input.team.connectionStatus = "unknown";
    let e = scored(input);
    expect(e.findings.team).toMatchObject({ samlEnforced: null, connectionStatus: "unknown", configurationState: "enforcement_unknown" });
    expect(e.findings.coverage.state).toBe("partial");
    input.team.samlEnforced = false;
    e = scored(input);
    expect(e.findings.team.configurationState).toBe("not_enforced");
    expect(e.findings.coverage.state).toBe("partial");
    expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
  });

  it.each(["active", "inactive", "pending", "none", "other", "unknown"] as const)("keeps connection state %s under explicit enforcement", connectionStatus => {
    const input = known(); input.team.connectionStatus = connectionStatus;
    const e = scored(input);
    expect(e.findings.team.configurationState).toBe(connectionStatus === "active" ? "enforced_active_connection"
      : connectionStatus === "unknown" ? "enforced_connection_unknown" : "enforced_other_connection");
    expect(e.findings.coverage.state).toBe(connectionStatus === "unknown" ? "partial" : "complete");
    expect(e.decision.score).toBe(0);
  });

  it("checks team identity before configuration while preserving independent member evidence", () => {
    const input = known(); input.team.returnedAlias = "wrong_team";
    let e = scored(input);
    expect(e.findings.team).toMatchObject({ identityResolution: "identity_mismatch", configurationState: "unresolved_team", samlEnforced: true, connectionStatus: "active" });
    expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
    for (const outcome of ["confirmed_absent", "unknown"] as const) {
      input.team = { requestedAlias: "team_a", outcome, returnedAlias: null, samlEnforced: null, connectionStatus: "unknown" };
      e = scored(input);
      expect(e.findings.team).toMatchObject({ identityResolution: outcome === "unknown" ? "lookup_unknown" : "confirmed_absent", configurationState: "unresolved_team" });
      expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
      expect(e.findings.coverage.state).toBe(outcome === "confirmed_absent" ? "complete" : "partial");
    }
  });

  it("degrades unknown and future independent metadata even on unused observations", () => {
    const input = known();
    const cases: Input[] = [
      { ...input, selections: { ...input.selections, state: "partial" } },
      { ...input, memberships: { ...input.memberships, state: "partial" } },
      { ...input, invitations: { ...input.invitations, state: "partial" } },
      { ...input, memberships: { ...input.memberships, records: [...input.memberships.records, { requestedAlias: "unused", outcome: "found", returnedAlias: "unused", confirmed: true, roleAlias: null, joinedAt: 1100 }] } },
      { ...input, invitations: { ...input.invitations, records: [...input.invitations.records, { requestedAlias: "unused", outcome: "found", returnedAlias: "unused", status: "pending", roleAlias: "reader", createdAt: 1100 }] } },
      { ...input, invitations: { ...input.invitations, records: [...input.invitations.records, { requestedAlias: "unused", outcome: "unknown", returnedAlias: null, status: "unknown", roleAlias: null, createdAt: null }] } },
    ];
    for (const changed of cases) {
      const e = scored(changed);
      expect(e.findings.coverage).toEqual({ state: "partial", confirmationFraction: 1 });
      expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
      expect(e.degraded[0]!.confidence_penalty).toBe(0);
    }
    expect(scored(cases[3]).findings.memberships.records[1]).toMatchObject({ selectionIndex: null, joinedOffsetSeconds: 100 });
    expect(scored(cases[4]).findings.invitations.records[1]).toMatchObject({ selectionIndex: null, createdOffsetSeconds: 100 });
  });

  it("keeps zero offsets and known missing membership distinct from time or invitation evidence", () => {
    const input = known(); input.memberships.records[0]!.joinedAt = 1000;
    input.invitations.records[0] = { requestedAlias: "a", outcome: "found", returnedAlias: "a", status: "pending", roleAlias: "reader", createdAt: 1000 };
    const e = scored(input);
    expect(e.findings.memberships.records[0]!.joinedOffsetSeconds).toBe(0);
    expect(e.findings.invitations.records[0]!.createdOffsetSeconds).toBe(0);
    expect(e.findings.coverage.state).toBe("complete");
  });

  it("keeps empty complete selection and unavailable selection unscored with all independent lookups", () => {
    const input = known(); input.selections.userAliases = [];
    const complete = unscored(input).findings;
    expect(complete.counts).toMatchObject({ selected: 0, determinate: 0, memberships: 1, invitations: 1, usedMemberships: 0, unusedMemberships: 1, usedInvitations: 0, unusedInvitations: 1 });
    expect(complete.coverage).toEqual({ state: "complete", confirmationFraction: null });
    input.selections.state = "unavailable";
    const unavailable = unscored(input).findings;
    expect(unavailable.coverage).toEqual({ state: "partial", confirmationFraction: null });
    expect(unavailable.memberships.records).toEqual(complete.memberships.records);
    expect(unavailable.invitations.records).toEqual(complete.invitations.records);
  });

  it("rejects unknown keys, ambiguous normalization, duplicates and cardinality/time bounds", () => {
    const input = known();
    const invalid: unknown[] = [
      { ...input, extra: true }, { ...input, scopeAlias: "email@example.com" }, { ...input, scopeAlias: "a".repeat(49) },
      { ...input, scopeAlias: "a\n" }, { ...input, scopeAlias: "é" }, { ...input, scopeAlias: "" },
      { ...input, capturedAt: 0 }, { ...input, capturedAt: 4_102_444_801 }, { ...input, capturedAt: 1.5 },
      { ...input, basis: "live_sso" }, { ...input, team: { ...input.team, extra: true } },
      { ...input, team: { ...input.team, returnedAlias: null } },
      { ...input, team: { ...input.team, outcome: "confirmed_absent" } },
      { ...input, team: { ...input.team, samlEnforced: "false" } },
      { ...input, selections: { state: "complete", userAliases: ["a", "a"] } },
      { ...input, selections: { state: "complete", userAliases: Array.from({ length: 7 }, (_, i) => "u" + i) } },
      { ...input, selections: { state: "unavailable", userAliases: ["a"] } },
      { ...input, memberships: { state: "unavailable", records: input.memberships.records } },
      { ...input, invitations: { state: "unavailable", records: input.invitations.records } },
      { ...input, memberships: { state: "complete", records: [input.memberships.records[0], input.memberships.records[0]] } },
      { ...input, invitations: { state: "complete", records: [input.invitations.records[0], input.invitations.records[0]] } },
      { ...input, memberships: { state: "complete", records: Array.from({ length: 7 }, (_, i) => ({ ...input.memberships.records[0], requestedAlias: "u" + i })) } },
      { ...input, invitations: { state: "complete", records: Array.from({ length: 7 }, (_, i) => ({ ...input.invitations.records[0], requestedAlias: "u" + i })) } },
      { ...input, memberships: { state: "complete", records: [{ ...input.memberships.records[0], outcome: "unknown" }] } },
      { ...input, memberships: { state: "complete", records: [{ ...input.memberships.records[0], returnedAlias: null }] } },
      { ...input, memberships: { state: "complete", records: [{ ...input.memberships.records[0], confirmed: 1 }] } },
      { ...input, invitations: { state: "complete", records: [{ ...input.invitations.records[0], status: "accepted" }] } },
      { ...input, invitations: { state: "complete", records: [{ ...input.invitations.records[0], createdAt: 1 }] } },
      { ...input, invitations: { state: "complete", records: [{ ...input.invitations.records[0], outcome: "found" }] } },
    ];
    for (const candidate of invalid) expect(() => assessSsoAccessEvidence(candidate, now)).toThrow();
  });

  it("rejects tampered confirmations, joins, witnesses, counts, metadata quality and team derivations", () => {
    const mutations: ((f: Findings) => void)[] = [
      f => { f.users[3]!.confirmation = "confirmed"; },
      f => { f.users[0]!.membershipIndex = 1; },
      f => { f.users[0]!.invitationResolution = "confirmed_absent"; },
      f => { f.users[0]!.invitationObservation = "accepted"; },
      f => { f.memberships.records[5]!.selectionIndex = 0; },
      f => { f.invitations.records[3]!.createdOffsetSeconds = 1; },
      f => { f.memberships.records[5]!.joinedOffsetSeconds = -100; },
      f => { f.users.reverse(); }, f => { f.selections.userAliases.reverse(); },
      f => { f.memberships.records.reverse(); }, f => { f.invitations.records.pop(); },
      f => { f.counts.determinate = 4; }, f => { f.counts.unusedMemberships = 0; },
      f => { f.coverage.state = "complete"; }, f => { f.coverage.confirmationFraction = 1; },
      f => { f.unconfirmedMembershipSharePercent = 0; },
      f => { f.team.configurationState = "not_enforced"; }, f => { f.team.identityResolution = "identity_mismatch"; },
    ];
    for (const mutate of mutations) { const f = expected(); mutate(f); expect(SsoAccessEvidenceFindings.safeParse(f).success).toBe(false); }
  });

  it("is deterministic under input permutation and does not mutate caller observations", () => {
    const input = base(), before = structuredClone(input);
    expect(scored(input).findings).toEqual(expected()); expect(input).toEqual(before);
    input.selections.userAliases.reverse(); input.memberships.records.reverse(); input.invitations.records.reverse();
    expect(scored(input).findings).toEqual(expected());
  });

  it("measures complete maximum-cardinality scored and unscored envelopes", () => {
    const alias = (prefix: string, i: number) => (prefix + String(i)).padEnd(48, "x");
    const input: Input = {
      scopeAlias: "s".repeat(48), capturedAt: 4_102_444_800, basis: "supplied_sso_access_evidence",
      selections: { state: "complete", userAliases: Array.from({ length: 6 }, (_, i) => alias("u", i)) },
      team: { requestedAlias: "t".repeat(48), outcome: "found", returnedAlias: "t".repeat(48), samlEnforced: true, connectionStatus: "inactive" },
      memberships: { state: "complete", records: Array.from({ length: 6 }, (_, i) => ({ requestedAlias: alias("u", i), outcome: "found", returnedAlias: alias("u", i), confirmed: false, roleAlias: alias("role", i), joinedAt: 1 })) },
      invitations: { state: "complete", records: Array.from({ length: 6 }, (_, i) => ({ requestedAlias: alias("u", i), outcome: "found", returnedAlias: alias("u", i), status: "accepted", roleAlias: alias("role", i), createdAt: 1 })) },
    };
    const dense = scored(input);
    const sparseInput: Input = { ...input,
      memberships: { ...input.memberships, records: input.memberships.records.map((r, i) => i === 0 ? r : { ...r, requestedAlias: alias("other", i) }) },
      invitations: { ...input.invitations, records: input.invitations.records.map((r, i) => i === 0 ? r : { ...r, requestedAlias: alias("other", i) }) },
    };
    const sparse = scored(sparseInput);
    const mixed = scored({ ...input,
      memberships: { ...input.memberships, records: input.memberships.records.map((r, i) => i % 3 === 0 ? r : i % 3 === 1 ? { ...r, returnedAlias: alias("other", i) } : { ...r, confirmed: null }) },
      invitations: { ...input.invitations, records: input.invitations.records.map((r, i) => i % 2 ? { ...r, returnedAlias: alias("other", i) } : r) },
    });
    const unknown = unscored({ ...input, memberships: { ...input.memberships, records: input.memberships.records.map(r => ({ ...r, confirmed: null })) } });
    const mismatch = unscored({ ...input,
      memberships: { ...input.memberships, records: input.memberships.records.map((r, i) => ({ ...r, returnedAlias: alias("other", i) })) },
      invitations: { ...input.invitations, records: input.invitations.records.map((r, i) => ({ ...r, returnedAlias: alias("other", i) })) },
    });
    for (const f of [dense.findings, sparse.findings, mixed.findings, unknown.findings, mismatch.findings]) {
      expect(f.selections.userAliases).toHaveLength(6); expect(f.users).toHaveLength(6);
      expect(f.memberships.records).toHaveLength(6); expect(f.invitations.records).toHaveLength(6);
      expect(f.memberships.records.every(r => r.requestedAlias.length === 48 && r.returnedAlias?.length === 48 && r.roleAlias?.length === 48)).toBe(true);
      expect(f.invitations.records.every(r => r.requestedAlias.length === 48 && r.returnedAlias?.length === 48 && r.roleAlias?.length === 48)).toBe(true);
    }
    expect(dense.findings.counts).toMatchObject({ notConfirmed: 6, determinate: 6, usedMemberships: 6, usedInvitations: 6 });
    expect(sparse.findings.counts).toMatchObject({ notConfirmed: 1, determinate: 1, usedMemberships: 1, usedInvitations: 1 });
    expect(mixed.findings.counts).toMatchObject({ notConfirmed: 2, determinate: 2, unknown: 4 });
    expect(unknown.findings.counts).toMatchObject({ determinate: 0, unknown: 6, usedMemberships: 6, usedInvitations: 6 });
    const bytes = (v: unknown) => Buffer.byteLength(JSON.stringify(v), "utf8");
    const outer = (findings: Findings) => ({ protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings });
    const denseBytes = bytes(dense), sparseBytes = bytes(sparse), mixedBytes = bytes(mixed), unscoredBytes = bytes(outer(unknown.findings)), mismatchBytes = bytes(outer(mismatch.findings));
    expect(Math.max(denseBytes, sparseBytes, mixedBytes, unscoredBytes, mismatchBytes)).toBeLessThan(20_000);
    console.info("HUGR_SSO_ACCESS_EVIDENCE_BOUND " + JSON.stringify({ tool: TOOL, selections: 6, memberships: 6, invitations: 6, aliasLength: 48,
      inputBytes: bytes(input), denseBytes, sparseBytes, mixedBytes, unscoredBytes, mismatchBytes, providerCalls: 0, providerCallBasis: "source_review_only" }));
  });
});
