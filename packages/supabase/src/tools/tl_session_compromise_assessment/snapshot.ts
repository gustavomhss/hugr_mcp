// Pure comparison of supplied profile and identity sign-in observations.
// No provider client, session inference, credential handling or remediation.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, pct, compare, snapshotReport,
  type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "supabase_auth_identity_chronology_snapshot";

const profileObservation = z.strictObject({
  state: sourceState,
  outcome: z.enum(["found", "confirmed_absent", "unknown"]),
  returnedAlias: observationId.nullable(),
  roleAlias: observationId.nullable(),
  createdAt: epochSeconds.nullable(),
  updatedAt: epochSeconds.nullable(),
  lastSignInAt: epochSeconds.nullable(),
  confirmedAt: epochSeconds.nullable(),
  emailConfirmedAt: epochSeconds.nullable(),
});
const identityObservation = z.strictObject({
  alias: observationId,
  userAlias: observationId.nullable(),
  providerAlias: observationId.nullable(),
  createdAt: epochSeconds.nullable(),
  lastSignInAt: epochSeconds.nullable(),
});
const inputShape = {
  scopeAlias: observationId,
  userAlias: observationId,
  capturedAt: epochSeconds,
  basis: z.literal("supplied_profile_identity_signin_observations"),
  profile: profileObservation,
  identities: z.strictObject({ state: sourceState, records: z.array(identityObservation).max(8) }),
};
const profileTimeKeys = ["createdAt", "updatedAt", "lastSignInAt", "confirmedAt", "emailConfirmedAt"] as const;

export const AuthIdentityChronologyInput = z.strictObject(inputShape).superRefine((s, ctx) => {
  if (s.profile.state === "unavailable" && s.profile.outcome !== "unknown") {
    ctx.addIssue({ code: "custom", path: ["profile", "outcome"], message: "Unavailable profile lookup must have unknown outcome" });
  }
  if (s.profile.outcome === "found" && s.profile.returnedAlias === null) {
    ctx.addIssue({ code: "custom", path: ["profile", "returnedAlias"], message: "Found profile requires an observed returned identity" });
  }
  if (s.profile.outcome !== "found"
    && (s.profile.returnedAlias !== null || s.profile.roleAlias !== null || profileTimeKeys.some(key => s.profile[key] !== null))) {
    ctx.addIssue({ code: "custom", path: ["profile"], message: "Non-found profile must retain null identity and metadata" });
  }
  if (s.identities.state === "unavailable" && s.identities.records.length !== 0) {
    ctx.addIssue({ code: "custom", path: ["identities", "records"], message: "Unavailable identity source cannot carry observations" });
  }
  if (new Set(s.identities.records.map(r => r.alias)).size !== s.identities.records.length) {
    ctx.addIssue({ code: "custom", path: ["identities", "records"], message: "Duplicate identity alias in source" });
  }
});
type Input = z.infer<typeof AuthIdentityChronologyInput>;

const offset = z.number().int().min(-4_102_444_799).max(4_102_444_799).nullable();
const index = z.number().int().min(0).max(7);
const ownerState = z.enum(["matched", "mismatch", "unknown"]);
const comparisonReason = z.enum([
  "comparable", "owner_mismatch", "owner_unknown", "profile_unavailable", "profile_absent",
  "profile_lookup_unknown", "profile_identity_mismatch", "profile_time_unknown", "identity_time_unknown",
]);
const profileResult = profileObservation.extend({
  identity: z.enum(["matched", "mismatch", "confirmed_absent", "unknown"]),
  createdOffsetSeconds: offset,
  updatedOffsetSeconds: offset,
  lastSignInOffsetSeconds: offset,
  confirmedOffsetSeconds: offset,
  emailConfirmedOffsetSeconds: offset,
});
const identityResult = identityObservation.extend({
  owner: ownerState,
  providerIndex: index.nullable(),
  createdOffsetSeconds: offset,
  lastSignInOffsetSeconds: offset,
  signInRelation: z.enum(["before_profile", "same_time", "after_profile", "unknown"]),
  comparisonReason,
  signInDeltaSeconds: offset,
});
const rowCount = z.number().int().min(0).max(8);
const findingsShape = z.strictObject({
  ...inputShape,
  profile: profileResult,
  identities: z.strictObject({ state: sourceState, records: z.array(identityResult).max(8) }),
  providerGroups: z.array(z.strictObject({ providerAlias: observationId, identityIndexes: z.array(index).max(8) })).max(8),
  summary: z.strictObject({
    identities: rowCount,
    ownerMatched: rowCount,
    ownerMismatched: rowCount,
    ownerUnknown: rowCount,
    comparableIdentities: rowCount,
    beforeProfile: rowCount,
    sameTime: rowCount,
    afterProfile: rowCount,
    unknownComparisons: rowCount,
    providerGroups: rowCount,
    unknownProviderIdentities: rowCount,
  }),
  identityAfterProfileSharePercent: z.number().min(0).max(100).nullable(),
  comparisonCoverage: z.number().min(0).max(1).nullable(),
  dataQuality: sourceState,
});
type Findings = z.infer<typeof findingsShape>;

function reasonFor(s: Input, owner: z.infer<typeof ownerState>, lastSignInAt: number | null): z.infer<typeof comparisonReason> {
  if (owner === "mismatch") return "owner_mismatch";
  if (owner === "unknown") return "owner_unknown";
  if (s.profile.state === "unavailable") return "profile_unavailable";
  if (s.profile.outcome === "confirmed_absent") return "profile_absent";
  if (s.profile.outcome === "unknown") return "profile_lookup_unknown";
  if (s.profile.returnedAlias !== s.userAlias) return "profile_identity_mismatch";
  if (s.profile.lastSignInAt === null) return "profile_time_unknown";
  if (lastSignInAt === null) return "identity_time_unknown";
  return "comparable";
}

function derive(s: Input): Findings {
  const delta = (at: number | null) => at === null ? null : at - s.capturedAt;
  const profile: z.infer<typeof profileResult> = {
    ...s.profile,
    identity: s.profile.outcome === "confirmed_absent" ? "confirmed_absent"
      : s.profile.outcome === "unknown" ? "unknown"
      : s.profile.returnedAlias === s.userAlias ? "matched" : "mismatch",
    createdOffsetSeconds: delta(s.profile.createdAt),
    updatedOffsetSeconds: delta(s.profile.updatedAt),
    lastSignInOffsetSeconds: delta(s.profile.lastSignInAt),
    confirmedOffsetSeconds: delta(s.profile.confirmedAt),
    emailConfirmedOffsetSeconds: delta(s.profile.emailConfirmedAt),
  };
  const selected = [...s.identities.records].sort((a, b) => compare(a.alias, b.alias));
  const providers = [...new Set(selected.map(r => r.providerAlias).filter((value): value is string => value !== null))].sort(compare);
  const providerGroups = providers.map(providerAlias => ({
    providerAlias,
    identityIndexes: selected.map((r, i) => r.providerAlias === providerAlias ? i : -1).filter(i => i >= 0),
  }));
  const identities: z.infer<typeof identityResult>[] = selected.map(r => {
    const owner = r.userAlias === null ? "unknown" : r.userAlias === s.userAlias ? "matched" : "mismatch";
    const comparisonReason = reasonFor(s, owner, r.lastSignInAt);
    const signInDeltaSeconds = comparisonReason === "comparable" ? r.lastSignInAt! - s.profile.lastSignInAt! : null;
    const providerIndex = r.providerAlias === null ? -1 : providers.indexOf(r.providerAlias);
    return {
      ...r, owner,
      providerIndex: providerIndex < 0 ? null : providerIndex,
      createdOffsetSeconds: delta(r.createdAt),
      lastSignInOffsetSeconds: delta(r.lastSignInAt),
      signInRelation: signInDeltaSeconds === null ? "unknown" : signInDeltaSeconds < 0 ? "before_profile"
        : signInDeltaSeconds === 0 ? "same_time" : "after_profile",
      comparisonReason, signInDeltaSeconds,
    };
  });
  const comparableIdentities = identities.filter(r => r.comparisonReason === "comparable").length;
  const summary = {
    identities: identities.length,
    ownerMatched: identities.filter(r => r.owner === "matched").length,
    ownerMismatched: identities.filter(r => r.owner === "mismatch").length,
    ownerUnknown: identities.filter(r => r.owner === "unknown").length,
    comparableIdentities,
    beforeProfile: identities.filter(r => r.signInRelation === "before_profile").length,
    sameTime: identities.filter(r => r.signInRelation === "same_time").length,
    afterProfile: identities.filter(r => r.signInRelation === "after_profile").length,
    unknownComparisons: identities.length - comparableIdentities,
    providerGroups: providerGroups.length,
    unknownProviderIdentities: identities.filter(r => r.providerAlias === null).length,
  };
  const knownNotFuture = (at: number | null) => at !== null && at <= s.capturedAt;
  const complete = s.profile.state === "complete" && profile.identity === "matched" && s.profile.roleAlias !== null
    && profileTimeKeys.every(key => knownNotFuture(s.profile[key]))
    && s.identities.state === "complete"
    && identities.every(r => r.owner === "matched" && r.providerAlias !== null && knownNotFuture(r.createdAt) && knownNotFuture(r.lastSignInAt));
  const unavailable = s.profile.state === "unavailable" && s.identities.state === "unavailable";
  return {
    ...s, profile, identities: { state: s.identities.state, records: identities }, providerGroups, summary,
    identityAfterProfileSharePercent: comparableIdentities ? pct(summary.afterProfile, comparableIdentities) : null,
    comparisonCoverage: identities.length ? comparableIdentities / identities.length : null,
    dataQuality: unavailable ? "unavailable" : complete ? "complete" : "partial",
  };
}

export const AuthIdentityChronologyFindings = findingsShape.superRefine((f, ctx) => {
  const parsed = AuthIdentityChronologyInput.safeParse({
    scopeAlias: f.scopeAlias, userAlias: f.userAlias, capturedAt: f.capturedAt, basis: f.basis,
    profile: {
      state: f.profile.state, outcome: f.profile.outcome, returnedAlias: f.profile.returnedAlias, roleAlias: f.profile.roleAlias,
      createdAt: f.profile.createdAt, updatedAt: f.profile.updatedAt, lastSignInAt: f.profile.lastSignInAt,
      confirmedAt: f.profile.confirmedAt, emailConfirmedAt: f.profile.emailConfirmedAt,
    },
    identities: {
      state: f.identities.state,
      records: f.identities.records.map(({ alias, userAlias, providerAlias, createdAt, lastSignInAt }) => ({ alias, userAlias, providerAlias, createdAt, lastSignInAt })),
    },
  });
  if (!parsed.success || JSON.stringify(f) !== JSON.stringify(derive(parsed.data))) {
    ctx.addIssue({ code: "custom", message: "Findings must retain canonical observations and exact identities, groups, chronology, counts, coverage and quality" });
  }
});

export function assessAuthIdentityChronology(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const s = AuthIdentityChronologyInput.parse(raw);
  const findings = AuthIdentityChronologyFindings.parse(derive(s));
  if (findings.identityAfterProfileSharePercent === null) {
    return { kind: "not_scored", reason: "insufficient_evidence", findings };
  }
  const coverage = findings.comparisonCoverage!;
  const partial = findings.dataQuality !== "complete";
  const profileComplete = s.profile.state === "complete" && findings.profile.identity === "matched" && s.profile.roleAlias !== null
    && profileTimeKeys.every(key => s.profile[key] !== null && s.profile[key]! <= s.capturedAt);
  const identitiesComplete = s.identities.state === "complete"
    && findings.identities.records.every(r => r.owner === "matched" && r.providerAlias !== null
      && r.createdAt !== null && r.createdAt <= s.capturedAt && r.lastSignInAt !== null && r.lastSignInAt <= s.capturedAt);
  return snapshotReport({
    tool: TOOL,
    scope: { scope: s.scopeAlias, captured_at: s.capturedAt, source: "supplied normalized profile and identity sign-in observations" },
    decision: {
      verdict: partial ? "partial_auth_identity_chronology" : "observed_auth_identity_chronology",
      headline: findings.summary.afterProfile + " / " + findings.summary.comparableIdentities + " comparable supplied identity sign-ins are later than the supplied profile sign-in.",
      score: findings.identityAfterProfileSharePercent,
      score_semantics: "Later identity sign-in timestamps / identity sign-ins comparable to the identity-checked focal profile (%). Descriptive timestamp relation only, not compromise probability, session validity, suspiciousness or identity safety.",
      confidence: coverage,
      counts: findings.summary,
      rationale: [
        "Comparison requires an exact known identity owner, a found profile with the focal returned identity, and two known sign-in timestamps. Unknown evidence never becomes absence, zero or a fabricated timestamp.",
        "Confidence is comparable identity rows / all supplied identity rows. It is observation coverage, not calibrated certainty or verified completeness of the account or collection.",
        "Provider groups retain exact supplied aliases and reciprocal indexes without asserting authorization. Profile role, confirmation and creation metadata cannot fill a missing ownership or sign-in comparison.",
      ],
    },
    sources: [
      { source: "supplied_user_profile_lookup", status: profileComplete ? "ok" : "degraded", records: s.profile.state === "unavailable" ? 0 : 1 },
      { source: "supplied_auth_identity_observations", status: identitiesComplete ? "ok" : "degraded", records: s.identities.records.length },
    ],
    degraded: partial ? [{
      source: "supplied_profile_identity_signin_observations", code: "partial_data",
      reason: "Incomplete sources, unknown or mismatched identities/metadata, or future timestamps remain explicit.",
      impact: "The share describes only comparable supplied timestamps. Omitted rows, independent metadata and untrusted lookups cannot supply the missing comparison evidence.",
      confidence_penalty: 1 - coverage,
    }] : [],
    affected: [],
    impact: "Supplied identity and timestamp relationships only. No compromise, session activity, authorization, grant absence, role risk, incident cause or remediation eligibility is established.",
    skillPath: "packages/supabase/src/tools/tl_session_compromise_assessment/MIGRATION.md",
    rules: [
      "Supply one normalized profile lookup and at most 8 selected identity observations. Identity aliases must be unique; repeated provider aliases remain separate identity rows.",
      "Source completeness, scope and timestamp provenance are caller declarations. The analyzer does not verify provider paging, common collection time, clock synchronization or omitted identities.",
      "All accepted observations, provider groups, reciprocal indexes, raw timestamps and signed deltas survive scored and complete unscored findings. Future or reversed chronology is retained without inventing compromise or erroneous source data.",
      "A null sign-in or confirmation timestamp remains unknown. No OAuth-grant observations are accepted or inferred; the preserved legacy empty grant fallback does not establish absence.",
      "Supply normalized, non-sensitive aliases, never raw identities, email addresses, metadata, tokens or credentials. No provider collection, file access, persistence, session validation, revocation or operational mutation is performed.",
    ],
    findings,
  }, now);
}
