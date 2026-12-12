import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import {
  TOOL, DlpProfileConfigurationInput, DlpProfileConfigurationFindings, assessDlpProfileConfiguration,
} from "./snapshot.js";

type Input = z.infer<typeof DlpProfileConfigurationInput>;
type Findings = z.infer<typeof DlpProfileConfigurationFindings>;
const now = () => new Date("2026-01-01T00:00:00Z");
const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value), "utf8");
const base = (): Input => ({
  scopeAlias: "scope", profileAlias: "profile", capturedAt: 1000, basis: "supplied_dlp_profile_configuration",
  profile: { state: "complete", outcome: "found", returnedAlias: "profile", type: "custom" },
  entries: { state: "complete", profileAlias: "profile", records: [
    { alias: "c", type: "other", enabled: false, validation: "configured" },
    { alias: "a", type: "custom", enabled: true, validation: "configured" },
    { alias: "b", type: "predefined", enabled: true, validation: "none" },
  ] },
  payloadLogging: { state: "complete", enabled: false, publicKeyConfigured: false },
  gatewayRules: { state: "complete", records: [
    { alias: "c", enabled: true, httpFilter: true, profileReferences: { state: "complete", aliases: [] }, action: "allow", precedence: 30 },
    { alias: "b", enabled: true, httpFilter: true, profileReferences: { state: "complete", aliases: ["other"] }, action: "block", precedence: 20 },
    { alias: "a", enabled: true, httpFilter: true, profileReferences: { state: "complete", aliases: ["profile", "other"] }, action: "audit", precedence: 10 },
  ] },
});
// Complete handwritten expectation: no output from the analyzer creates this oracle.
const expected = (): Findings => ({
  scopeAlias: "scope", profileAlias: "profile", capturedAt: 1000, basis: "supplied_dlp_profile_configuration",
  profile: { state: "complete", outcome: "found", returnedAlias: "profile", type: "custom", identity: "matched" },
  entries: { state: "complete", profileAlias: "profile", records: [
    { alias: "a", type: "custom", enabled: true, validation: "configured", comparison: "configured", comparisonReason: "comparable" },
    { alias: "b", type: "predefined", enabled: true, validation: "none", comparison: "not_configured", comparisonReason: "comparable" },
    { alias: "c", type: "other", enabled: false, validation: "configured", comparison: "not_applicable", comparisonReason: "entry_disabled" },
  ], scopeIdentity: "matched" },
  payloadLogging: { state: "complete", enabled: false, publicKeyConfigured: false },
  gatewayRules: { state: "complete", records: [
    { alias: "a", enabled: true, httpFilter: true, profileReferences: { state: "complete", aliases: ["other", "profile"] },
      action: "audit", precedence: 10, profileMembership: "focal_profile", association: "matches", associationReason: "focal_enabled_http" },
    { alias: "b", enabled: true, httpFilter: true, profileReferences: { state: "complete", aliases: ["other"] },
      action: "block", precedence: 20, profileMembership: "other_profiles", association: "does_not_match", associationReason: "other_profile_references" },
    { alias: "c", enabled: true, httpFilter: true, profileReferences: { state: "complete", aliases: [] },
      action: "allow", precedence: 30, profileMembership: "reference_none", association: "does_not_match", associationReason: "no_profile_reference" },
  ] },
  gatewayPresence: { state: "observed_match", reason: "matching_rule_observations", matchingRuleIndexes: [0], unresolvedRuleIndexes: [] },
  summary: {
    entries: 3, enabledEntries: 2, disabledEntries: 1, unknownEnabledEntries: 0,
    validationConfiguredEntries: 2, validationAbsentEntries: 1, unknownValidationEntries: 0,
    comparableEntries: 2, comparableConfiguredEntries: 1, comparableUnconfiguredEntries: 1,
    gatewayRules: 3, focalProfileReferences: 1, otherProfileReferences: 1, noProfileReferences: 1,
    unknownProfileReferences: 0, enabledHttpReferences: 1, excludedHttpReferences: 2, unknownHttpReferences: 0,
  },
  validationConfiguredSharePercent: 50, entryComparisonCoverage: 2 / 3, dataQuality: "complete",
});
const single = (): Input => {
  const s = base();
  s.entries.records = [{ alias: "one", type: "custom", enabled: true, validation: "configured" }];
  s.gatewayRules.records = [];
  return s;
};
const matchedRule = (): Input["gatewayRules"]["records"][number] => ({
  alias: "rule", enabled: true, httpFilter: true, profileReferences: { state: "complete", aliases: ["profile"] }, action: "audit", precedence: 0,
});
function scored(raw: unknown = base()) {
  const result = assessDlpProfileConfiguration(raw, now);
  if (result.kind !== "validated_candidate") throw Error("Expected comparable enabled entries");
  const checked = prepareQualifiedEnvelope(TOOL, result.envelope, DlpProfileConfigurationFindings);
  if (!checked.ok) throw Error(checked.reason);
  expect(checked.envelope).toEqual(result.envelope);
  return checked.envelope;
}
function unscored(raw: unknown) {
  const result = assessDlpProfileConfiguration(raw, now);
  if (result.kind !== "not_scored") throw Error("Expected complete unscored evidence");
  expect(DlpProfileConfigurationFindings.safeParse(result.findings).success).toBe(true);
  return result;
}
function findings(raw: unknown): Findings {
  const result = assessDlpProfileConfiguration(raw, now);
  return result.kind === "validated_candidate" ? result.envelope.findings : result.findings;
}

describe(TOOL, () => {
  it("matches a complete manual oracle while keeping disabled entries and action metadata", () => {
    const e = scored();
    expect(e.findings).toEqual(expected());
    expect(e.decision).toMatchObject({ score: 50, confidence: 2 / 3, counts: expected().summary });
    expect(e.degraded).toEqual([]);
    expect(e.next_actions).toEqual([]);
    expect(e.impact.affected_resources).toEqual([]);
  });

  it("preserves the full wrong-profile oracle without erasing raw configuration or gateway associations", () => {
    const s = base(); s.profile.returnedAlias = "wrong_profile";
    const f = expected();
    f.profile.returnedAlias = "wrong_profile"; f.profile.identity = "mismatch";
    f.entries.records = [
      { alias: "a", type: "custom", enabled: true, validation: "configured", comparison: "unknown", comparisonReason: "profile_identity_mismatch" },
      { alias: "b", type: "predefined", enabled: true, validation: "none", comparison: "unknown", comparisonReason: "profile_identity_mismatch" },
      { alias: "c", type: "other", enabled: false, validation: "configured", comparison: "unknown", comparisonReason: "profile_identity_mismatch" },
    ];
    f.summary.comparableEntries = 0; f.summary.comparableConfiguredEntries = 0; f.summary.comparableUnconfiguredEntries = 0;
    f.validationConfiguredSharePercent = null; f.entryComparisonCoverage = 0; f.dataQuality = "partial";
    expect(unscored(s)).toEqual({ kind: "not_scored", reason: "insufficient_evidence", findings: f });
  });

  it.each([
    ["unavailable", "unknown", null, "profile_unavailable"],
    ["complete", "confirmed_absent", null, "profile_absent"],
    ["partial", "unknown", null, "profile_lookup_unknown"],
    ["complete", "found", "wrong", "profile_identity_mismatch"],
  ] as const)("keeps lookup reason %s/%s before collection and entry gaps", (state, outcome, returnedAlias, reason) => {
    const s = single();
    s.profile = { state, outcome, returnedAlias, type: outcome === "found" ? "custom" : "unknown" };
    s.entries.profileAlias = "wrong_collection"; s.entries.records[0]!.enabled = false;
    s.entries.records[0]!.validation = "unknown";
    const f = unscored(s).findings;
    expect(f.entries.scopeIdentity).toBe("mismatch");
    expect(f.entries.records[0]).toMatchObject({ enabled: false, validation: "unknown", comparison: "unknown", comparisonReason: reason });
    expect(f.summary).toMatchObject({ entries: 1, disabledEntries: 1, unknownValidationEntries: 1, comparableEntries: 0 });
  });

  it.each([["wrong", "mismatch", "entry_scope_mismatch"], [null, "unknown", "entry_scope_unknown"]] as const)(
    "keeps entry collection identity %s separate from matched profile lookup", (profileAlias, identity, reason) => {
      const s = single(); s.entries.profileAlias = profileAlias; s.entries.records[0]!.enabled = false;
      const f = unscored(s).findings;
      expect(f.profile.identity).toBe("matched");
      expect(f.entries.scopeIdentity).toBe(identity);
      expect(f.entries.records[0]).toMatchObject({ comparison: "unknown", comparisonReason: reason, enabled: false });
    },
  );

  it("retains explicit profile absence and an independently complete entry selection", () => {
    const s = base();
    s.profile = { state: "complete", outcome: "confirmed_absent", returnedAlias: null, type: "unknown" };
    const f = unscored(s).findings;
    expect(f.profile.identity).toBe("confirmed_absent");
    expect(f.entries.records.map(r => r.comparisonReason)).toEqual(["profile_absent", "profile_absent", "profile_absent"]);
    expect(f.summary).toMatchObject({ entries: 3, enabledEntries: 2, disabledEntries: 1, validationConfiguredEntries: 2, comparableEntries: 0 });
    expect(f.gatewayRules).toEqual(expected().gatewayRules);
    expect(f.dataQuality).toBe("complete");
    expect(f.entryComparisonCoverage).toBe(0);
  });

  it("excludes disabled entries before unknown validation and enablement before validation unknown", () => {
    const s = single();
    s.entries.records = [
      { alias: "a", type: "custom", enabled: false, validation: "unknown" },
      { alias: "b", type: "custom", enabled: null, validation: "unknown" },
      { alias: "c", type: "custom", enabled: true, validation: "unknown" },
      { alias: "d", type: "other", enabled: true, validation: "none" },
    ];
    const e = scored(s);
    expect(e.findings.entries.records.map(r => [r.comparison, r.comparisonReason])).toEqual([
      ["not_applicable", "entry_disabled"], ["unknown", "enabled_unknown"],
      ["unknown", "validation_unknown"], ["not_configured", "comparable"],
    ]);
    expect(e.decision).toMatchObject({ score: 0, confidence: 1 / 4 });
    expect(e.findings.summary).toMatchObject({ enabledEntries: 2, disabledEntries: 1, unknownEnabledEntries: 1,
      unknownValidationEntries: 3, validationAbsentEntries: 1, comparableEntries: 1 });
  });

  it("retains all-disabled complete evidence without inventing a zero share", () => {
    const s = single(); s.entries.records[0]!.enabled = false;
    const f = unscored(s).findings;
    expect(f).toMatchObject({ dataQuality: "complete", validationConfiguredSharePercent: null, entryComparisonCoverage: 0,
      summary: { disabledEntries: 1, validationConfiguredEntries: 1, comparableEntries: 0 } });
    expect(f.entries.records[0]).toMatchObject({ validation: "configured", comparison: "not_applicable", comparisonReason: "entry_disabled" });
  });

  it("distinguishes complete empty selections from unavailable observations", () => {
    const empty = single(); empty.entries.records = [];
    const a = unscored(empty).findings;
    expect(a).toMatchObject({ dataQuality: "complete", validationConfiguredSharePercent: null, entryComparisonCoverage: null });
    expect(a.gatewayPresence).toEqual({ state: "no_match_in_supplied_selection",
      reason: "complete_selection_without_possible_match", matchingRuleIndexes: [], unresolvedRuleIndexes: [] });
    const unavailable = single();
    unavailable.profile = { state: "unavailable", outcome: "unknown", returnedAlias: null, type: "unknown" };
    unavailable.entries = { state: "unavailable", profileAlias: null, records: [] };
    unavailable.payloadLogging = { state: "unavailable", enabled: null, publicKeyConfigured: null };
    unavailable.gatewayRules = { state: "unavailable", records: [] };
    const b = unscored(unavailable).findings;
    expect(b).toMatchObject({ dataQuality: "unavailable", validationConfiguredSharePercent: null, entryComparisonCoverage: null });
    expect(b.gatewayPresence).toEqual({ state: "unknown", reason: "incomplete_selection", matchingRuleIndexes: [], unresolvedRuleIndexes: [] });
    expect(b).not.toEqual(a);
  });

  it("uses all explicit profile references and counts matching rows rather than aliases", () => {
    const s = single();
    s.gatewayRules.records = [
      { ...matchedRule(), alias: "a", profileReferences: { state: "complete", aliases: ["z", "profile", "a", "other"] } },
      { ...matchedRule(), alias: "b", profileReferences: { state: "partial", aliases: ["z", "profile", "other", "a"] } },
    ];
    const f = scored(s).findings;
    expect(f.gatewayRules.records.map(r => r.profileReferences.aliases)).toEqual([["a", "other", "profile", "z"], ["a", "other", "profile", "z"]]);
    expect(f.gatewayRules.records.map(r => [r.profileMembership, r.association])).toEqual([["focal_profile", "matches"], ["focal_profile", "matches"]]);
    expect(f.summary).toMatchObject({ gatewayRules: 2, focalProfileReferences: 2, enabledHttpReferences: 2 });
    expect(f.gatewayPresence.matchingRuleIndexes).toEqual([0, 1]);
    expect(f.dataQuality).toBe("partial");
  });

  it.each([
    ["complete", ["other"], "other_profiles", "does_not_match", "other_profile_references"],
    ["complete", [], "reference_none", "does_not_match", "no_profile_reference"],
    ["partial", ["other"], "unknown", "unknown", "unknown_profile_references"],
    ["partial", [], "unknown", "unknown", "unknown_profile_references"],
    ["unavailable", [], "unknown", "unknown", "unknown_profile_references"],
  ] as const)("distinguishes %s reference selection %j from a focal absence claim", (state, aliases, member, association, reason) => {
    const s = single();
    s.gatewayRules.records = [{ ...matchedRule(), profileReferences: { state, aliases: [...aliases] } }];
    expect(scored(s).findings.gatewayRules.records[0]).toMatchObject({ profileMembership: member, association, associationReason: reason });
  });

  it("keeps a positive reference witness with partial rule and reference selections", () => {
    const s = single(); s.gatewayRules.state = "partial";
    s.gatewayRules.records = [
      { ...matchedRule(), alias: "a", profileReferences: { state: "partial", aliases: ["profile"] } },
      { ...matchedRule(), alias: "b", profileReferences: { state: "partial", aliases: [] } },
    ];
    const f = scored(s).findings;
    expect(f.gatewayPresence).toEqual({ state: "observed_match", reason: "matching_rule_observations", matchingRuleIndexes: [0], unresolvedRuleIndexes: [1] });
    expect(f.dataQuality).toBe("partial");
  });

  it("lets known incompatible references or false flags resolve the conjunction despite other unknowns", () => {
    const s = single();
    s.gatewayRules.records = [
      { ...matchedRule(), alias: "a", enabled: null, httpFilter: null, profileReferences: { state: "complete", aliases: ["other"] } },
      { ...matchedRule(), alias: "b", enabled: false, httpFilter: false, profileReferences: { state: "complete", aliases: [] } },
      { ...matchedRule(), alias: "c", enabled: false, httpFilter: null, profileReferences: { state: "unavailable", aliases: [] } },
      { ...matchedRule(), alias: "d", enabled: null, httpFilter: false, profileReferences: { state: "partial", aliases: ["other"] } },
    ];
    const f = scored(s).findings;
    expect(f.gatewayRules.records.map(r => [r.association, r.associationReason])).toEqual([
      ["does_not_match", "other_profile_references"], ["does_not_match", "no_profile_reference"],
      ["does_not_match", "rule_disabled"], ["does_not_match", "http_filter_absent"],
    ]);
    expect(f.gatewayPresence).toEqual({ state: "no_match_in_supplied_selection",
      reason: "complete_selection_without_possible_match", matchingRuleIndexes: [], unresolvedRuleIndexes: [] });
    expect(f.summary).toMatchObject({ focalProfileReferences: 0, otherProfileReferences: 1, noProfileReferences: 1,
      unknownProfileReferences: 2, enabledHttpReferences: 0, excludedHttpReferences: 4, unknownHttpReferences: 0 });
    expect(f.dataQuality).toBe("partial");
  });

  it("retains unknown reference, enablement and HTTP reasons in their exact precedence", () => {
    const s = single();
    s.gatewayRules.records = [
      { ...matchedRule(), alias: "a", enabled: null, httpFilter: null, profileReferences: { state: "unavailable", aliases: [] } },
      { ...matchedRule(), alias: "b", enabled: null, httpFilter: null },
      { ...matchedRule(), alias: "c", httpFilter: null },
    ];
    const f = scored(s).findings;
    expect(f.gatewayRules.records.map(r => r.associationReason)).toEqual(["unknown_profile_references", "enabled_unknown", "http_filter_unknown"]);
    expect(f.gatewayPresence).toEqual({ state: "unknown", reason: "unresolved_candidates", matchingRuleIndexes: [], unresolvedRuleIndexes: [0, 1, 2] });
    s.gatewayRules.state = "partial";
    expect(scored(s).findings.gatewayPresence.reason).toBe("incomplete_selection_and_unresolved_candidates");
  });

  it("does not turn a partial or unavailable rule selection without witnesses into absence", () => {
    for (const state of ["partial", "unavailable"] as const) {
      const s = single(); s.gatewayRules = { state, records: [] };
      expect(scored(s).findings.gatewayPresence).toEqual({ state: "unknown", reason: "incomplete_selection", matchingRuleIndexes: [], unresolvedRuleIndexes: [] });
    }
  });

  it("does not let action, precedence or logging flags establish or erase an explicit association", () => {
    for (const action of ["block", "isolate", "audit", "allow", "other", "unknown"] as const) {
      const s = single(); s.payloadLogging = { state: "complete", enabled: null, publicKeyConfigured: null };
      s.gatewayRules.records = [{ ...matchedRule(), action, precedence: null }];
      const e = scored(s);
      expect(e.findings.gatewayRules.records[0]).toMatchObject({ action, precedence: null, association: "matches", associationReason: "focal_enabled_http" });
      expect(e.decision).toMatchObject({ score: 100, confidence: 1 });
      expect(e.findings.dataQuality).toBe("partial");
    }
    const s = single(); s.gatewayRules.records = [{ ...matchedRule(), action: "block", profileReferences: { state: "complete", aliases: ["other"] } }];
    expect(scored(s).findings.gatewayRules.records[0]!.association).toBe("does_not_match");
  });

  it("keeps scope comparisons case-sensitive without conflating namespaces", () => {
    const s = single();
    s.entries.records[0]!.alias = "profile";
    s.gatewayRules.records = [{ ...matchedRule(), alias: "profile", profileReferences: { state: "complete", aliases: ["Profile", "profile"] } }];
    expect(scored(s).findings.summary.focalProfileReferences).toBe(1);
    s.gatewayRules.records[0]!.profileReferences.aliases = ["Profile"];
    expect(scored(s).findings.gatewayRules.records[0]!.profileMembership).toBe("other_profiles");
    s.entries.profileAlias = "Profile";
    expect(unscored(s).findings.entries.scopeIdentity).toBe("mismatch");
  });

  it("keeps metadata quality independent from known configuration comparisons", () => {
    for (const field of ["profile", "entries", "payloadLogging", "gatewayRules"] as const) {
      const s = single(); s[field].state = "partial";
      const e = scored(s);
      expect(e.decision).toMatchObject({ score: 100, confidence: 1 });
      expect(e.findings.dataQuality).toBe("partial");
      expect(e.degraded[0]!.confidence_penalty).toBe(0);
    }
    const s = single(); s.profile.type = "unknown"; s.entries.records[0]!.type = "unknown";
    expect(scored(s).decision).toMatchObject({ score: 100, confidence: 1 });
    expect(scored(s).findings.dataQuality).toBe("partial");
  });

  it("recognizes other metadata categories while preserving unknowns even on excluded rows", () => {
    const s = single(); s.profile.type = "other"; s.entries.records[0]!.type = "other";
    s.gatewayRules.records = [{ ...matchedRule(), action: "other", enabled: false }];
    expect(scored(s).findings.dataQuality).toBe("complete");
    s.gatewayRules.records[0]!.action = "unknown";
    expect(scored(s).findings.dataQuality).toBe("partial");
    s.gatewayRules.records[0]!.action = "other";
    s.entries.records.push({ alias: "disabled", type: "unknown", enabled: false, validation: "unknown" });
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 100, confidence: 1 / 2 });
    expect(e.findings.entries.records[0]!.comparison).toBe("not_applicable");
    expect(e.findings.dataQuality).toBe("partial");
  });

  it("rounds only the share and keeps exact eligible-row coverage", () => {
    const s = single();
    s.entries.records = [
      { alias: "a", type: "custom", enabled: true, validation: "configured" },
      { alias: "b", type: "custom", enabled: true, validation: "none" },
      { alias: "c", type: "custom", enabled: true, validation: "none" },
      { alias: "d", type: "custom", enabled: null, validation: "configured" },
    ];
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 33.33, confidence: 3 / 4 });
    expect(e.findings.summary.validationConfiguredEntries).toBe(2);
  });

  it("canonicalizes both collections and every reference list without mutating or consulting a wall clock", () => {
    const s = base(), before = structuredClone(s);
    const a = scored(s);
    const reversed = structuredClone(s);
    reversed.entries.records.reverse(); reversed.gatewayRules.records.reverse();
    for (const r of reversed.gatewayRules.records) r.profileReferences.aliases.reverse();
    expect(scored(reversed)).toEqual(a); expect(s).toEqual(before);
    const later = assessDlpProfileConfiguration(s, () => new Date("2099-12-31T23:59:59Z"));
    if (later.kind !== "validated_candidate") throw Error("Expected scored report");
    expect({ ...later.envelope, generated_at: a.generated_at }).toEqual(a);
    for (const capturedAt of [1, 4_102_444_800]) {
      const input = single(); input.capturedAt = capturedAt;
      expect(scored(input).findings.capturedAt).toBe(capturedAt);
    }
  });

  it("rejects contradictory unavailable sources and nonfound lookup metadata", () => {
    const s = base();
    const invalid: unknown[] = [
      { ...s, profile: { ...s.profile, state: "unavailable" } },
      { ...s, profile: { state: "unavailable", outcome: "confirmed_absent", returnedAlias: null, type: "unknown" } },
      { ...s, profile: { ...s.profile, outcome: "confirmed_absent" } },
      { ...s, profile: { ...s.profile, outcome: "unknown", returnedAlias: null } },
      { ...s, profile: { ...s.profile, returnedAlias: null } },
      { ...s, entries: { ...s.entries, state: "unavailable" } },
      { ...s, entries: { state: "unavailable", profileAlias: "profile", records: [] } },
      { ...s, payloadLogging: { ...s.payloadLogging, state: "unavailable" } },
      { ...s, gatewayRules: { ...s.gatewayRules, state: "unavailable" } },
      { ...s, gatewayRules: { state: "complete", records: [{ ...matchedRule(), profileReferences: { state: "unavailable", aliases: ["profile"] } }] } },
    ];
    for (const raw of invalid) expect(DlpProfileConfigurationInput.safeParse(raw).success).toBe(false);
  });

  it("rejects duplicate observations and references without rejecting aliases in separate namespaces", () => {
    const s = base();
    expect(DlpProfileConfigurationInput.safeParse(s).success).toBe(true);
    for (const raw of [
      { ...s, entries: { ...s.entries, records: [s.entries.records[0], s.entries.records[0]] } },
      { ...s, gatewayRules: { ...s.gatewayRules, records: [matchedRule(), matchedRule()] } },
      { ...s, gatewayRules: { ...s.gatewayRules, records: [{ ...matchedRule(), profileReferences: { state: "partial", aliases: ["profile", "profile"] } }] } },
    ]) expect(DlpProfileConfigurationInput.safeParse(raw).success).toBe(false);
  });

  it("requires fields and strict objects at every observation boundary", () => {
    const s = single(); s.gatewayRules.records = [matchedRule()];
    const remove = (o: object, key: string) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== key));
    for (const key of Object.keys(s)) expect(DlpProfileConfigurationInput.safeParse(remove(s, key)).success).toBe(false);
    for (const [field, obj] of [["profile", s.profile], ["entries", s.entries], ["payloadLogging", s.payloadLogging], ["gatewayRules", s.gatewayRules]] as const) {
      for (const key of Object.keys(obj)) expect(DlpProfileConfigurationInput.safeParse({ ...s, [field]: remove(obj, key) }).success).toBe(false);
      expect(DlpProfileConfigurationInput.safeParse({ ...s, [field]: { ...obj, extra: "unsupported" } }).success).toBe(false);
    }
    for (const key of Object.keys(s.entries.records[0]!)) expect(DlpProfileConfigurationInput.safeParse({
      ...s, entries: { ...s.entries, records: [remove(s.entries.records[0]!, key)] },
    }).success).toBe(false);
    for (const key of Object.keys(matchedRule())) expect(DlpProfileConfigurationInput.safeParse({
      ...s, gatewayRules: { ...s.gatewayRules, records: [remove(matchedRule(), key)] },
    }).success).toBe(false);
    for (const profileReferences of [{ aliases: [] }, { state: "complete" }, { state: "complete", aliases: [], extra: "unsupported" }]) {
      expect(DlpProfileConfigurationInput.safeParse({ ...s, gatewayRules: { state: "complete", records: [{ ...matchedRule(), profileReferences }] } }).success).toBe(false);
    }
    for (const raw of [
      { ...s, rawPayload: "synthetic-unsupported" },
      { ...s, entries: { ...s.entries, records: [{ ...s.entries.records[0], pattern: "synthetic-unsupported" }] } },
      { ...s, gatewayRules: { ...s.gatewayRules, records: [{ ...matchedRule(), traffic: "synthetic-unsupported" }] } },
      { ...s, payloadLogging: { ...s.payloadLogging, public_key: "synthetic-unsupported" } },
    ]) expect(DlpProfileConfigurationInput.safeParse(raw).success).toBe(false);
  });

  it("rejects invalid aliases, scalar values and over-bound supplied selections", () => {
    for (const alias of ["", "x".repeat(49), "contains space", "name@example", "slash/path", "á"]) {
      const s = single(); s.profileAlias = alias;
      expect(DlpProfileConfigurationInput.safeParse(s).success).toBe(false);
    }
    for (const capturedAt of [0, -1, 1.5, 4_102_444_801, NaN, Infinity, "1000"]) {
      expect(DlpProfileConfigurationInput.safeParse({ ...single(), capturedAt }).success).toBe(false);
    }
    for (const precedence of [-1, 0.5, 2_147_483_648, Infinity, "1"]) {
      const s = single();
      expect(DlpProfileConfigurationInput.safeParse({ ...s, gatewayRules: { state: "complete", records: [{ ...matchedRule(), precedence }] } }).success).toBe(false);
    }
    const s = single();
    expect(DlpProfileConfigurationInput.safeParse({ ...s, entries: { ...s.entries,
      records: Array.from({ length: 9 }, (_, i) => ({ ...s.entries.records[0], alias: "e" + i })) } }).success).toBe(false);
    expect(DlpProfileConfigurationInput.safeParse({ ...s, gatewayRules: { state: "complete",
      records: Array.from({ length: 9 }, (_, i) => ({ ...matchedRule(), alias: "r" + i })) } }).success).toBe(false);
    for (const state of ["complete", "partial"] as const) expect(DlpProfileConfigurationInput.safeParse({
      ...s, gatewayRules: { state: "complete", records: [{ ...matchedRule(), profileReferences: { state, aliases: ["a", "b", "c", "d", "e"] } }] },
    }).success).toBe(false);
    for (const enabled of ["true", 0, undefined]) expect(DlpProfileConfigurationInput.safeParse({
      ...s, entries: { ...s.entries, records: [{ ...s.entries.records[0], enabled }] },
    }).success).toBe(false);
  });

  it("recomputes every derived field and rejects forged canonical order, counts or witnesses", () => {
    const mutations: Array<(f: Findings) => void> = [
      f => { f.profile.identity = "mismatch"; }, f => { f.entries.scopeIdentity = "unknown"; },
      f => { f.entries.records[0]!.comparison = "unknown"; }, f => { f.entries.records[0]!.comparisonReason = "enabled_unknown"; },
      f => { f.entries.records.reverse(); }, f => { f.gatewayRules.records.reverse(); },
      f => { f.gatewayRules.records[0]!.profileReferences.aliases.reverse(); },
      f => { f.gatewayRules.records[0]!.profileMembership = "other_profiles"; },
      f => { f.gatewayRules.records[0]!.association = "does_not_match"; },
      f => { f.gatewayRules.records[0]!.associationReason = "rule_disabled"; },
      f => { f.gatewayPresence.state = "unknown"; }, f => { f.gatewayPresence.reason = "incomplete_selection"; },
      f => { f.gatewayPresence.matchingRuleIndexes = [1]; }, f => { f.gatewayPresence.unresolvedRuleIndexes = [0]; },
      f => { f.validationConfiguredSharePercent = 100; }, f => { f.entryComparisonCoverage = 1; }, f => { f.dataQuality = "partial"; },
    ];
    for (const key of Object.keys(expected().summary) as Array<keyof Findings["summary"]>) {
      mutations.push(f => { f.summary[key] = f.summary[key] === 0 ? 1 : 0; });
    }
    for (const mutate of mutations) { const f = expected(); mutate(f); expect(DlpProfileConfigurationFindings.safeParse(f).success).toBe(false); }
    const extra = { ...expected(), extra: "unsupported" };
    expect(DlpProfileConfigurationFindings.safeParse(extra).success).toBe(false);
  });

  it("measures full maximum-cardinality dense, sparse, mixed and unscored evidence without trimming", () => {
    const alias = (prefix: string) => prefix.padEnd(48, "x");
    const dense = single();
    dense.scopeAlias = alias("scope"); dense.profileAlias = alias("profile"); dense.capturedAt = 4_102_444_800;
    dense.profile.returnedAlias = dense.profileAlias; dense.entries.profileAlias = dense.profileAlias;
    dense.entries.records = Array.from({ length: 8 }, (_, i) => ({
      alias: alias("entry" + i), type: i % 2 ? "predefined" : "custom", enabled: true, validation: i % 2 ? "none" : "configured",
    }));
    dense.gatewayRules.records = Array.from({ length: 8 }, (_, i) => ({
      alias: alias("rule" + i), enabled: true, httpFilter: true,
      profileReferences: { state: "complete", aliases: [alias("z" + i), dense.profileAlias, alias("a" + i), alias("b" + i)] },
      action: i % 2 ? "block" : "audit", precedence: 2_147_483_647,
    }));
    const a = scored(dense);
    expect(a.decision).toMatchObject({ score: 50, confidence: 1 });
    expect(a.findings.summary).toMatchObject({ entries: 8, gatewayRules: 8, focalProfileReferences: 8, enabledHttpReferences: 8,
      comparableEntries: 8, comparableConfiguredEntries: 4, comparableUnconfiguredEntries: 4 });
    expect(a.findings.gatewayRules.records.every(r => r.profileReferences.aliases.length === 4)).toBe(true);
    const degradedDense = structuredClone(dense);
    degradedDense.profile.state = "partial"; degradedDense.entries.state = "partial";
    degradedDense.payloadLogging.state = "partial"; degradedDense.gatewayRules.state = "partial";
    for (const r of degradedDense.gatewayRules.records) r.profileReferences.state = "partial";
    const b = scored(degradedDense);
    expect(b.decision).toMatchObject({ score: 50, confidence: 1 });
    expect(b.findings.summary).toEqual(a.findings.summary);
    const sparse = structuredClone(dense);
    sparse.profile.type = "unknown"; sparse.entries.state = "partial";
    sparse.payloadLogging = { state: "unavailable", enabled: null, publicKeyConfigured: null };
    for (const [i, e] of sparse.entries.records.entries()) {
      e.type = "unknown"; if (i !== 0) { e.enabled = null; e.validation = "unknown"; }
    }
    for (const r of sparse.gatewayRules.records) {
      r.enabled = null; r.httpFilter = null; r.profileReferences = { state: "unavailable", aliases: [] };
      r.action = "unknown"; r.precedence = null;
    }
    const c = scored(sparse);
    expect(c.decision).toMatchObject({ score: 100, confidence: 1 / 8 });
    expect(c.findings.summary).toMatchObject({ entries: 8, unknownEnabledEntries: 7, unknownValidationEntries: 7,
      comparableEntries: 1, gatewayRules: 8, unknownProfileReferences: 8, unknownHttpReferences: 8 });
    const mixed = structuredClone(dense);
    mixed.entries.records[2]!.enabled = false;
    mixed.entries.records[3]!.enabled = null;
    mixed.entries.records[4]!.validation = "unknown";
    mixed.entries.records[5]!.type = "unknown";
    const mr = mixed.gatewayRules.records;
    mr[0]!.profileReferences.state = "partial";
    mr[1]!.profileReferences.aliases = [alias("other1"), alias("other2"), alias("other3"), alias("other4")];
    mr[2]!.profileReferences = { state: "complete", aliases: [] };
    mr[3]!.profileReferences = { state: "unavailable", aliases: [] }; mr[3]!.enabled = false; mr[3]!.httpFilter = null;
    mr[4]!.profileReferences = { state: "partial", aliases: [alias("other1"), alias("other2"), alias("other3"), alias("other4")] };
    mr[5]!.enabled = null;
    mr[6]!.httpFilter = null;
    mr[7]!.httpFilter = false; mr[7]!.action = "unknown";
    const d = scored(mixed);
    expect(d.decision).toMatchObject({ score: 40, confidence: 5 / 8 });
    expect(d.findings.summary).toMatchObject({ entries: 8, comparableEntries: 5, comparableConfiguredEntries: 2,
      gatewayRules: 8, enabledHttpReferences: 1, excludedHttpReferences: 4, unknownHttpReferences: 3 });
    const unresolved = structuredClone(dense); unresolved.profile.returnedAlias = alias("wrong");
    const f = unscored(unresolved).findings;
    expect(f.summary).toEqual({ ...a.findings.summary, comparableEntries: 0, comparableConfiguredEntries: 0, comparableUnconfiguredEntries: 0 });
    expect(f.gatewayRules).toEqual(a.findings.gatewayRules);
    expect(f.gatewayPresence).toEqual(a.findings.gatewayPresence);
    expect(f.entries.records).toHaveLength(8);
    const unscoredObject = { protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: f };
    const measured = {
      tool: TOOL, entries: 8, gatewayRules: 8, profileReferencesPerRule: 4, aliasLength: 48,
      inputBytes: bytes(dense), denseBytes: bytes(a), degradedDenseBytes: bytes(b), sparseBytes: bytes(c),
      mixedBytes: bytes(d), unscoredBytes: bytes(unscoredObject), providerCalls: 0, providerCallBasis: "source_review_only",
    };
    for (const value of [measured.denseBytes, measured.degradedDenseBytes, measured.sparseBytes, measured.mixedBytes, measured.unscoredBytes]) expect(value).toBeLessThanOrEqual(20_000);
    process.stdout.write("HUGR_DLP_PROFILE_CONFIGURATION_BOUND " + JSON.stringify(measured) + "\n");
  });
});
