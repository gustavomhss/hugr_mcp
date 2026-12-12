// Deterministic evidence from supplied membership, invitation and SAML observations.
// No sign-in attempt, live lookup, effective-access decision or root-cause diagnosis.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, compare, pct, snapshotReport,
  type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "vercel_sso_access_evidence_snapshot";
const outcome = z.enum(["found", "confirmed_absent", "unknown"]);
const lookupFields = {
  requestedAlias: observationId, outcome, returnedAlias: observationId.nullable(),
};
const team = z.strictObject({
  ...lookupFields,
  samlEnforced: z.boolean().nullable(),
  connectionStatus: z.enum(["active", "inactive", "pending", "none", "other", "unknown"]),
});
const membership = z.strictObject({
  ...lookupFields,
  confirmed: z.boolean().nullable(), roleAlias: observationId.nullable(), joinedAt: epochSeconds.nullable(),
});
const invitationStatus = z.enum(["pending", "accepted", "revoked", "expired", "other", "unknown"]);
const invitation = z.strictObject({
  ...lookupFields,
  status: invitationStatus, roleAlias: observationId.nullable(), createdAt: epochSeconds.nullable(),
});
const context = {
  scopeAlias: observationId, capturedAt: epochSeconds, basis: z.literal("supplied_sso_access_evidence"),
};
export const SsoAccessEvidenceInput = z.strictObject({
  ...context,
  selections: z.strictObject({ state: sourceState, userAliases: z.array(observationId).max(6) }),
  team,
  memberships: z.strictObject({ state: sourceState, records: z.array(membership).max(6) }),
  invitations: z.strictObject({ state: sourceState, records: z.array(invitation).max(6) }),
}).superRefine((s, ctx) => {
  for (const [name, state, keys] of [
    ["selections", s.selections.state, s.selections.userAliases],
    ["memberships", s.memberships.state, s.memberships.records.map(r => r.requestedAlias)],
    ["invitations", s.invitations.state, s.invitations.records.map(r => r.requestedAlias)],
  ] as const) {
    if (state === "unavailable" && keys.length) {
      ctx.addIssue({ code: "custom", path: [name], message: "Unavailable source cannot contain supplied records" });
    }
    if (new Set(keys).size !== keys.length) {
      ctx.addIssue({ code: "custom", path: [name], message: "Duplicate identity in source namespace" });
    }
  }
  if (s.team.outcome === "found" ? s.team.returnedAlias === null
    : s.team.returnedAlias !== null || s.team.samlEnforced !== null || s.team.connectionStatus !== "unknown") {
    ctx.addIssue({ code: "custom", path: ["team"], message: "Team outcome and returned metadata disagree" });
  }
  s.memberships.records.forEach((r, i) => {
    if (r.outcome === "found" ? r.returnedAlias === null
      : r.returnedAlias !== null || r.confirmed !== null || r.roleAlias !== null || r.joinedAt !== null) {
      ctx.addIssue({ code: "custom", path: ["memberships", "records", i], message: "Membership outcome and returned metadata disagree" });
    }
  });
  s.invitations.records.forEach((r, i) => {
    if (r.outcome === "found" ? r.returnedAlias === null
      : r.returnedAlias !== null || r.status !== "unknown" || r.roleAlias !== null || r.createdAt !== null) {
      ctx.addIssue({ code: "custom", path: ["invitations", "records", i], message: "Invitation outcome and returned metadata disagree" });
    }
  });
});
type Input = z.infer<typeof SsoAccessEvidenceInput>;
const index = z.number().int().min(0).max(5);
const count = z.number().int().min(0).max(6);
const offset = z.number().int().min(-4_102_444_799).max(4_102_444_799).nullable();
const identityResolution = z.enum(["identity_matched", "identity_mismatch", "confirmed_absent", "lookup_unknown"]);
const lookupResolution = z.enum([
  "identity_matched", "identity_mismatch", "confirmed_absent", "lookup_unknown", "lookup_not_supplied", "source_unavailable",
]);
const teamFields = {
  identityResolution,
  configurationState: z.enum([
    "enforced_active_connection", "enforced_other_connection", "enforced_connection_unknown",
    "not_enforced", "enforcement_unknown", "unresolved_team",
  ]),
};
const user = z.strictObject({
  userAlias: observationId,
  membershipIndex: index.nullable(), membershipResolution: lookupResolution,
  invitationIndex: index.nullable(), invitationResolution: lookupResolution,
  confirmation: z.enum(["confirmed", "not_confirmed", "unknown"]),
  confirmationReason: z.enum([
    "confirmed_member", "unconfirmed_member", "confirmed_membership_absence", "unresolved_membership", "unknown_confirmation",
  ]),
  invitationObservation: z.enum(["pending", "accepted", "revoked", "expired", "other", "unknown", "absent", "unresolved"]),
});
const findingsShape = z.strictObject({
  ...context,
  selections: z.strictObject({ state: sourceState, userAliases: z.array(observationId).max(6) }),
  team: team.extend(teamFields),
  memberships: z.strictObject({ state: sourceState, records: z.array(membership.extend({ selectionIndex: index.nullable(), joinedOffsetSeconds: offset })).max(6) }),
  invitations: z.strictObject({ state: sourceState, records: z.array(invitation.extend({ selectionIndex: index.nullable(), createdOffsetSeconds: offset })).max(6) }),
  users: z.array(user).max(6),
  counts: z.strictObject({
    selected: count, confirmed: count, notConfirmed: count, unknown: count, determinate: count,
    memberships: count, usedMemberships: count, unusedMemberships: count,
    invitations: count, usedInvitations: count, unusedInvitations: count,
  }),
  coverage: z.strictObject({ state: z.enum(["complete", "partial"]), confirmationFraction: z.number().min(0).max(1).nullable() }),
  unconfirmedMembershipSharePercent: z.number().min(0).max(100).nullable(),
});
type Findings = z.infer<typeof findingsShape>;
type User = z.infer<typeof user>;
type Lookup = { requestedAlias: string; outcome: "found" | "confirmed_absent" | "unknown"; returnedAlias: string | null };

function identity(row: Lookup): z.infer<typeof identityResolution> {
  return row.outcome === "unknown" ? "lookup_unknown"
    : row.outcome === "confirmed_absent" ? "confirmed_absent"
      : row.returnedAlias === row.requestedAlias ? "identity_matched" : "identity_mismatch";
}

function quality(f: Findings) {
  const knownLookup = (r: Lookup) => r.outcome === "confirmed_absent" || identity(r) === "identity_matched";
  return {
    selections: f.selections.state === "complete" && f.users.every(r => r.confirmation !== "unknown"
      && r.invitationObservation !== "unknown" && r.invitationObservation !== "unresolved"),
    team: f.team.outcome === "confirmed_absent" || (identity(f.team) === "identity_matched"
      && f.team.samlEnforced !== null && f.team.connectionStatus !== "unknown"),
    memberships: f.memberships.state === "complete" && f.memberships.records.every(r => knownLookup(r)
      && (r.outcome !== "found" || (r.confirmed !== null && r.roleAlias !== null && r.joinedAt !== null && r.joinedAt <= f.capturedAt))),
    invitations: f.invitations.state === "complete" && f.invitations.records.every(r => knownLookup(r)
      && (r.outcome !== "found" || (r.status !== "unknown" && r.roleAlias !== null && r.createdAt !== null && r.createdAt <= f.capturedAt))),
  };
}

function derive(s: Input): Findings {
  const userAliases = [...s.selections.userAliases].sort(compare);
  const selectionIndexes = new Map(userAliases.map((alias, i) => [alias, i]));
  const memberships = [...s.memberships.records].sort((a, b) => compare(a.requestedAlias, b.requestedAlias)).map(r => ({
    ...r, selectionIndex: selectionIndexes.get(r.requestedAlias) ?? null,
    joinedOffsetSeconds: r.joinedAt === null ? null : r.joinedAt - s.capturedAt,
  }));
  const invitations = [...s.invitations.records].sort((a, b) => compare(a.requestedAlias, b.requestedAlias)).map(r => ({
    ...r, selectionIndex: selectionIndexes.get(r.requestedAlias) ?? null,
    createdOffsetSeconds: r.createdAt === null ? null : r.createdAt - s.capturedAt,
  }));
  const resolve = (alias: string, rows: Lookup[], state: Input["memberships"]["state"]) => {
    const found = rows.findIndex(r => r.requestedAlias === alias);
    const lookupIndex = found === -1 ? null : found;
    const resolution: z.infer<typeof lookupResolution> = lookupIndex === null
      ? state === "unavailable" ? "source_unavailable" : "lookup_not_supplied"
      : identity(rows[lookupIndex]!);
    return { lookupIndex, resolution };
  };
  const users = userAliases.map((userAlias): User => {
    const m = resolve(userAlias, memberships, s.memberships.state);
    const i = resolve(userAlias, invitations, s.invitations.state);
    const member = m.lookupIndex === null ? null : memberships[m.lookupIndex]!;
    const invite = i.lookupIndex === null ? null : invitations[i.lookupIndex]!;
    let confirmation: User["confirmation"] = "unknown", confirmationReason: User["confirmationReason"] = "unresolved_membership";
    if (m.resolution === "confirmed_absent") {
      confirmation = "not_confirmed"; confirmationReason = "confirmed_membership_absence";
    } else if (m.resolution === "identity_matched") {
      confirmation = member!.confirmed === null ? "unknown" : member!.confirmed ? "confirmed" : "not_confirmed";
      confirmationReason = member!.confirmed === null ? "unknown_confirmation" : member!.confirmed ? "confirmed_member" : "unconfirmed_member";
    }
    return {
      userAlias,
      membershipIndex: m.lookupIndex, membershipResolution: m.resolution,
      invitationIndex: i.lookupIndex, invitationResolution: i.resolution,
      confirmation, confirmationReason,
      invitationObservation: i.resolution === "confirmed_absent" ? "absent"
        : i.resolution === "identity_matched" ? invite!.status : "unresolved",
    };
  });
  const teamIdentity = identity(s.team);
  const configurationState: Findings["team"]["configurationState"] = teamIdentity !== "identity_matched" ? "unresolved_team"
    : s.team.samlEnforced === null ? "enforcement_unknown"
      : !s.team.samlEnforced ? "not_enforced"
        : s.team.connectionStatus === "active" ? "enforced_active_connection"
          : s.team.connectionStatus === "unknown" ? "enforced_connection_unknown" : "enforced_other_connection";
  const confirmed = users.filter(r => r.confirmation === "confirmed").length;
  const notConfirmed = users.filter(r => r.confirmation === "not_confirmed").length;
  const determinate = confirmed + notConfirmed;
  const usedMemberships = memberships.filter(r => r.selectionIndex !== null).length;
  const usedInvitations = invitations.filter(r => r.selectionIndex !== null).length;
  const f: Findings = {
    scopeAlias: s.scopeAlias, capturedAt: s.capturedAt, basis: s.basis,
    selections: { state: s.selections.state, userAliases },
    team: { ...s.team, identityResolution: teamIdentity, configurationState },
    memberships: { state: s.memberships.state, records: memberships },
    invitations: { state: s.invitations.state, records: invitations }, users,
    counts: {
      selected: users.length, confirmed, notConfirmed, unknown: users.length - determinate, determinate,
      memberships: memberships.length, usedMemberships, unusedMemberships: memberships.length - usedMemberships,
      invitations: invitations.length, usedInvitations, unusedInvitations: invitations.length - usedInvitations,
    },
    coverage: { state: "complete", confirmationFraction: users.length ? determinate / users.length : null },
    unconfirmedMembershipSharePercent: determinate ? pct(notConfirmed, determinate) : null,
  };
  f.coverage.state = Object.values(quality(f)).every(Boolean) ? "complete" : "partial";
  return f;
}

export const SsoAccessEvidenceFindings = findingsShape.superRefine((f, ctx) => {
  const { team, memberships, invitations, users: _users, counts: _counts, coverage: _coverage,
    unconfirmedMembershipSharePercent: _share, ...base } = f;
  const { identityResolution: _identity, configurationState: _configuration, ...teamInput } = team;
  const input = SsoAccessEvidenceInput.safeParse({
    ...base, team: teamInput,
    memberships: { state: memberships.state, records: memberships.records.map(({ selectionIndex: _index, joinedOffsetSeconds: _offset, ...r }) => r) },
    invitations: { state: invitations.state, records: invitations.records.map(({ selectionIndex: _index, createdOffsetSeconds: _offset, ...r }) => r) },
  });
  if (!input.success || JSON.stringify(f) !== JSON.stringify(derive(input.data))) {
    ctx.addIssue({ code: "custom", message: "Findings must retain every sorted observation and exact requested-identity joins, confirmation states, independent SAML/invitation evidence, offsets, witnesses, counts and coverage" });
  }
});

export function assessSsoAccessEvidence(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const input = SsoAccessEvidenceInput.parse(raw);
  const findings = SsoAccessEvidenceFindings.parse(derive(input));
  if (findings.unconfirmedMembershipSharePercent === null) return { kind: "not_scored", reason: "insufficient_evidence", findings };
  const confidence = findings.coverage.confirmationFraction!;
  const partial = findings.coverage.state === "partial";
  const complete = quality(findings);
  return snapshotReport({
    tool: TOOL,
    scope: { scope: input.scopeAlias, captured_at: input.capturedAt, source: "supplied normalized membership, invitation and SAML observations" },
    decision: {
      verdict: partial ? "partial_sso_access_evidence" : findings.counts.notConfirmed ? "observed_membership_confirmation_gaps" : "observed_confirmed_memberships",
      headline: findings.counts.notConfirmed + " / " + findings.counts.determinate + " determinate selected membership observations are unconfirmed or explicitly absent.",
      score: findings.unconfirmedMembershipSharePercent,
      score_semantics: "Unconfirmed or explicitly absent memberships / determinate selected membership observations (%). Invitation and SAML context do not gate this denominator. This is not an SSO failure rate, effective-access decision, lockout probability or root-cause diagnosis.",
      confidence, counts: findings.counts,
      rationale: [
        "Confidence is determinate membership confirmations / selected users. Only identity-matched returned members with a known confirmation flag, or explicit confirmed absence, are determinate.",
        "Each source joins against the requested user alias, then checks the returned alias. Missing lookups, unavailable sources, unknown outcomes and mismatched identities remain unresolved; complete source labels do not manufacture absent users.",
        "Invitation statuses and SAML configuration are independent supplied observations. Neither accepted invitations nor an active SAML connection establish confirmed membership or successful authentication.",
      ],
    },
    sources: [
      { source: "supplied_user_selection", status: complete.selections ? "ok" : "degraded", records: input.selections.userAliases.length },
      { source: "supplied_team_lookup", status: complete.team ? "ok" : "degraded", records: 1 },
      { source: "supplied_membership_lookups", status: complete.memberships ? "ok" : "degraded", records: input.memberships.records.length },
      { source: "supplied_invitation_lookups", status: complete.invitations ? "ok" : "degraded", records: input.invitations.records.length },
    ],
    degraded: partial ? [{
      source: "supplied_sso_access_evidence", code: "partial_data",
      reason: "Incomplete selections or sources, unresolved identities, unknown independent metadata and future timestamps remain visible, including unused lookups.",
      impact: "Only determinate selected membership observations enter the share. Complete membership coverage can coexist with degraded invitation, team or unused-row evidence.",
      confidence_penalty: 1 - confidence,
    }] : [],
    affected: [],
    impact: "Descriptive supplied observations only. No sign-in result, user compromise, authorization entitlement, enforced policy effectiveness, SAML misconfiguration, IdP outage, lockout cause or remediation safety is established.",
    skillPath: "packages/vercel/src/tools/tl_sso_lockout_diagnosis/MIGRATION.md",
    rules: [
      "Supply at most 6 selected user aliases, 6 membership lookups and 6 invitation lookups. Complete refers to the supplied selection, not exhaustive API pagination or all users in a team. Unavailable collections must be empty.",
      "Every lookup is retained, including unused, mismatched and unknown rows. Requested identity controls the join. A returned identity never substitutes for a missing requested lookup. Explicit confirmed absence must not represent a denied or failed lookup.",
      "Membership confirmation is independent of role label, invitation state and SAML configuration. Role labels are not evaluated. Accepted invitations do not imply a confirmed member; a member plus a pending invitation is retained without inventing chronology.",
      "SAML fields are interpreted only after the returned team identity matches. Unknown enforcement never becomes false. Explicit none and unknown connection states remain distinct. Team absence or mismatch does not alter the descriptive membership ratio.",
      "Offsets use supplied timestamp minus capturedAt and may be positive. They are not validity, expiration or freshness checks. Unknown metadata and future observations degrade quality without changing an independently known confirmation flag.",
      "Use authorized normalized observations and non-sensitive aliases only. Do not supply emails, identifiers, SAML metadata, issuer URLs, certificates, tokens or credentials. Syntax does not certify anonymization, source provenance or consistent scope.",
      "No provider calls, credential loading, sign-in attempts, authentication bypass, account changes, invitation sending, permission changes or remediation are performed. Live collection and provider-specific permissions remain separate qualification gates.",
    ], findings,
  }, now);
}
