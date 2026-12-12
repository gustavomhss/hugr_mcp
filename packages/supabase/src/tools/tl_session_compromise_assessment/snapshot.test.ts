import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import {
  TOOL, AuthIdentityChronologyInput, AuthIdentityChronologyFindings, assessAuthIdentityChronology,
} from "./snapshot.js";

type Input = z.infer<typeof AuthIdentityChronologyInput>;
const now = () => new Date("2026-01-01T00:00:00Z");
const base = (): Input => ({
  scopeAlias: "sample", userAlias: "focus", capturedAt: 1000, basis: "supplied_profile_identity_signin_observations",
  profile: {
    state: "complete", outcome: "found", returnedAlias: "focus", roleAlias: "authenticated",
    createdAt: 100, updatedAt: 900, lastSignInAt: 500, confirmedAt: 150, emailConfirmedAt: 200,
  },
  identities: { state: "complete", records: [
    { alias: "f", userAlias: "focus", providerAlias: "gamma", createdAt: 140, lastSignInAt: null },
    { alias: "a", userAlias: "focus", providerAlias: "beta", createdAt: 100, lastSignInAt: 400 },
    { alias: "e", userAlias: null, providerAlias: null, createdAt: null, lastSignInAt: 800 },
    { alias: "c", userAlias: "focus", providerAlias: "alpha", createdAt: 120, lastSignInAt: 600 },
    { alias: "b", userAlias: "focus", providerAlias: "alpha", createdAt: 110, lastSignInAt: 500 },
    { alias: "d", userAlias: "foreign", providerAlias: "beta", createdAt: 130, lastSignInAt: 700 },
  ] },
});
const expected = () => ({
  scopeAlias: "sample", userAlias: "focus", capturedAt: 1000, basis: "supplied_profile_identity_signin_observations",
  profile: {
    state: "complete", outcome: "found", returnedAlias: "focus", roleAlias: "authenticated",
    createdAt: 100, updatedAt: 900, lastSignInAt: 500, confirmedAt: 150, emailConfirmedAt: 200,
    identity: "matched", createdOffsetSeconds: -900, updatedOffsetSeconds: -100, lastSignInOffsetSeconds: -500,
    confirmedOffsetSeconds: -850, emailConfirmedOffsetSeconds: -800,
  },
  identities: { state: "complete", records: [
    { alias: "a", userAlias: "focus", providerAlias: "beta", createdAt: 100, lastSignInAt: 400, owner: "matched", providerIndex: 1, createdOffsetSeconds: -900, lastSignInOffsetSeconds: -600, signInRelation: "before_profile", comparisonReason: "comparable", signInDeltaSeconds: -100 },
    { alias: "b", userAlias: "focus", providerAlias: "alpha", createdAt: 110, lastSignInAt: 500, owner: "matched", providerIndex: 0, createdOffsetSeconds: -890, lastSignInOffsetSeconds: -500, signInRelation: "same_time", comparisonReason: "comparable", signInDeltaSeconds: 0 },
    { alias: "c", userAlias: "focus", providerAlias: "alpha", createdAt: 120, lastSignInAt: 600, owner: "matched", providerIndex: 0, createdOffsetSeconds: -880, lastSignInOffsetSeconds: -400, signInRelation: "after_profile", comparisonReason: "comparable", signInDeltaSeconds: 100 },
    { alias: "d", userAlias: "foreign", providerAlias: "beta", createdAt: 130, lastSignInAt: 700, owner: "mismatch", providerIndex: 1, createdOffsetSeconds: -870, lastSignInOffsetSeconds: -300, signInRelation: "unknown", comparisonReason: "owner_mismatch", signInDeltaSeconds: null },
    { alias: "e", userAlias: null, providerAlias: null, createdAt: null, lastSignInAt: 800, owner: "unknown", providerIndex: null, createdOffsetSeconds: null, lastSignInOffsetSeconds: -200, signInRelation: "unknown", comparisonReason: "owner_unknown", signInDeltaSeconds: null },
    { alias: "f", userAlias: "focus", providerAlias: "gamma", createdAt: 140, lastSignInAt: null, owner: "matched", providerIndex: 2, createdOffsetSeconds: -860, lastSignInOffsetSeconds: null, signInRelation: "unknown", comparisonReason: "identity_time_unknown", signInDeltaSeconds: null },
  ] },
  providerGroups: [
    { providerAlias: "alpha", identityIndexes: [1, 2] },
    { providerAlias: "beta", identityIndexes: [0, 3] },
    { providerAlias: "gamma", identityIndexes: [5] },
  ],
  summary: { identities: 6, ownerMatched: 4, ownerMismatched: 1, ownerUnknown: 1, comparableIdentities: 3, beforeProfile: 1, sameTime: 1, afterProfile: 1, unknownComparisons: 3, providerGroups: 3, unknownProviderIdentities: 1 },
  identityAfterProfileSharePercent: 33.33, comparisonCoverage: 0.5, dataQuality: "partial",
});
function complete(): Input {
  const s = base();
  s.identities.records = s.identities.records.filter(r => ["a", "b", "c"].includes(r.alias));
  return s;
}
function emptyProfile(outcome: "unknown" | "confirmed_absent" = "unknown", state: Input["profile"]["state"] = "complete"): Input["profile"] {
  return { state, outcome, returnedAlias: null, roleAlias: null, createdAt: null, updatedAt: null, lastSignInAt: null, confirmedAt: null, emailConfirmedAt: null };
}
function scored(raw: unknown = base()) {
  const r = assessAuthIdentityChronology(raw, now);
  if (r.kind !== "validated_candidate") throw Error("Expected comparable identity observations");
  const result = prepareQualifiedEnvelope(TOOL, r.envelope, AuthIdentityChronologyFindings);
  if (!result.ok) throw Error(result.reason);
  return r.envelope;
}
function findings(raw: unknown) {
  const r = assessAuthIdentityChronology(raw, now);
  return r.kind === "not_scored" ? r.findings : r.envelope.findings;
}

describe("offline auth identity chronology", () => {
  it("retains the complete hand-computed identity, chronology and reciprocal grouping evidence", () => {
    const e = scored();
    expect(e.findings).toEqual(expected());
    expect(e.decision.score).toBe(33.33);
    expect(e.decision.confidence).toBe(0.5);
    expect(e.decision.verdict).toBe("partial_auth_identity_chronology");
    expect(e.next_actions).toEqual([]);
    expect(e.impact.affected_resources).toEqual([]);
    expect(e.memory.persisted).toBe(false);
    expect(e.onset.detected).toBe(false);
  });

  it("reports complete known observations without interpreting later sign-in as a compromise", () => {
    const e = scored(complete());
    expect(e.findings.dataQuality).toBe("complete");
    expect(e.decision.verdict).toBe("observed_auth_identity_chronology");
    expect(e.decision.confidence).toBe(1);
    expect(e.decision.score).toBe(33.33);
    expect(e.degraded).toEqual([]);
  });

  it("retains a measured zero when all comparable timestamps precede or equal the profile", () => {
    const s = complete(); s.identities.records = s.identities.records.filter(r => r.alias !== "c");
    const e = scored(s);
    expect(e.decision.score).toBe(0);
    expect(e.findings.summary).toMatchObject({ comparableIdentities: 2, beforeProfile: 1, sameTime: 1, afterProfile: 0 });
  });

  it("counts identity rows independently of repeated providers", () => {
    const s = complete();
    s.identities.records = s.identities.records.map(r => ({ ...r, providerAlias: "same_provider" }));
    const e = scored(s);
    expect(e.findings.providerGroups).toEqual([{ providerAlias: "same_provider", identityIndexes: [0, 1, 2] }]);
    expect(e.findings.identities.records.map(r => r.providerIndex)).toEqual([0, 0, 0]);
    expect(e.decision.score).toBe(33.33);
    expect(e.findings.summary.comparableIdentities).toBe(3);
  });

  it("does not require provider or creation metadata to compare known owner and sign-in facts", () => {
    const s = complete(); s.identities.records[0]!.providerAlias = null; s.identities.records[0]!.createdAt = null;
    const e = scored(s);
    expect(e.decision.confidence).toBe(1);
    expect(e.decision.score).toBe(33.33);
    expect(e.findings.dataQuality).toBe("partial");
    expect(e.findings.identities.records[0]).toMatchObject({ alias: "a", providerIndex: null, createdAt: null, createdOffsetSeconds: null, signInRelation: "before_profile" });
  });

  it("uses exact case-sensitive owner, returned identity and provider aliases", () => {
    const s = complete();
    s.identities.records[0]!.userAlias = "Focus";
    s.identities.records[0]!.providerAlias = "Alpha";
    const f = findings(s);
    expect(f.identities.records[0]).toMatchObject({ owner: "mismatch", comparisonReason: "owner_mismatch", signInDeltaSeconds: null });
    expect(f.providerGroups.map(g => g.providerAlias)).toEqual(["Alpha", "alpha"]);
    s.profile.returnedAlias = "Focus";
    const unscored = findings(s);
    expect(unscored.profile.identity).toBe("mismatch");
    expect(unscored.identities.records[1]!.comparisonReason).toBe("profile_identity_mismatch");
    expect(unscored.identities.records[0]!.comparisonReason).toBe("owner_mismatch");
  });

  it("keeps alias namespaces independent instead of rejecting cross-namespace equality", () => {
    const s = complete();
    s.identities.records = [{ alias: "focus", userAlias: "focus", providerAlias: "focus", createdAt: 1, lastSignInAt: 500 }];
    const e = scored(s);
    expect(e.findings.providerGroups).toEqual([{ providerAlias: "focus", identityIndexes: [0] }]);
    expect(e.findings.identities.records[0]).toMatchObject({ owner: "matched", providerIndex: 0, signInRelation: "same_time" });
  });

  it.each(["profile", "identities"] as const)("keeps known comparisons when the %s selection is partial", source => {
    const s = complete(); s[source].state = "partial";
    const e = scored(s);
    expect(e.decision.score).toBe(33.33);
    expect(e.decision.confidence).toBe(1);
    expect(e.findings.dataQuality).toBe("partial");
    expect(e.degraded[0]!.confidence_penalty).toBe(0);
  });

  it.each(["roleAlias", "createdAt", "updatedAt", "confirmedAt", "emailConfirmedAt"] as const)("keeps an unknown profile %s separate from primary comparison coverage", field => {
    const s = complete(); s.profile[field] = null;
    const e = scored(s);
    expect(e.findings.profile[field]).toBeNull();
    expect(e.decision.score).toBe(33.33);
    expect(e.decision.confidence).toBe(1);
    expect(e.findings.dataQuality).toBe("partial");
  });

  it("retains role and confirmation context without role-name or inactivity thresholds", () => {
    const s = complete(); s.profile.roleAlias = "service_role"; s.profile.confirmedAt = 1; s.profile.emailConfirmedAt = 1;
    const e = scored(s);
    expect(e.findings.profile).toMatchObject({ roleAlias: "service_role", confirmedOffsetSeconds: -999, emailConfirmedOffsetSeconds: -999 });
    expect(e.decision.score).toBe(33.33);
    expect(e.findings.dataQuality).toBe("complete");
    expect(e.next_actions).toEqual([]);
  });

  it("retains fully known future timestamps as comparable but degrades context", () => {
    const s = complete(); s.profile.lastSignInAt = 1500;
    s.identities.records = s.identities.records.map((r, i) => ({ ...r, lastSignInAt: 1500 + i * 100 }));
    const e = scored(s);
    expect(e.findings.profile.lastSignInOffsetSeconds).toBe(500);
    expect(e.findings.identities.records.map(r => r.signInDeltaSeconds)).toEqual([0, 200, 100]);
    expect(e.decision.score).toBe(66.67);
    expect(e.decision.confidence).toBe(1);
    expect(e.findings.dataQuality).toBe("partial");
  });

  it("does not impose hidden ordering among independent observed timestamps", () => {
    const s = complete();
    s.profile = { ...s.profile, createdAt: 950, updatedAt: 10, lastSignInAt: 500, confirmedAt: 1, emailConfirmedAt: 1000 };
    s.identities.records = [{ alias: "reversed", userAlias: "focus", providerAlias: "provider", createdAt: 999, lastSignInAt: 1 }];
    const e = scored(s);
    expect(e.findings.profile).toMatchObject({ createdOffsetSeconds: -50, updatedOffsetSeconds: -990, emailConfirmedOffsetSeconds: 0 });
    expect(e.findings.identities.records[0]).toMatchObject({ createdOffsetSeconds: -1, lastSignInOffsetSeconds: -999, signInDeltaSeconds: -499, signInRelation: "before_profile" });
    expect(e.findings.dataQuality).toBe("complete");
  });

  it("preserves complete unscored findings and independent ownership when the profile is explicitly absent", () => {
    const s = base(); s.profile = emptyProfile("confirmed_absent");
    const r = assessAuthIdentityChronology(s, now);
    if (r.kind !== "not_scored") throw Error("Expected full unscored evidence");
    const f = expected();
    Object.assign(f.profile, { ...emptyProfile("confirmed_absent"), identity: "confirmed_absent", createdOffsetSeconds: null, updatedOffsetSeconds: null, lastSignInOffsetSeconds: null, confirmedOffsetSeconds: null, emailConfirmedOffsetSeconds: null });
    const reasons = ["profile_absent", "profile_absent", "profile_absent", "owner_mismatch", "owner_unknown", "profile_absent"];
    f.identities.records.forEach((record, i) => Object.assign(record, { signInRelation: "unknown", comparisonReason: reasons[i], signInDeltaSeconds: null }));
    Object.assign(f.summary, { comparableIdentities: 0, beforeProfile: 0, sameTime: 0, afterProfile: 0, unknownComparisons: 6 });
    Object.assign(f, { identityAfterProfileSharePercent: null, comparisonCoverage: 0 });
    expect(r.findings).toEqual(f);
    expect(r.reason).toBe("insufficient_evidence");
    expect(AuthIdentityChronologyFindings.safeParse(r.findings).success).toBe(true);
  });

  it.each([
    ["unavailable", "unknown", "profile_unavailable"],
    ["complete", "unknown", "profile_lookup_unknown"],
    ["partial", "confirmed_absent", "profile_absent"],
  ] as const)("distinguishes %s profile source with %s outcome", (state, outcome, reason) => {
    const s = base(); s.profile = emptyProfile(outcome, state);
    const f = findings(s);
    expect(f.identities.records.map(r => r.comparisonReason)).toEqual([reason, reason, reason, "owner_mismatch", "owner_unknown", reason]);
    expect(f.identities.records.map(r => r.owner)).toEqual(["matched", "matched", "matched", "mismatch", "unknown", "matched"]);
    expect(f.identityAfterProfileSharePercent).toBeNull();
    expect(f.comparisonCoverage).toBe(0);
  });

  it("gives profile identity mismatch precedence over missing timestamp comparisons", () => {
    const s = base(); s.profile.returnedAlias = "different_user"; s.profile.lastSignInAt = null;
    const f = findings(s);
    expect(f.profile.identity).toBe("mismatch");
    expect(f.identities.records.map(r => r.comparisonReason)).toEqual(["profile_identity_mismatch", "profile_identity_mismatch", "profile_identity_mismatch", "owner_mismatch", "owner_unknown", "profile_identity_mismatch"]);
    expect(f.identities.records[0]!.lastSignInAt).toBe(400);
  });

  it("does not reinterpret unknown profile sign-in as never and preserves profile-time precedence", () => {
    const s = base(); s.profile.lastSignInAt = null;
    const f = findings(s);
    expect(f.profile).toMatchObject({ identity: "matched", lastSignInAt: null, lastSignInOffsetSeconds: null });
    expect(f.identities.records.map(r => r.comparisonReason)).toEqual(["profile_time_unknown", "profile_time_unknown", "profile_time_unknown", "owner_mismatch", "owner_unknown", "profile_time_unknown"]);
    expect(f.providerGroups).toEqual(expected().providerGroups);
    expect(f.identityAfterProfileSharePercent).toBeNull();
  });

  it("does not borrow the profile time for a missing identity sign-in", () => {
    const s = complete(); s.identities.records = [{ alias: "a", userAlias: "focus", providerAlias: "provider", createdAt: 1, lastSignInAt: null }];
    const f = findings(s);
    expect(f.identities.records[0]).toMatchObject({ lastSignInAt: null, lastSignInOffsetSeconds: null, comparisonReason: "identity_time_unknown", signInDeltaSeconds: null });
    expect(f.comparisonCoverage).toBe(0);
    expect(f.identityAfterProfileSharePercent).toBeNull();
  });

  it("retains empty complete identity selection with null coverage and no score", () => {
    const s = complete(); s.identities.records = [];
    const r = assessAuthIdentityChronology(s, now);
    if (r.kind !== "not_scored") throw Error("Expected empty unscored findings");
    expect(r.findings.providerGroups).toEqual([]);
    expect(r.findings.comparisonCoverage).toBeNull();
    expect(r.findings.identityAfterProfileSharePercent).toBeNull();
    expect(r.findings.dataQuality).toBe("complete");
    expect(r.findings.profile).toEqual(expected().profile);
  });

  it("uses unavailable quality only when both observation sources are unavailable", () => {
    const s = { ...complete(), profile: emptyProfile("unknown", "unavailable"), identities: { state: "unavailable", records: [] } };
    const f = findings(s);
    expect(f.dataQuality).toBe("unavailable");
    expect(f.comparisonCoverage).toBeNull();
    expect(findings({ ...s, identities: { state: "complete", records: [] } }).dataQuality).toBe("partial");
    expect(findings({ ...complete(), identities: { state: "unavailable", records: [] } }).dataQuality).toBe("partial");
  });

  it("rejects non-found lookup metadata, found identities without a return key, and unavailable observations", () => {
    const invalid = [
      { ...base(), profile: { ...base().profile, returnedAlias: null } },
      { ...base(), profile: { ...base().profile, outcome: "confirmed_absent" } },
      { ...base(), profile: { ...base().profile, outcome: "unknown" } },
      { ...base(), profile: { ...base().profile, state: "unavailable" } },
      { ...base(), profile: emptyProfile("confirmed_absent", "unavailable") },
      { ...base(), identities: { ...base().identities, state: "unavailable" } },
    ];
    for (const input of invalid) expect(AuthIdentityChronologyInput.safeParse(input).success).toBe(false);
    for (const key of ["returnedAlias", "roleAlias", "createdAt", "updatedAt", "lastSignInAt", "confirmedAt", "emailConfirmedAt"] as const) {
      const profile = emptyProfile(); Object.assign(profile, { [key]: key.endsWith("Alias") ? "unexpected" : 1 });
      expect(AuthIdentityChronologyInput.safeParse({ ...base(), profile }).success).toBe(false);
    }
  });

  it("rejects duplicate identity aliases and more than eight rows while permitting provider repetition", () => {
    const duplicate = base(); duplicate.identities.records.push({ ...duplicate.identities.records[0]! });
    expect(AuthIdentityChronologyInput.safeParse(duplicate).success).toBe(false);
    const tooMany = base(); tooMany.identities.records = Array.from({ length: 9 }, (_, i) => ({ ...base().identities.records[0]!, alias: "row" + i }));
    expect(AuthIdentityChronologyInput.safeParse(tooMany).success).toBe(false);
  });

  it("rejects missing fields and extra payloads at every observation level", () => {
    const missingRoot = { ...base() } as Record<string, unknown>; delete missingRoot.userAlias;
    const missingProfile = { ...base().profile } as Record<string, unknown>; delete missingProfile.emailConfirmedAt;
    const missingRow = { ...base().identities.records[0] } as Record<string, unknown>; delete missingRow.providerAlias;
    const invalid = [
      missingRoot, { ...base(), profile: missingProfile }, { ...base(), identities: { state: "complete", records: [missingRow] } },
      { ...base(), oauthGrants: [] }, { ...base(), basis: "live_session_compromise" },
      { ...base(), profile: { ...base().profile, email: "private@example.invalid" } },
      { ...base(), identities: { ...base().identities, request: "raw" } },
      { ...base(), identities: { state: "complete", records: [{ ...base().identities.records[0], accessToken: "raw" }] } },
    ];
    for (const input of invalid) expect(AuthIdentityChronologyInput.safeParse(input).success).toBe(false);
  });

  it("rejects invalid aliases without silently normalizing raw identity strings", () => {
    for (const value of ["", "x".repeat(49), "raw@example.invalid", "token.part.value", "a b", "ä"]) {
      for (const input of [
        { ...base(), scopeAlias: value }, { ...base(), userAlias: value },
        { ...base(), profile: { ...base().profile, returnedAlias: value } },
        { ...base(), profile: { ...base().profile, roleAlias: value } },
        ...["alias", "userAlias", "providerAlias"].map(key => ({ ...base(), identities: { state: "complete", records: [{ ...base().identities.records[0], [key]: value }] } })),
      ]) expect(AuthIdentityChronologyInput.safeParse(input).success).toBe(false);
    }
  });

  it("rejects invalid epochs in every timestamp field", () => {
    for (const value of [0, -1, 1.5, 4_102_444_801, Infinity, NaN]) {
      expect(AuthIdentityChronologyInput.safeParse({ ...base(), capturedAt: value }).success).toBe(false);
      for (const key of ["createdAt", "updatedAt", "lastSignInAt", "confirmedAt", "emailConfirmedAt"]) {
        expect(AuthIdentityChronologyInput.safeParse({ ...base(), profile: { ...base().profile, [key]: value } }).success).toBe(false);
      }
      for (const key of ["createdAt", "lastSignInAt"]) {
        expect(AuthIdentityChronologyInput.safeParse({ ...base(), identities: { state: "complete", records: [{ ...base().identities.records[0], [key]: value }] } }).success).toBe(false);
      }
    }
  });

  it("rejects inconsistent identities, offsets, relations, indexes, totals and canonical order", () => {
    const f = expected();
    expect(AuthIdentityChronologyFindings.safeParse(f).success).toBe(true);
    const invalid: unknown[] = [
      { ...f, identityAfterProfileSharePercent: 50 }, { ...f, comparisonCoverage: 1 }, { ...f, dataQuality: "complete" },
      { ...f, profile: { ...f.profile, identity: "mismatch" } }, { ...f, profile: { ...f.profile, updatedOffsetSeconds: 100 } },
      { ...f, summary: { ...f.summary, comparableIdentities: 4 } },
      { ...f, providerGroups: [...f.providerGroups].reverse() },
      { ...f, identities: { ...f.identities, records: [...f.identities.records].reverse() } },
      { ...f, identities: { ...f.identities, records: f.identities.records.slice(1) } },
      { ...f, extraEvidence: {} },
    ];
    for (const [key, value] of Object.entries({ owner: "unknown", providerIndex: 0, createdOffsetSeconds: 0, lastSignInOffsetSeconds: null, signInRelation: "after_profile", comparisonReason: "owner_unknown", signInDeltaSeconds: 100, userAlias: "foreign" })) {
      const changed = structuredClone(f); Object.assign(changed.identities.records[0]!, { [key]: value }); invalid.push(changed);
    }
    for (const indexes of [[1], [2, 1], [1, 1, 2], [0, 1, 2]]) {
      const changed = structuredClone(f); changed.providerGroups[0]!.identityIndexes = indexes; invalid.push(changed);
    }
    for (const value of invalid) expect(AuthIdentityChronologyFindings.safeParse(value).success).toBe(false);
  });

  it("is permutation invariant, leaves input unchanged and uses reporting time only in the envelope", () => {
    const s = base(), before = JSON.stringify(s), e = scored(s);
    expect(scored({ ...s, identities: { ...s.identities, records: [...s.identities.records].reverse() } })).toEqual(e);
    expect(JSON.stringify(s)).toBe(before);
    const later = assessAuthIdentityChronology(s, () => new Date("2030-01-01T00:00:00Z"));
    if (later.kind !== "validated_candidate") throw Error("Expected scored result");
    expect(later.envelope.findings).toEqual(e.findings);
    expect(later.envelope.decision).toEqual(e.decision);
    expect(later.envelope.generated_at).not.toBe(e.generated_at);
  });

  it("retains maximum-cardinality groups, aliases and long signed timestamps under the canonical byte cap", () => {
    const alias = (prefix: string, i: number) => prefix + String(i).padStart(2, "0") + "x".repeat(45);
    const userAlias = "u".repeat(48), maximum = 4_102_444_800;
    const dense: Input = {
      scopeAlias: "s".repeat(48), userAlias, capturedAt: maximum, basis: "supplied_profile_identity_signin_observations",
      profile: { state: "complete", outcome: "found", returnedAlias: userAlias, roleAlias: "r".repeat(48), createdAt: 1, updatedAt: 1, lastSignInAt: 1, confirmedAt: 1, emailConfirmedAt: 1 },
      identities: { state: "complete", records: Array.from({ length: 8 }, (_, i) => ({ alias: alias("i", i), userAlias, providerAlias: alias("p", i), createdAt: 1, lastSignInAt: maximum })) },
    };
    const sparse: Input = { ...dense, profile: { ...dense.profile, state: "partial" }, identities: { state: "partial", records: dense.identities.records.map((r, i) => ({ ...r, userAlias: i === 0 ? userAlias : "v".repeat(48) })) } };
    const mixed: Input = {
      ...dense, capturedAt: 1, profile: { ...dense.profile, lastSignInAt: 2_000_000_000, createdAt: maximum, updatedAt: maximum, confirmedAt: maximum, emailConfirmedAt: maximum },
      identities: { state: "partial", records: dense.identities.records.map((r, i) => ({
        ...r, userAlias: i === 3 ? "v".repeat(48) : i === 4 ? null : userAlias,
        providerAlias: i === 6 ? null : r.providerAlias, createdAt: i === 7 ? null : maximum,
        lastSignInAt: i === 0 ? 1 : i === 1 ? 2_000_000_000 : i < 5 ? maximum : null,
      })) },
    };
    const envelopes = [dense, sparse, mixed].map(s => scored(s));
    for (const e of envelopes) expect(e.findings.identities.records).toHaveLength(8);
    expect(envelopes[0]!.findings.summary).toMatchObject({ identities: 8, comparableIdentities: 8, afterProfile: 8, providerGroups: 8 });
    expect(envelopes[0]!.findings.profile.lastSignInOffsetSeconds).toBe(-4_102_444_799);
    expect(envelopes[0]!.findings.identities.records.every(r => r.signInDeltaSeconds === 4_102_444_799)).toBe(true);
    expect(envelopes[1]!.findings.summary).toMatchObject({ comparableIdentities: 1, ownerMismatched: 7, unknownComparisons: 7, providerGroups: 8 });
    expect(envelopes[2]!.findings.summary).toMatchObject({ comparableIdentities: 3, beforeProfile: 1, sameTime: 1, afterProfile: 1, unknownComparisons: 5, providerGroups: 7, unknownProviderIdentities: 1 });
    expect(envelopes[2]!.findings.profile.createdOffsetSeconds).toBe(4_102_444_799);
    const unscored = assessAuthIdentityChronology({ ...dense, profile: { ...dense.profile, returnedAlias: "v".repeat(48) } }, now);
    if (unscored.kind !== "not_scored") throw Error("Expected full unscored maximum findings");
    expect(unscored.findings.identities.records).toHaveLength(8);
    expect(unscored.findings.providerGroups).toHaveLength(8);
    expect(unscored.findings.identities.records.every(r => r.comparisonReason === "profile_identity_mismatch")).toBe(true);
    const sizes = envelopes.map(e => Buffer.byteLength(JSON.stringify(e), "utf8"));
    const unscoredBytes = Buffer.byteLength(JSON.stringify({ protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: unscored.findings }), "utf8");
    for (const bytes of [...sizes, unscoredBytes]) expect(bytes).toBeLessThan(20_000);
    console.info("HUGR_AUTH_IDENTITY_CHRONOLOGY_BOUND " + JSON.stringify({
      tool: TOOL, identities: 8, providerGroups: 8, aliasLength: 48,
      inputBytes: Buffer.byteLength(JSON.stringify(dense), "utf8"), denseBytes: sizes[0], sparseBytes: sizes[1], mixedBytes: sizes[2], unscoredBytes,
      providerCalls: 0, providerCallBasis: "source_review_only",
    }));
  });
});
