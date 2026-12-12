// Offline application/provider-reference review. No live identity diagnosis.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, compare, pct, snapshotReport,
  type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "cf_identity_provider_application_snapshot";
const nullableAlias = observationId.nullable();
const references = z.strictObject({ state: sourceState, aliases: z.array(observationId).max(4) });
const application = z.strictObject({ alias: observationId, providerReferences: references });
const lookup = z.strictObject({
  requestedAccountAlias: observationId, requestedProviderAlias: observationId,
  outcome: z.enum(["found", "confirmed_absent", "unknown"]),
  returnedAccountAlias: nullableAlias, returnedProviderAlias: nullableAlias, typeAlias: nullableAlias,
  scimConfiguration: z.enum(["present", "confirmed_absent", "unknown"]),
  scimEnabled: z.boolean().nullable(), remoteIdpInitiated: z.boolean().nullable(),
});
const context = {
  scopeAlias: observationId, accountAlias: observationId, capturedAt: epochSeconds,
  basis: z.literal("supplied_identity_provider_application_references"),
};
const tuple = (account: string, provider: string) => `${account}\0${provider}`;

export const IdentityProviderApplicationInput = z.strictObject({
  ...context,
  applications: z.strictObject({ state: sourceState, accountAlias: nullableAlias, records: z.array(application).max(8) }),
  identityProviders: z.strictObject({ state: sourceState, lookups: z.array(lookup).max(8) }),
}).superRefine((s, ctx) => {
  if (s.applications.state === "unavailable" && (s.applications.accountAlias !== null || s.applications.records.length)) {
    ctx.addIssue({ code: "custom", path: ["applications"], message: "Unavailable applications cannot assert account identity or records" });
  }
  if (new Set(s.applications.records.map(r => r.alias)).size !== s.applications.records.length) {
    ctx.addIssue({ code: "custom", path: ["applications"], message: "Application aliases must be unique" });
  }
  for (const [index, r] of s.applications.records.entries()) {
    if ((r.providerReferences.state === "unavailable" && r.providerReferences.aliases.length)
      || new Set(r.providerReferences.aliases).size !== r.providerReferences.aliases.length) {
      ctx.addIssue({ code: "custom", path: ["applications", "records", index, "providerReferences"],
        message: "Unavailable references must be empty; supplied references must be unique" });
    }
  }
  if (s.identityProviders.state === "unavailable" && s.identityProviders.lookups.length) {
    ctx.addIssue({ code: "custom", path: ["identityProviders"], message: "Unavailable provider collection cannot contain lookups" });
  }
  if (new Set(s.identityProviders.lookups.map(r => tuple(r.requestedAccountAlias, r.requestedProviderAlias))).size
    !== s.identityProviders.lookups.length) {
    ctx.addIssue({ code: "custom", path: ["identityProviders"], message: "Requested account/provider tuples must be unique" });
  }
  for (const [index, r] of s.identityProviders.lookups.entries()) {
    if (r.outcome !== "found" && (r.returnedAccountAlias !== null || r.returnedProviderAlias !== null
      || r.typeAlias !== null || r.scimConfiguration !== "unknown" || r.scimEnabled !== null || r.remoteIdpInitiated !== null)) {
      ctx.addIssue({ code: "custom", path: ["identityProviders", "lookups", index],
        message: "Non-found lookups cannot assert returned identities or provider metadata" });
    }
    if (r.scimConfiguration !== "present" && (r.scimEnabled !== null || r.remoteIdpInitiated !== null)) {
      ctx.addIssue({ code: "custom", path: ["identityProviders", "lookups", index],
        message: "Unknown or absent SCIM configuration cannot assert flags" });
    }
  }
});
type Input = z.infer<typeof IdentityProviderApplicationInput>;
type Lookup = Input["identityProviders"]["lookups"][number];
const scopeIdentity = z.enum(["matched", "mismatch", "unknown"]);
const returnedIdentity = z.enum(["matched", "mismatch", "unknown", "not_returned"]);
const index = z.number().int().min(0).max(7);
const referenceIndex = z.number().int().min(0).max(3);
const count = z.number().int().min(0).max(8);
const referenceCount = z.number().int().min(0).max(32);
const rowReferenceCount = z.number().int().min(0).max(4);
const referenceResult = z.strictObject({
  providerAlias: observationId, lookupIndex: index.nullable(),
  resolution: z.enum(["present", "confirmed_absent", "unknown"]),
  reason: z.enum([
    "application_scope_mismatch", "application_scope_unknown", "lookup_not_supplied", "lookup_outcome_unknown",
    "lookup_confirmed_absent", "returned_account_mismatch", "returned_provider_mismatch",
    "returned_account_unknown", "returned_provider_unknown", "identity_matched",
  ]),
});
const applicationFinding = application.extend({
  referenceResults: z.array(referenceResult).max(4),
  presentReferences: rowReferenceCount, absentReferences: rowReferenceCount, unresolvedReferences: rowReferenceCount,
});
const lookupFinding = lookup.extend({
  returnedAccountIdentity: returnedIdentity, returnedProviderIdentity: returnedIdentity,
  referencedBy: z.array(z.strictObject({ applicationIndex: index, referenceIndex })).max(8),
});
const findingsShape = z.strictObject({
  ...context,
  applications: z.strictObject({
    state: sourceState, accountAlias: nullableAlias, records: z.array(applicationFinding).max(8), scopeIdentity,
  }),
  identityProviders: z.strictObject({ state: sourceState, lookups: z.array(lookupFinding).max(8) }),
  unusedLookupIndexes: z.array(index).max(8),
  summary: z.strictObject({
    applications: count, suppliedReferences: referenceCount, presentReferences: referenceCount,
    absentReferences: referenceCount, unresolvedReferences: referenceCount,
    providerLookups: count, usedProviderLookups: count, unusedProviderLookups: count,
    foundLookups: count, confirmedAbsentLookups: count, unknownOutcomeLookups: count,
    matchedLookupIdentities: count, scimEnabledLookups: count, scimDisabledLookups: count,
  }),
  presentReferenceSharePercent: z.number().min(0).max(100).nullable(),
  referenceResolutionCoverage: z.number().min(0).max(1).nullable(), dataQuality: sourceState,
});
type Findings = z.infer<typeof findingsShape>;

function applicationScope(s: Input): z.infer<typeof scopeIdentity> {
  return s.applications.accountAlias === null ? "unknown"
    : s.applications.accountAlias === s.accountAlias ? "matched" : "mismatch";
}
function identity(outcome: Lookup["outcome"], returned: string | null, requested: string): z.infer<typeof returnedIdentity> {
  return outcome !== "found" ? "not_returned" : returned === null ? "unknown" : returned === requested ? "matched" : "mismatch";
}
function resolveReference(s: Input, providerAlias: string, lookupIndex: number | null, r: Lookup | undefined): z.infer<typeof referenceResult> {
  const reason: z.infer<typeof referenceResult>["reason"] = applicationScope(s) === "mismatch" ? "application_scope_mismatch"
    : applicationScope(s) === "unknown" ? "application_scope_unknown"
    : r === undefined ? "lookup_not_supplied"
    : r.outcome === "unknown" ? "lookup_outcome_unknown"
    : r.outcome === "confirmed_absent" ? "lookup_confirmed_absent"
    : r.returnedAccountAlias !== null && r.returnedAccountAlias !== r.requestedAccountAlias ? "returned_account_mismatch"
    : r.returnedProviderAlias !== null && r.returnedProviderAlias !== r.requestedProviderAlias ? "returned_provider_mismatch"
    : r.returnedAccountAlias === null ? "returned_account_unknown"
    : r.returnedProviderAlias === null ? "returned_provider_unknown" : "identity_matched";
  return { providerAlias, lookupIndex, resolution: reason === "identity_matched" ? "present"
    : reason === "lookup_confirmed_absent" ? "confirmed_absent" : "unknown", reason };
}
function applicationsGap(s: Input): boolean {
  return s.applications.state !== "complete" || applicationScope(s) !== "matched"
    || s.applications.records.some(r => r.providerReferences.state !== "complete");
}
function providersGap(s: Input): boolean {
  const lookups = new Map(s.identityProviders.lookups.map(r => [tuple(r.requestedAccountAlias, r.requestedProviderAlias), r]));
  const requestedGap = s.applications.records.some(r => r.providerReferences.aliases.some(alias => {
    const selected = lookups.get(tuple(s.accountAlias, alias));
    return !selected || selected.outcome === "unknown";
  }));
  return s.identityProviders.state !== "complete" || requestedGap || s.identityProviders.lookups.some(r => r.outcome === "unknown" || (r.outcome === "found"
    && (identity(r.outcome, r.returnedAccountAlias, r.requestedAccountAlias) !== "matched"
      || identity(r.outcome, r.returnedProviderAlias, r.requestedProviderAlias) !== "matched"
      || r.typeAlias === null || r.scimConfiguration === "unknown"
      || (r.scimConfiguration === "present" && (r.scimEnabled === null || r.remoteIdpInitiated === null)))));
}
function derive(s: Input): Findings {
  const lookups: z.infer<typeof lookupFinding>[] = [...s.identityProviders.lookups]
    .sort((a, b) => compare(a.requestedAccountAlias, b.requestedAccountAlias) || compare(a.requestedProviderAlias, b.requestedProviderAlias))
    .map(r => ({ ...r,
      returnedAccountIdentity: identity(r.outcome, r.returnedAccountAlias, r.requestedAccountAlias),
      returnedProviderIdentity: identity(r.outcome, r.returnedProviderAlias, r.requestedProviderAlias), referencedBy: [],
    }));
  const lookupIndexes = new Map(lookups.map((r, i) => [tuple(r.requestedAccountAlias, r.requestedProviderAlias), i]));
  const applications = [...s.applications.records].sort((a, b) => compare(a.alias, b.alias)).map((r, applicationIndex) => {
    const providerReferences = { state: r.providerReferences.state, aliases: [...r.providerReferences.aliases].sort(compare) };
    const referenceResults = providerReferences.aliases.map((alias, referenceIndex) => {
      const lookupIndex = lookupIndexes.get(tuple(s.accountAlias, alias)) ?? null;
      const selected = lookupIndex === null ? undefined : lookups[lookupIndex];
      if (selected) selected.referencedBy.push({ applicationIndex, referenceIndex });
      return resolveReference(s, alias, lookupIndex, selected);
    });
    return { alias: r.alias, providerReferences, referenceResults,
      presentReferences: referenceResults.filter(x => x.resolution === "present").length,
      absentReferences: referenceResults.filter(x => x.resolution === "confirmed_absent").length,
      unresolvedReferences: referenceResults.filter(x => x.resolution === "unknown").length,
    };
  });
  const unusedLookupIndexes = lookups.flatMap((r, i) => r.referencedBy.length ? [] : [i]);
  const suppliedReferences = applications.reduce((n, r) => n + r.referenceResults.length, 0);
  const presentReferences = applications.reduce((n, r) => n + r.presentReferences, 0);
  const absentReferences = applications.reduce((n, r) => n + r.absentReferences, 0);
  const unresolvedReferences = applications.reduce((n, r) => n + r.unresolvedReferences, 0);
  const comparableReferences = presentReferences + absentReferences;
  return {
    scopeAlias: s.scopeAlias, accountAlias: s.accountAlias, capturedAt: s.capturedAt, basis: s.basis,
    applications: { state: s.applications.state, accountAlias: s.applications.accountAlias, records: applications, scopeIdentity: applicationScope(s) },
    identityProviders: { state: s.identityProviders.state, lookups }, unusedLookupIndexes,
    summary: {
      applications: applications.length, suppliedReferences, presentReferences, absentReferences, unresolvedReferences,
      providerLookups: lookups.length, usedProviderLookups: lookups.length - unusedLookupIndexes.length,
      unusedProviderLookups: unusedLookupIndexes.length,
      foundLookups: lookups.filter(r => r.outcome === "found").length,
      confirmedAbsentLookups: lookups.filter(r => r.outcome === "confirmed_absent").length,
      unknownOutcomeLookups: lookups.filter(r => r.outcome === "unknown").length,
      matchedLookupIdentities: lookups.filter(r => r.returnedAccountIdentity === "matched" && r.returnedProviderIdentity === "matched").length,
      scimEnabledLookups: lookups.filter(r => r.outcome === "found" && r.scimEnabled === true).length,
      scimDisabledLookups: lookups.filter(r => r.outcome === "found" && r.scimEnabled === false).length,
    },
    presentReferenceSharePercent: comparableReferences ? pct(presentReferences, comparableReferences) : null,
    referenceResolutionCoverage: suppliedReferences ? comparableReferences / suppliedReferences : null,
    dataQuality: s.applications.state === "unavailable" && s.identityProviders.state === "unavailable" ? "unavailable"
      : applicationsGap(s) || providersGap(s) || unresolvedReferences > 0 ? "partial" : "complete",
  };
}

export const IdentityProviderApplicationFindings = findingsShape.superRefine((f, ctx) => {
  const parsed = IdentityProviderApplicationInput.safeParse({
    scopeAlias: f.scopeAlias, accountAlias: f.accountAlias, capturedAt: f.capturedAt, basis: f.basis,
    applications: { state: f.applications.state, accountAlias: f.applications.accountAlias,
      records: f.applications.records.map(({ alias, providerReferences }) => ({ alias, providerReferences })) },
    identityProviders: { state: f.identityProviders.state, lookups: f.identityProviders.lookups.map(r => ({
      requestedAccountAlias: r.requestedAccountAlias, requestedProviderAlias: r.requestedProviderAlias, outcome: r.outcome,
      returnedAccountAlias: r.returnedAccountAlias, returnedProviderAlias: r.returnedProviderAlias, typeAlias: r.typeAlias,
      scimConfiguration: r.scimConfiguration, scimEnabled: r.scimEnabled, remoteIdpInitiated: r.remoteIdpInitiated,
    })) },
  });
  if (!parsed.success || JSON.stringify(f) !== JSON.stringify(derive(parsed.data))) {
    ctx.addIssue({ code: "custom", message: "Findings must retain canonical observations and exact scoped resolutions, identities, witnesses, counts, ratios and quality" });
  }
});

export function assessIdentityProviderApplication(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const s = IdentityProviderApplicationInput.parse(raw);
  const findings = IdentityProviderApplicationFindings.parse(derive(s));
  if (findings.presentReferenceSharePercent === null) return { kind: "not_scored", reason: "insufficient_evidence", findings };
  const confidence = findings.referenceResolutionCoverage!;
  const partial = findings.dataQuality !== "complete";
  const comparable = findings.summary.presentReferences + findings.summary.absentReferences;
  return snapshotReport({
    tool: TOOL,
    scope: { scope: s.scopeAlias, account: s.accountAlias, captured_at: s.capturedAt, source: "supplied Access application and identity-provider observations" },
    decision: {
      verdict: partial ? "partial_identity_provider_references" : "observed_identity_provider_references",
      headline: `${findings.summary.presentReferences} / ${comparable} determinate supplied application references have identity-matched provider observations.`,
      score: findings.presentReferenceSharePercent,
      score_semantics: "Present / determinate supplied application-provider references (%). Describes reference presence, not incident likelihood, identity-service health, permission, authentication success, SCIM delivery or provider availability.",
      confidence, counts: findings.summary,
      rationale: [
        "Each reference selects an exact requested account/provider tuple; application scope and both returned identities must match for presence. Only explicit point-lookup absence establishes absence.",
        "Confidence is determinate / supplied references, not calibrated certainty or selection completeness. Unknown references remain outside the score denominator.",
        "Provider type and SCIM flags remain independent metadata, including unused or mismatched lookups. They never resolve a reference or diagnose an identity incident.",
      ],
    },
    sources: [
      { source: "supplied_access_applications", status: applicationsGap(s) ? "degraded" : "ok", records: s.applications.records.length },
      { source: "supplied_identity_provider_lookups", status: providersGap(s) ? "degraded" : "ok", records: s.identityProviders.lookups.length },
    ],
    degraded: partial ? [{
      source: s.basis, code: "partial_data", reason: "Incomplete selections, unknown metadata and unresolved or mismatched identities remain visible.",
      impact: "Only determinate supplied references enter the share; no missing reference is inferred from collection completeness.",
      confidence_penalty: 1 - confidence,
    }] : [],
    affected: [],
    impact: "Supplied reference observations only. No incident cause, actual access, login outcome, SCIM delivery, token validity, user impact or remediation is established.",
    skillPath: "packages/cloudflare/src/tools/tl_identity_incident_triage/MIGRATION.md",
    rules: [
      "Supply at most eight applications, four unique provider aliases per application and eight unique requested account/provider lookups. Completeness is caller-declared selection metadata, not independently verified account coverage.",
      "A matching found or explicit absent point observation remains usable under partial selection. An omitted lookup stays unknown, even in a complete collection; an empty reference list does not establish an authentication default.",
      "All accepted aliases, fields, forward and reverse references, unused lookups and complete unscored findings remain visible. Known false is distinct from unknown; absent SCIM configuration does not imply a false flag.",
      "Use consistent non-sensitive aliases. Syntax cannot attest anonymization, authorization or provenance. No provider calls, credentials, file reads, probes, persistence, mutations or automatic recommendations occur.",
    ],
    findings,
  }, now);
}
