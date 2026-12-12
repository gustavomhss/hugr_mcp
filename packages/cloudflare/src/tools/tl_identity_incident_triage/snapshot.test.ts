import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import {
  TOOL, IdentityProviderApplicationInput, IdentityProviderApplicationFindings, assessIdentityProviderApplication,
} from "./snapshot.js";

type Input = z.infer<typeof IdentityProviderApplicationInput>;
type Findings = z.infer<typeof IdentityProviderApplicationFindings>;
type Lookup = Input["identityProviders"]["lookups"][number];
const now = () => new Date("2026-01-01T00:00:00Z");
const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value), "utf8");
const absent = (provider: string, account = "acct", outcome: "confirmed_absent" | "unknown" = "confirmed_absent"): Lookup => ({
  requestedAccountAlias: account, requestedProviderAlias: provider, outcome,
  returnedAccountAlias: null, returnedProviderAlias: null, typeAlias: null,
  scimConfiguration: "unknown", scimEnabled: null, remoteIdpInitiated: null,
});
const base = (): Input => ({
  scopeAlias: "scope", accountAlias: "acct", capturedAt: 1000, basis: "supplied_identity_provider_application_references",
  applications: { state: "complete", accountAlias: "acct", records: [
    { alias: "app_b", providerReferences: { state: "complete", aliases: ["beta", "alpha"] } },
    { alias: "app_c", providerReferences: { state: "complete", aliases: [] } },
    { alias: "app_a", providerReferences: { state: "complete", aliases: ["alpha"] } },
  ] },
  identityProviders: { state: "complete", lookups: [
    { requestedAccountAlias: "other_acct", requestedProviderAlias: "alpha", outcome: "found", returnedAccountAlias: "other_acct",
      returnedProviderAlias: "alpha", typeAlias: "custom", scimConfiguration: "present", scimEnabled: true, remoteIdpInitiated: true },
    absent("beta"),
    { requestedAccountAlias: "acct", requestedProviderAlias: "unused", outcome: "found", returnedAccountAlias: "acct",
      returnedProviderAlias: "unused", typeAlias: "oidc", scimConfiguration: "confirmed_absent", scimEnabled: null, remoteIdpInitiated: null },
    { requestedAccountAlias: "acct", requestedProviderAlias: "alpha", outcome: "found", returnedAccountAlias: "acct",
      returnedProviderAlias: "alpha", typeAlias: "saml", scimConfiguration: "present", scimEnabled: false, remoteIdpInitiated: false },
  ] },
});
// Complete handwritten expectation, independent of the analyzer's derivation.
const expected = (): Findings => ({
  scopeAlias: "scope", accountAlias: "acct", capturedAt: 1000, basis: "supplied_identity_provider_application_references",
  applications: { state: "complete", accountAlias: "acct", records: [
    { alias: "app_a", providerReferences: { state: "complete", aliases: ["alpha"] },
      referenceResults: [{ providerAlias: "alpha", lookupIndex: 0, resolution: "present", reason: "identity_matched" }],
      presentReferences: 1, absentReferences: 0, unresolvedReferences: 0 },
    { alias: "app_b", providerReferences: { state: "complete", aliases: ["alpha", "beta"] },
      referenceResults: [
        { providerAlias: "alpha", lookupIndex: 0, resolution: "present", reason: "identity_matched" },
        { providerAlias: "beta", lookupIndex: 1, resolution: "confirmed_absent", reason: "lookup_confirmed_absent" },
      ], presentReferences: 1, absentReferences: 1, unresolvedReferences: 0 },
    { alias: "app_c", providerReferences: { state: "complete", aliases: [] },
      referenceResults: [], presentReferences: 0, absentReferences: 0, unresolvedReferences: 0 },
  ], scopeIdentity: "matched" },
  identityProviders: { state: "complete", lookups: [
    { requestedAccountAlias: "acct", requestedProviderAlias: "alpha", outcome: "found", returnedAccountAlias: "acct",
      returnedProviderAlias: "alpha", typeAlias: "saml", scimConfiguration: "present", scimEnabled: false, remoteIdpInitiated: false,
      returnedAccountIdentity: "matched", returnedProviderIdentity: "matched",
      referencedBy: [{ applicationIndex: 0, referenceIndex: 0 }, { applicationIndex: 1, referenceIndex: 0 }] },
    { requestedAccountAlias: "acct", requestedProviderAlias: "beta", outcome: "confirmed_absent", returnedAccountAlias: null,
      returnedProviderAlias: null, typeAlias: null, scimConfiguration: "unknown", scimEnabled: null, remoteIdpInitiated: null,
      returnedAccountIdentity: "not_returned", returnedProviderIdentity: "not_returned", referencedBy: [{ applicationIndex: 1, referenceIndex: 1 }] },
    { requestedAccountAlias: "acct", requestedProviderAlias: "unused", outcome: "found", returnedAccountAlias: "acct",
      returnedProviderAlias: "unused", typeAlias: "oidc", scimConfiguration: "confirmed_absent", scimEnabled: null, remoteIdpInitiated: null,
      returnedAccountIdentity: "matched", returnedProviderIdentity: "matched", referencedBy: [] },
    { requestedAccountAlias: "other_acct", requestedProviderAlias: "alpha", outcome: "found", returnedAccountAlias: "other_acct",
      returnedProviderAlias: "alpha", typeAlias: "custom", scimConfiguration: "present", scimEnabled: true, remoteIdpInitiated: true,
      returnedAccountIdentity: "matched", returnedProviderIdentity: "matched", referencedBy: [] },
  ] },
  unusedLookupIndexes: [2, 3],
  summary: { applications: 3, suppliedReferences: 3, presentReferences: 2, absentReferences: 1, unresolvedReferences: 0,
    providerLookups: 4, usedProviderLookups: 2, unusedProviderLookups: 2, foundLookups: 3, confirmedAbsentLookups: 1,
    unknownOutcomeLookups: 0, matchedLookupIdentities: 3, scimEnabledLookups: 1, scimDisabledLookups: 1 },
  presentReferenceSharePercent: 66.67, referenceResolutionCoverage: 1, dataQuality: "complete",
});
const single = (): Input => {
  const s = base();
  s.applications.records = [{ alias: "app", providerReferences: { state: "complete", aliases: ["alpha"] } }];
  s.identityProviders.lookups = [s.identityProviders.lookups[3]!];
  return s;
};
function scored(raw: unknown = base()) {
  const result = assessIdentityProviderApplication(raw, now);
  if (result.kind !== "validated_candidate") throw Error("Expected determinate supplied references");
  const checked = prepareQualifiedEnvelope(TOOL, result.envelope, IdentityProviderApplicationFindings);
  if (!checked.ok) throw Error(checked.reason);
  expect(checked.envelope).toEqual(result.envelope);
  return checked.envelope;
}
function unscored(raw: unknown) {
  const result = assessIdentityProviderApplication(raw, now);
  if (result.kind !== "not_scored") throw Error("Expected complete unscored findings");
  expect(IdentityProviderApplicationFindings.safeParse(result.findings).success).toBe(true);
  return result;
}
function findings(raw: unknown): Findings {
  const result = assessIdentityProviderApplication(raw, now);
  return result.kind === "validated_candidate" ? result.envelope.findings : result.findings;
}

describe(TOOL, () => {
  it("matches the complete manual oracle with exact scoped references and unused metadata", () => {
    const e = scored();
    expect(e.findings).toEqual(expected());
    expect(e.decision).toMatchObject({ score: 66.67, confidence: 1, counts: expected().summary });
    expect(e.degraded).toEqual([]);
    expect(e.next_actions).toEqual([]);
    expect(e.impact.affected_resources).toEqual([]);
    expect(e.join.correlations).toEqual([]);
  });

  it("retains the complete unscored oracle and reciprocal witnesses when collection scope is wrong", () => {
    const s = base(); s.applications.accountAlias = "wrong_account";
    const f = expected(); f.applications.accountAlias = "wrong_account"; f.applications.scopeIdentity = "mismatch";
    for (const r of f.applications.records) {
      r.referenceResults = r.referenceResults.map(x => ({ ...x, resolution: "unknown", reason: "application_scope_mismatch" }));
      r.presentReferences = 0; r.absentReferences = 0; r.unresolvedReferences = r.referenceResults.length;
    }
    f.summary.presentReferences = 0; f.summary.absentReferences = 0; f.summary.unresolvedReferences = 3;
    f.presentReferenceSharePercent = null; f.referenceResolutionCoverage = 0; f.dataQuality = "partial";
    expect(unscored(s)).toEqual({ kind: "not_scored", reason: "insufficient_evidence", findings: f });
  });

  it.each([
    ["wrong", "mismatch", "application_scope_mismatch"],
    [null, "unknown", "application_scope_unknown"],
  ] as const)("blocks attribution for application collection %s without erasing lookup evidence", (accountAlias, identity, reason) => {
    const s = single(); s.applications.accountAlias = accountAlias; s.identityProviders.lookups = [absent("alpha")];
    const f = unscored(s).findings;
    expect(f.applications.scopeIdentity).toBe(identity);
    expect(f.applications.records[0]!.referenceResults).toEqual([{ providerAlias: "alpha", lookupIndex: 0, resolution: "unknown", reason }]);
    expect(f.identityProviders.lookups[0]).toMatchObject({ outcome: "confirmed_absent", referencedBy: [{ applicationIndex: 0, referenceIndex: 0 }] });
    expect(f.summary).toMatchObject({ suppliedReferences: 1, unresolvedReferences: 1, confirmedAbsentLookups: 1, usedProviderLookups: 1 });
    expect(f.referenceResolutionCoverage).toBe(0);
  });

  it("retains a missing point lookup as unknown even when the collection is complete", () => {
    const s = single(); s.identityProviders.lookups = [];
    const f = unscored(s).findings;
    expect(f.applications.records[0]!.referenceResults).toEqual([
      { providerAlias: "alpha", lookupIndex: null, resolution: "unknown", reason: "lookup_not_supplied" },
    ]);
    expect(f).toMatchObject({ presentReferenceSharePercent: null, referenceResolutionCoverage: 0, dataQuality: "partial" });
  });

  it("keeps unknown lookup outcome distinct from omission and explicit point absence", () => {
    const s = single(); s.identityProviders.lookups = [absent("alpha", "acct", "unknown")];
    const f = unscored(s).findings;
    expect(f.applications.records[0]!.referenceResults[0]).toEqual({
      providerAlias: "alpha", lookupIndex: 0, resolution: "unknown", reason: "lookup_outcome_unknown",
    });
    expect(f.identityProviders.lookups[0]).toMatchObject({ returnedAccountIdentity: "not_returned", returnedProviderIdentity: "not_returned" });
    expect(f.summary).toMatchObject({ unknownOutcomeLookups: 1, absentReferences: 0, unresolvedReferences: 1 });
    s.identityProviders.lookups = [absent("alpha")];
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 0, confidence: 1, verdict: "observed_identity_provider_references" });
    expect(e.findings.applications.records[0]!.referenceResults[0]).toMatchObject({ resolution: "confirmed_absent", reason: "lookup_confirmed_absent" });
  });

  it.each([
    ["wrong_account", "alpha", "mismatch", "matched", "returned_account_mismatch"],
    ["acct", "wrong_provider", "matched", "mismatch", "returned_provider_mismatch"],
    ["wrong_account", "wrong_provider", "mismatch", "mismatch", "returned_account_mismatch"],
    ["wrong_account", null, "mismatch", "unknown", "returned_account_mismatch"],
    [null, "wrong_provider", "unknown", "mismatch", "returned_provider_mismatch"],
    [null, "alpha", "unknown", "matched", "returned_account_unknown"],
    ["acct", null, "matched", "unknown", "returned_provider_unknown"],
    [null, null, "unknown", "unknown", "returned_account_unknown"],
  ] as const)("preserves independent returned identities %s/%s with the documented precedence", (account, provider, accountIdentity, providerIdentity, reason) => {
    const s = single(); s.identityProviders.lookups[0]!.returnedAccountAlias = account;
    s.identityProviders.lookups[0]!.returnedProviderAlias = provider;
    const f = unscored(s).findings;
    expect(f.applications.records[0]!.referenceResults[0]).toEqual({ providerAlias: "alpha", lookupIndex: 0, resolution: "unknown", reason });
    expect(f.identityProviders.lookups[0]).toMatchObject({ returnedAccountAlias: account, returnedProviderAlias: provider,
      returnedAccountIdentity: accountIdentity, returnedProviderIdentity: providerIdentity, scimEnabled: false,
      referencedBy: [{ applicationIndex: 0, referenceIndex: 0 }] });
    expect(f.summary).toMatchObject({ unresolvedReferences: 1, matchedLookupIdentities: 0, scimDisabledLookups: 1 });
  });

  it("selects the requested account/provider tuple instead of a coincident provider alias", () => {
    const s = single(); s.identityProviders.lookups[0]!.requestedAccountAlias = "other_acct";
    s.identityProviders.lookups[0]!.returnedAccountAlias = "other_acct";
    const f = unscored(s).findings;
    expect(f.applications.records[0]!.referenceResults[0]).toMatchObject({ lookupIndex: null, reason: "lookup_not_supplied" });
    expect(f.unusedLookupIndexes).toEqual([0]);
    expect(f.identityProviders.lookups[0]).toMatchObject({ requestedAccountAlias: "other_acct", returnedAccountIdentity: "matched", referencedBy: [] });
    s.identityProviders.lookups.push(absent("alpha"));
    const e = scored(s);
    expect(e.findings.applications.records[0]!.referenceResults[0]).toMatchObject({ lookupIndex: 0, resolution: "confirmed_absent" });
    expect(e.findings.unusedLookupIndexes).toEqual([1]);
  });

  it("keeps explicit point observations determinate under partial sources and reference lists", () => {
    const s = base(); s.applications.state = "partial"; s.identityProviders.state = "partial";
    for (const r of s.applications.records) r.providerReferences.state = "partial";
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 66.67, confidence: 1, verdict: "partial_identity_provider_references" });
    expect(e.findings.summary).toEqual(expected().summary);
    expect(e.findings.identityProviders.lookups).toEqual(expected().identityProviders.lookups);
    expect(e.join.sources.every(x => x.status === "degraded")).toBe(true);
  });

  it.each(["complete", "partial", "unavailable"] as const)("retains an empty %s reference list without inferring an authentication default", state => {
    const s = single(); s.applications.records[0]!.providerReferences = { state, aliases: [] };
    const f = unscored(s).findings;
    expect(f.applications.records[0]).toEqual({ alias: "app", providerReferences: { state, aliases: [] },
      referenceResults: [], presentReferences: 0, absentReferences: 0, unresolvedReferences: 0 });
    expect(f).toMatchObject({ presentReferenceSharePercent: null, referenceResolutionCoverage: null,
      dataQuality: state === "complete" ? "complete" : "partial", unusedLookupIndexes: [0] });
    expect(f.summary).toMatchObject({ suppliedReferences: 0, foundLookups: 1, matchedLookupIdentities: 1 });
  });

  it("separates known empty selections from both unavailable sources", () => {
    const s = single(); s.applications.records = []; s.identityProviders.lookups = [];
    const complete = unscored(s).findings;
    expect(complete).toMatchObject({ dataQuality: "complete", presentReferenceSharePercent: null, referenceResolutionCoverage: null });
    s.applications = { state: "unavailable", accountAlias: null, records: [] };
    s.identityProviders.state = "unavailable";
    const unavailable = unscored(s).findings;
    expect(unavailable).toMatchObject({ dataQuality: "unavailable", presentReferenceSharePercent: null, referenceResolutionCoverage: null });
    expect(unavailable).not.toEqual(complete);
  });

  it("retains provider-only context when application observations are unavailable", () => {
    const s = base(); s.applications = { state: "unavailable", accountAlias: null, records: [] };
    const f = unscored(s).findings;
    expect(f).toMatchObject({ dataQuality: "partial", referenceResolutionCoverage: null, presentReferenceSharePercent: null,
      unusedLookupIndexes: [0, 1, 2, 3] });
    expect(f.summary).toMatchObject({ providerLookups: 4, matchedLookupIdentities: 3, scimEnabledLookups: 1, scimDisabledLookups: 1 });
    expect(f.identityProviders.lookups.every(r => r.referencedBy.length === 0)).toBe(true);
  });

  it("retains nonempty unresolved references when provider observations are unavailable", () => {
    const s = base(); s.identityProviders = { state: "unavailable", lookups: [] };
    const f = unscored(s).findings;
    expect(f).toMatchObject({ dataQuality: "partial", referenceResolutionCoverage: 0, presentReferenceSharePercent: null });
    expect(f.applications.records.flatMap(r => r.referenceResults).map(r => [r.lookupIndex, r.reason]))
      .toEqual([[null, "lookup_not_supplied"], [null, "lookup_not_supplied"], [null, "lookup_not_supplied"]]);
    expect(f.applications.records.map(r => r.providerReferences.aliases)).toEqual([["alpha"], ["alpha", "beta"], []]);
  });

  it.each([true, false, null] as const)("preserves SCIM enablement %s without altering identity resolution", scimEnabled => {
    const s = single(); s.identityProviders.lookups[0]!.scimEnabled = scimEnabled;
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 100, confidence: 1 });
    expect(e.findings.identityProviders.lookups[0]!.scimEnabled).toBe(scimEnabled);
    expect(e.findings.summary).toMatchObject({ scimEnabledLookups: scimEnabled === true ? 1 : 0, scimDisabledLookups: scimEnabled === false ? 1 : 0 });
    expect(e.findings.dataQuality).toBe(scimEnabled === null ? "partial" : "complete");
  });

  it.each(["confirmed_absent", "unknown"] as const)("keeps %s SCIM configuration distinct from a disabled flag", scimConfiguration => {
    const s = single(); Object.assign(s.identityProviders.lookups[0]!, { scimConfiguration, scimEnabled: null, remoteIdpInitiated: null });
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 100, confidence: 1 });
    expect(e.findings.identityProviders.lookups[0]).toMatchObject({ scimConfiguration, scimEnabled: null, remoteIdpInitiated: null });
    expect(e.findings.summary).toMatchObject({ scimEnabledLookups: 0, scimDisabledLookups: 0 });
    expect(e.findings.dataQuality).toBe(scimConfiguration === "unknown" ? "partial" : "complete");
  });

  it("keeps unknown provider metadata and independent flags outside the reference denominator", () => {
    const s = single(); s.identityProviders.lookups[0]!.typeAlias = null; s.identityProviders.lookups[0]!.remoteIdpInitiated = null;
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 100, confidence: 1 });
    expect(e.findings).toMatchObject({ dataQuality: "partial", summary: { presentReferences: 1, scimDisabledLookups: 1 } });
    expect(e.findings.identityProviders.lookups[0]).toMatchObject({ typeAlias: null, scimEnabled: false, remoteIdpInitiated: null });
  });

  it("degrades contextual quality for an unused unknown point lookup without changing coverage", () => {
    const s = single(); s.identityProviders.lookups.push(absent("unused", "acct", "unknown"));
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 100, confidence: 1, verdict: "partial_identity_provider_references" });
    expect(e.findings).toMatchObject({ dataQuality: "partial", unusedLookupIndexes: [1], summary: {
      suppliedReferences: 1, presentReferences: 1, unresolvedReferences: 0, unknownOutcomeLookups: 1,
    } });
    expect(e.findings.identityProviders.lookups[1]).toMatchObject({ outcome: "unknown", referencedBy: [] });
    expect(e.join.sources.find(r => r.source === "supplied_identity_provider_lookups")!.status).toBe("degraded");
  });

  it("keeps unused identity disagreements and SCIM flags as contextual observations", () => {
    const s = single(); s.identityProviders.lookups.push({ ...s.identityProviders.lookups[0]!, requestedProviderAlias: "unused",
      returnedProviderAlias: "wrong_provider", scimEnabled: true });
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 100, confidence: 1 });
    expect(e.findings).toMatchObject({ dataQuality: "partial", unusedLookupIndexes: [1], summary: { matchedLookupIdentities: 1, scimEnabledLookups: 1 } });
    expect(e.findings.identityProviders.lookups[1]).toMatchObject({ returnedProviderIdentity: "mismatch", scimEnabled: true, referencedBy: [] });
  });

  it("uses the exact unrounded coverage ratio and counts reference occurrences rather than distinct providers", () => {
    const s = single(); s.applications.records[0]!.providerReferences.aliases = ["alpha", "missing_a", "missing_b"];
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 100, confidence: 1 / 3 });
    expect(e.findings.summary).toMatchObject({ suppliedReferences: 3, presentReferences: 1, unresolvedReferences: 2 });
    expect(scored(base()).findings.identityProviders.lookups[0]!.referencedBy).toHaveLength(2);
  });

  it("preserves deterministic canonical order for every input permutation", () => {
    const s = base(); s.applications.records.reverse(); s.identityProviders.lookups.reverse();
    for (const r of s.applications.records) r.providerReferences.aliases.reverse();
    expect(scored(s).findings).toEqual(expected());
    expect(s.applications.records[0]!.alias).toBe("app_a");
    expect(s.identityProviders.lookups[0]!.requestedProviderAlias).toBe("alpha");
  });

  it("rejects duplicate aliases and tuples without confusing repeats across namespaces", () => {
    const repeatedApp = single(); repeatedApp.applications.records.push(structuredClone(repeatedApp.applications.records[0]!));
    const repeatedReference = single(); repeatedReference.applications.records[0]!.providerReferences.aliases.push("alpha");
    const repeatedLookup = single(); repeatedLookup.identityProviders.lookups.push(structuredClone(repeatedLookup.identityProviders.lookups[0]!));
    for (const s of [repeatedApp, repeatedReference, repeatedLookup]) expect(IdentityProviderApplicationInput.safeParse(s).success).toBe(false);
    expect(IdentityProviderApplicationInput.safeParse(base()).success).toBe(true);
  });

  it("rejects oversize collections, reference lists and aliases", () => {
    const tooManyApps = single(); tooManyApps.applications.records = Array.from({ length: 9 }, (_, i) => ({
      alias: `app_${i}`, providerReferences: { state: "complete", aliases: [] },
    }));
    const tooManyRefs = single(); tooManyRefs.applications.records[0]!.providerReferences.aliases = ["a", "b", "c", "d", "e"];
    const tooManyLookups = single(); tooManyLookups.identityProviders.lookups = Array.from({ length: 9 }, (_, i) => absent(`provider_${i}`));
    const longAlias = single(); longAlias.identityProviders.lookups[0]!.requestedProviderAlias = "x".repeat(49);
    for (const s of [tooManyApps, tooManyRefs, tooManyLookups, longAlias]) expect(IdentityProviderApplicationInput.safeParse(s).success).toBe(false);
  });

  it("rejects impossible unavailable states and metadata attached to non-found lookups", () => {
    const unavailableApps = single(); unavailableApps.applications.state = "unavailable";
    const unavailableAccount = single(); unavailableAccount.applications.state = "unavailable"; unavailableAccount.applications.records = [];
    const unavailableRefs = single(); unavailableRefs.applications.records[0]!.providerReferences.state = "unavailable";
    const unavailableLookups = single(); unavailableLookups.identityProviders.state = "unavailable";
    const nonfoundMetadata = single(); nonfoundMetadata.identityProviders.lookups[0]!.outcome = "confirmed_absent";
    const absentScimFlags = single(); absentScimFlags.identityProviders.lookups[0]!.scimConfiguration = "confirmed_absent";
    for (const s of [unavailableApps, unavailableAccount, unavailableRefs, unavailableLookups, nonfoundMetadata, absentScimFlags]) {
      expect(IdentityProviderApplicationInput.safeParse(s).success).toBe(false);
    }
  });

  it("rejects unknown fields, non-alias inputs and malformed epochs without echoing input", () => {
    const extra = { ...single(), credential: "not_an_accepted_field" };
    const nested = single() as Input & { applications: Input["applications"] & { payload?: string } }; nested.applications.payload = "unsupported";
    const wrongAlias = single(); wrongAlias.applications.records[0]!.alias = "name@example.invalid";
    const invalidTime = single(); invalidTime.capturedAt = 0;
    const fractionalTime = single(); fractionalTime.capturedAt = 1.5;
    for (const s of [extra, nested, wrongAlias, invalidTime, fractionalTime]) expect(() => assessIdentityProviderApplication(s, now)).toThrow();
  });

  it("recomputes every derived relationship, reverse witness, identity, count and ratio", () => {
    const changes: Array<(f: Findings) => void> = [
      f => { f.applications.scopeIdentity = "unknown"; },
      f => { f.applications.records.reverse(); },
      f => { f.applications.records[1]!.providerReferences.aliases.reverse(); },
      f => { f.applications.records[0]!.referenceResults[0]!.lookupIndex = 3; },
      f => { f.applications.records[0]!.referenceResults[0]!.resolution = "confirmed_absent"; },
      f => { f.applications.records[0]!.referenceResults[0]!.reason = "lookup_confirmed_absent"; },
      f => { f.applications.records[0]!.presentReferences = 0; },
      f => { f.applications.records[1]!.absentReferences = 0; },
      f => { f.applications.records[0]!.unresolvedReferences = 1; },
      f => { f.identityProviders.lookups.reverse(); },
      f => { f.identityProviders.lookups[0]!.returnedAccountIdentity = "mismatch"; },
      f => { f.identityProviders.lookups[0]!.returnedProviderIdentity = "unknown"; },
      f => { f.identityProviders.lookups[0]!.referencedBy.pop(); },
      f => { f.identityProviders.lookups[0]!.referencedBy.reverse(); },
      f => { f.identityProviders.lookups[1]!.referencedBy[0]!.referenceIndex = 0; },
      f => { f.unusedLookupIndexes = [3]; },
      f => { f.summary.presentReferences = 3; },
      f => { f.summary.matchedLookupIdentities = 2; },
      f => { f.summary.scimEnabledLookups = 0; },
      f => { f.presentReferenceSharePercent = 66.66; },
      f => { f.referenceResolutionCoverage = 0.99; },
      f => { f.dataQuality = "partial"; },
    ];
    for (const change of changes) {
      const f = expected(); change(f);
      expect(IdentityProviderApplicationFindings.safeParse(f).success).toBe(false);
    }
    const addedField = { ...expected(), inferredIncident: true };
    expect(IdentityProviderApplicationFindings.safeParse(addedField).success).toBe(false);
  });

  it("retains bounded maximum observations under the canonical byte cap in scored and unscored forms", () => {
    const id = (prefix: string, n: number) => `${prefix}_${n}`.padEnd(48, "x");
    const account = id("account", 0);
    const dense: Input = {
      scopeAlias: id("scope", 0), accountAlias: account, capturedAt: 4_102_444_800, basis: "supplied_identity_provider_application_references",
      applications: { state: "complete", accountAlias: account, records: Array.from({ length: 8 }, (_, i) => ({
        alias: id("app", i), providerReferences: { state: "complete", aliases: Array.from({ length: 4 }, (_, j) => id("provider", j)) },
      })) },
      identityProviders: { state: "complete", lookups: Array.from({ length: 8 }, (_, i) => ({
        requestedAccountAlias: account, requestedProviderAlias: id("provider", i), outcome: "found",
        returnedAccountAlias: account, returnedProviderAlias: id("provider", i), typeAlias: id("type", i),
        scimConfiguration: "present", scimEnabled: false, remoteIdpInitiated: false,
      })) },
    };
    const e = scored(dense);
    expect(e.findings.summary).toMatchObject({ applications: 8, suppliedReferences: 32, presentReferences: 32, providerLookups: 8, usedProviderLookups: 4, unusedProviderLookups: 4 });
    expect(e.findings.identityProviders.lookups.slice(0, 4).map(r => r.referencedBy.length)).toEqual([8, 8, 8, 8]);
    const degraded = structuredClone(dense); degraded.applications.state = "partial"; degraded.identityProviders.state = "partial";
    for (const r of degraded.applications.records) r.providerReferences.state = "partial";
    const d = scored(degraded);
    const sparse = structuredClone(dense);
    for (const r of sparse.identityProviders.lookups) { r.requestedAccountAlias = id("other_account", 0); r.returnedAccountAlias = r.requestedAccountAlias; }
    const sp = unscored(sparse);
    const mixed = structuredClone(dense);
    for (const r of mixed.identityProviders.lookups.slice(1, 4)) r.returnedAccountAlias = null;
    const m = scored(mixed);
    expect(m.findings).toMatchObject({ referenceResolutionCoverage: 1 / 4, presentReferenceSharePercent: 100, summary: { presentReferences: 8, unresolvedReferences: 24 } });
    const unknown = structuredClone(dense); unknown.applications.accountAlias = id("wrong_account", 0);
    const u = unscored(unknown);
    expect(u.findings.summary).toMatchObject({ suppliedReferences: 32, unresolvedReferences: 32, usedProviderLookups: 4 });
    const outer = (f: Findings) => ({ protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: f });
    const measurement = {
      tool: TOOL, applications: 8, providerReferencesPerApplication: 4, providerLookups: 8, relationshipDomain: 32, aliasLength: 48,
      inputBytes: bytes(dense), denseBytes: bytes(e), degradedDenseBytes: bytes(d), sparseBytes: bytes(outer(sp.findings)),
      mixedBytes: bytes(m), unscoredBytes: bytes(outer(u.findings)), providerCalls: 0, providerCallBasis: "source_review_only",
    };
    for (const key of ["denseBytes", "degradedDenseBytes", "sparseBytes", "mixedBytes", "unscoredBytes"] as const) expect(measurement[key]).toBeLessThanOrEqual(20_000);
    expect(findings(dense)).toEqual(e.findings);
    console.log("HUGR_IDENTITY_PROVIDER_APPLICATION_BOUND", JSON.stringify(measurement));
  });
});
