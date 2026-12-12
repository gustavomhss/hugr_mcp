import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import {
  TOOL, WafGroupConfigurationInput, WafGroupConfigurationFindings, assessWafGroupConfiguration,
} from "./snapshot.js";

type Input = z.infer<typeof WafGroupConfigurationInput>;
type Findings = z.infer<typeof WafGroupConfigurationFindings>;
const now = () => new Date("2026-01-01T00:00:00Z");
const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value), "utf8");
const base = (): Input => ({
  scopeAlias: "scope", zoneAlias: "zone", packageAlias: "package", capturedAt: 1000, basis: "supplied_waf_group_configuration",
  packageLookup: {
    state: "complete", outcome: "found", returnedZoneAlias: "zone", returnedPackageAlias: "package",
    actionMode: "block", detectionMode: "traditional", sensitivity: "medium", modifiedAt: 800,
  },
  groups: { state: "complete", zoneAlias: "zone", packageAlias: "package", records: [
    { alias: "c", packageAlias: "package", mode: "default_off", reportedRuleCount: 2, modifiedAt: 1100 },
    { alias: "a", packageAlias: "package", mode: "on", reportedRuleCount: 0, modifiedAt: 900 },
    { alias: "b", packageAlias: "package", mode: "off", reportedRuleCount: 1, modifiedAt: 1000 },
  ] },
  rulesets: { state: "complete", zoneAlias: "zone", records: [
    { alias: "b", kind: "custom", phase: "other", versionAlias: "version_b", updatedAt: 1200 },
    { alias: "a", kind: "managed", phase: "managed_firewall", versionAlias: "version_a", updatedAt: 900 },
  ] },
  overrides: { state: "complete", zoneAlias: "zone", records: [
    { alias: "b", paused: true, urlPatternCount: 0, overriddenRuleCount: 100, rewrittenActionCount: 200 },
    { alias: "a", paused: false, urlPatternCount: 1, overriddenRuleCount: 0, rewrittenActionCount: 0 },
  ] },
});
// Complete handwritten result; the analyzer never supplies this expectation.
const expected = (): Findings => ({
  scopeAlias: "scope", zoneAlias: "zone", packageAlias: "package", capturedAt: 1000, basis: "supplied_waf_group_configuration",
  packageLookup: {
    state: "complete", outcome: "found", returnedZoneAlias: "zone", returnedPackageAlias: "package",
    actionMode: "block", detectionMode: "traditional", sensitivity: "medium", modifiedAt: 800,
    zoneIdentity: "matched", packageIdentity: "matched", modifiedOffsetSeconds: -200,
  },
  groups: { state: "complete", zoneAlias: "zone", packageAlias: "package", records: [
    { alias: "a", packageAlias: "package", mode: "on", reportedRuleCount: 0, modifiedAt: 900,
      packageMembership: "focal_package", modifiedOffsetSeconds: -100, comparison: "reported_on", comparisonReason: "comparable" },
    { alias: "b", packageAlias: "package", mode: "off", reportedRuleCount: 1, modifiedAt: 1000,
      packageMembership: "focal_package", modifiedOffsetSeconds: 0, comparison: "reported_off", comparisonReason: "comparable" },
    { alias: "c", packageAlias: "package", mode: "default_off", reportedRuleCount: 2, modifiedAt: 1100,
      packageMembership: "focal_package", modifiedOffsetSeconds: 100, comparison: "reported_default_off", comparisonReason: "comparable" },
  ], zoneIdentity: "matched", packageIdentity: "matched" },
  rulesets: { state: "complete", zoneAlias: "zone", records: [
    { alias: "a", kind: "managed", phase: "managed_firewall", versionAlias: "version_a", updatedAt: 900, updatedOffsetSeconds: -100 },
    { alias: "b", kind: "custom", phase: "other", versionAlias: "version_b", updatedAt: 1200, updatedOffsetSeconds: 200 },
  ], zoneIdentity: "matched" },
  overrides: { state: "complete", zoneAlias: "zone", records: [
    { alias: "a", paused: false, urlPatternCount: 1, overriddenRuleCount: 0, rewrittenActionCount: 0 },
    { alias: "b", paused: true, urlPatternCount: 0, overriddenRuleCount: 100, rewrittenActionCount: 200 },
  ], zoneIdentity: "matched" },
  summary: {
    groups: 3, rawOnGroups: 1, rawOffGroups: 1, rawDefaultOffGroups: 1, rawOtherModeGroups: 0, rawUnknownModeGroups: 0,
    focalPackageGroups: 3, otherPackageGroups: 0, unknownPackageGroups: 0,
    comparableGroups: 3, comparableOnGroups: 1, comparableOffGroups: 1, comparableDefaultOffGroups: 1, unresolvedGroups: 0,
    rulesets: 2, managedKindRulesets: 1, customKindRulesets: 1, otherKindRulesets: 0, unknownKindRulesets: 0,
    managedPhaseRulesets: 1, customPhaseRulesets: 0, otherPhaseRulesets: 1, unknownPhaseRulesets: 0,
    overrides: 2, pausedOverrides: 1, unpausedOverrides: 1, unknownPausedOverrides: 0,
  },
  disabledModeSharePercent: 66.67, groupComparisonCoverage: 1, dataQuality: "complete",
});
const single = (): Input => {
  const s = base();
  s.groups.records = [{ alias: "a", packageAlias: "package", mode: "off", reportedRuleCount: 0, modifiedAt: 900 }];
  return s;
};
const noPackage = (state: Input["packageLookup"]["state"], outcome: "confirmed_absent" | "unknown"): Input["packageLookup"] => ({
  state, outcome, returnedZoneAlias: null, returnedPackageAlias: null,
  actionMode: "unknown", detectionMode: "unknown", sensitivity: "unknown", modifiedAt: null,
});
function scored(raw: unknown = base()) {
  const result = assessWafGroupConfiguration(raw, now);
  if (result.kind !== "validated_candidate") throw Error("Expected comparable supplied group modes");
  const checked = prepareQualifiedEnvelope(TOOL, result.envelope, WafGroupConfigurationFindings);
  if (!checked.ok) throw Error(checked.reason);
  expect(checked.envelope).toEqual(result.envelope);
  return checked.envelope;
}
function unscored(raw: unknown) {
  const result = assessWafGroupConfiguration(raw, now);
  if (result.kind !== "not_scored") throw Error("Expected complete unscored observations");
  expect(WafGroupConfigurationFindings.safeParse(result.findings).success).toBe(true);
  return result;
}
function findings(raw: unknown): Findings {
  const result = assessWafGroupConfiguration(raw, now);
  return result.kind === "validated_candidate" ? result.envelope.findings : result.findings;
}

describe(TOOL, () => {
  it("matches a complete handwritten oracle without merging off and default_off observations", () => {
    const e = scored();
    expect(e.findings).toEqual(expected());
    expect(e.decision).toMatchObject({ score: 66.67, confidence: 1, counts: expected().summary });
    expect(e.degraded).toEqual([]);
    expect(e.impact.affected_resources).toEqual(["b", "c"]);
    expect(e.join.sources.map(s => [s.source, s.status, s.records])).toEqual([
      ["supplied_package_lookup", "ok", 1], ["supplied_rule_groups", "ok", 3],
      ["supplied_rulesets", "ok", 2], ["supplied_waf_overrides", "ok", 2],
    ]);
    expect(e.next_actions.every(a => a.mutating === false && a.command === "" && a.api_call === "")).toBe(true);
  });

  it("preserves the complete unresolved oracle and independent context for mismatched lookup scope", () => {
    const s = base(); s.packageLookup.returnedZoneAlias = "wrong"; s.packageLookup.returnedPackageAlias = null;
    const f = expected();
    f.packageLookup.returnedZoneAlias = "wrong"; f.packageLookup.returnedPackageAlias = null;
    f.packageLookup.zoneIdentity = "mismatch"; f.packageLookup.packageIdentity = "unknown";
    f.groups.records = [
      { alias: "a", packageAlias: "package", mode: "on", reportedRuleCount: 0, modifiedAt: 900,
        packageMembership: "focal_package", modifiedOffsetSeconds: -100, comparison: "unknown", comparisonReason: "package_zone_mismatch" },
      { alias: "b", packageAlias: "package", mode: "off", reportedRuleCount: 1, modifiedAt: 1000,
        packageMembership: "focal_package", modifiedOffsetSeconds: 0, comparison: "unknown", comparisonReason: "package_zone_mismatch" },
      { alias: "c", packageAlias: "package", mode: "default_off", reportedRuleCount: 2, modifiedAt: 1100,
        packageMembership: "focal_package", modifiedOffsetSeconds: 100, comparison: "unknown", comparisonReason: "package_zone_mismatch" },
    ];
    f.summary.comparableGroups = 0; f.summary.comparableOnGroups = 0;
    f.summary.comparableOffGroups = 0; f.summary.comparableDefaultOffGroups = 0; f.summary.unresolvedGroups = 3;
    f.disabledModeSharePercent = null; f.groupComparisonCoverage = 0; f.dataQuality = "partial";
    expect(unscored(s)).toEqual({ kind: "not_scored", reason: "insufficient_evidence", findings: f });
  });

  const gateCases: Array<[string, (s: Input) => void]> = [
    ["package_unavailable", s => { s.packageLookup = noPackage("unavailable", "unknown"); s.groups.zoneAlias = "wrong"; s.groups.records[0]!.mode = "unknown"; }],
    ["package_absent", s => { s.packageLookup = noPackage("complete", "confirmed_absent"); s.groups.zoneAlias = "wrong"; s.groups.records[0]!.mode = "unknown"; }],
    ["package_lookup_unknown", s => { s.packageLookup = noPackage("partial", "unknown"); s.groups.zoneAlias = "wrong"; s.groups.records[0]!.mode = "unknown"; }],
    ["package_zone_mismatch", s => { s.packageLookup.returnedZoneAlias = "wrong"; s.packageLookup.returnedPackageAlias = null; }],
    ["package_identity_mismatch", s => { s.packageLookup.returnedZoneAlias = null; s.packageLookup.returnedPackageAlias = "wrong"; }],
    ["package_zone_unknown", s => { s.packageLookup.returnedZoneAlias = null; }],
    ["package_identity_unknown", s => { s.packageLookup.returnedPackageAlias = null; }],
    ["group_collection_zone_mismatch", s => { s.groups.zoneAlias = "wrong"; s.groups.packageAlias = null; }],
    ["group_collection_package_mismatch", s => { s.groups.zoneAlias = null; s.groups.packageAlias = "wrong"; }],
    ["group_collection_zone_unknown", s => { s.groups.zoneAlias = null; }],
    ["group_collection_package_unknown", s => { s.groups.packageAlias = null; }],
    ["group_package_mismatch", s => { s.groups.records[0]!.packageAlias = "wrong"; s.groups.records[0]!.mode = "unknown"; }],
    ["group_package_unknown", s => { s.groups.records[0]!.packageAlias = null; s.groups.records[0]!.mode = "unknown"; }],
    ["group_mode_unknown", s => { s.groups.records[0]!.mode = "unknown"; }],
    ["group_mode_other", s => { s.groups.records[0]!.mode = "other"; }],
    ["comparable", () => {}],
  ];
  it.each(gateCases)("uses the frozen first-applicable reason %s", (reason, mutate) => {
    const s = single(); mutate(s);
    const f = findings(s);
    expect(f.groups.records[0]!.comparisonReason).toBe(reason);
    expect(f.groups.records[0]!.comparison).toBe(reason === "comparable" ? "reported_off" : "unknown");
    expect(f.groupComparisonCoverage).toBe(reason === "comparable" ? 1 : 0);
    expect(f.disabledModeSharePercent).toBe(reason === "comparable" ? 100 : null);
    expect(f.rulesets).toEqual(expected().rulesets);
    expect(f.overrides).toEqual(expected().overrides);
  });

  it("keeps collection and row identities independent when an earlier package gate blocks interpretation", () => {
    const s = base(); s.packageLookup.returnedZoneAlias = "wrong_zone";
    s.groups.zoneAlias = null; s.groups.packageAlias = "wrong_collection";
    s.groups.records[0]!.packageAlias = "wrong_row"; s.groups.records[1]!.packageAlias = null;
    const f = unscored(s).findings;
    expect(f.packageLookup).toMatchObject({ zoneIdentity: "mismatch", packageIdentity: "matched" });
    expect(f.groups).toMatchObject({ zoneIdentity: "unknown", packageIdentity: "mismatch" });
    expect(f.groups.records.map(r => [r.packageMembership, r.mode, r.comparisonReason])).toEqual([
      ["unknown", "on", "package_zone_mismatch"], ["focal_package", "off", "package_zone_mismatch"],
      ["other_package", "default_off", "package_zone_mismatch"],
    ]);
    expect(f.summary).toMatchObject({ rawOnGroups: 1, rawOffGroups: 1, rawDefaultOffGroups: 1,
      focalPackageGroups: 1, otherPackageGroups: 1, unknownPackageGroups: 1, comparableGroups: 0, unresolvedGroups: 3 });
  });

  it("retains complete explicit package absence without changing supplied group or context facts", () => {
    const s = base(); s.packageLookup = noPackage("complete", "confirmed_absent");
    const f = unscored(s).findings;
    expect(f.packageLookup).toMatchObject({ zoneIdentity: "confirmed_absent", packageIdentity: "confirmed_absent", modifiedOffsetSeconds: null });
    expect(f.groups.records.map(r => r.comparisonReason)).toEqual(["package_absent", "package_absent", "package_absent"]);
    expect(f.summary).toMatchObject({ rawOnGroups: 1, rawOffGroups: 1, rawDefaultOffGroups: 1, comparableGroups: 0 });
    expect(f).toMatchObject({ dataQuality: "complete", groupComparisonCoverage: 0, disabledModeSharePercent: null });
    expect(f.rulesets).toEqual(expected().rulesets);
    expect(f.overrides).toEqual(expected().overrides);
    s.packageLookup.state = "partial";
    expect(unscored(s).findings.dataQuality).toBe("partial");
  });

  it("keeps genuinely known zero separate from no denominator", () => {
    const s = single(); s.groups.records[0]!.mode = "on";
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
    expect(e.findings.groups.records[0]).toMatchObject({ mode: "on", reportedRuleCount: 0, comparison: "reported_on" });
    expect(e.impact.affected_resources).toEqual([]);
    expect(e.next_actions).toEqual([]);
    s.groups.records[0]!.mode = "other";
    expect(unscored(s).findings).toMatchObject({ disabledModeSharePercent: null, groupComparisonCoverage: 0 });
  });

  it("uses only supported identity-matched modes in the share while preserving raw mode totals", () => {
    const s = single();
    s.groups.records = [
      { alias: "a", packageAlias: "package", mode: "on", reportedRuleCount: 0, modifiedAt: 1000 },
      { alias: "b", packageAlias: "package", mode: "off", reportedRuleCount: 1, modifiedAt: 1000 },
      { alias: "c", packageAlias: "package", mode: "default_off", reportedRuleCount: 2, modifiedAt: 1000 },
      { alias: "d", packageAlias: "package", mode: "other", reportedRuleCount: 3, modifiedAt: 1000 },
      { alias: "e", packageAlias: "package", mode: "unknown", reportedRuleCount: 4, modifiedAt: 1000 },
      { alias: "f", packageAlias: "other", mode: "off", reportedRuleCount: 5, modifiedAt: 1000 },
      { alias: "g", packageAlias: null, mode: "default_off", reportedRuleCount: 6, modifiedAt: 1000 },
    ];
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 66.67, confidence: 3 / 7 });
    expect(e.findings.summary).toMatchObject({ groups: 7, rawOnGroups: 1, rawOffGroups: 2, rawDefaultOffGroups: 2,
      rawOtherModeGroups: 1, rawUnknownModeGroups: 1, focalPackageGroups: 5, otherPackageGroups: 1,
      unknownPackageGroups: 1, comparableGroups: 3, comparableOnGroups: 1, comparableOffGroups: 1,
      comparableDefaultOffGroups: 1, unresolvedGroups: 4 });
    expect(e.impact.affected_resources).toEqual(["b", "c"]);
    expect(e.findings.groups.records.map(r => r.reportedRuleCount)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it("compares explicit supplied observations under partial sources without extrapolating missing groups", () => {
    const s = base(); s.packageLookup.state = "partial"; s.groups.state = "partial";
    s.rulesets.state = "partial"; s.overrides.state = "partial";
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 66.67, confidence: 1, verdict: "partial_waf_group_configuration" });
    expect(e.findings.summary).toEqual(expected().summary);
    expect(e.findings.dataQuality).toBe("partial");
    expect(e.degraded[0]!.confidence_penalty).toBe(0);
    expect(e.join.sources.every(s => s.status === "degraded")).toBe(true);
  });

  it("retains every raw ruleset category and its independent scope instead of filtering to managed rows", () => {
    const s = single(); s.rulesets.zoneAlias = "another_zone";
    s.rulesets.records = [
      { alias: "d", kind: "unknown", phase: "unknown", versionAlias: null, updatedAt: null },
      { alias: "c", kind: "other", phase: "other", versionAlias: "version_c", updatedAt: 1000 },
      { alias: "b", kind: "custom", phase: "managed_firewall", versionAlias: "version_b", updatedAt: 1100 },
      { alias: "a", kind: "managed", phase: "custom_firewall", versionAlias: "version_a", updatedAt: 900 },
    ];
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 100, confidence: 1 });
    expect(e.findings.rulesets.zoneIdentity).toBe("mismatch");
    expect(e.findings.rulesets.records.map(r => [r.alias, r.kind, r.phase, r.updatedOffsetSeconds])).toEqual([
      ["a", "managed", "custom_firewall", -100], ["b", "custom", "managed_firewall", 100],
      ["c", "other", "other", 0], ["d", "unknown", "unknown", null],
    ]);
    expect(e.findings.summary).toMatchObject({ rulesets: 4, managedKindRulesets: 1, customKindRulesets: 1,
      otherKindRulesets: 1, unknownKindRulesets: 1, managedPhaseRulesets: 1, customPhaseRulesets: 1,
      otherPhaseRulesets: 1, unknownPhaseRulesets: 1 });
  });

  it("keeps true, false, null, zero and unknown override observations independent of the group share", () => {
    const s = single(); s.overrides.zoneAlias = null;
    s.overrides.records = [
      { alias: "a", paused: true, urlPatternCount: 0, overriddenRuleCount: null, rewrittenActionCount: 2 },
      { alias: "b", paused: false, urlPatternCount: null, overriddenRuleCount: 0, rewrittenActionCount: 0 },
      { alias: "c", paused: null, urlPatternCount: 4, overriddenRuleCount: 5, rewrittenActionCount: null },
    ];
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 100, confidence: 1 });
    expect(e.findings.overrides).toEqual({ ...s.overrides, zoneIdentity: "unknown" });
    expect(e.findings.summary).toMatchObject({ overrides: 3, pausedOverrides: 1, unpausedOverrides: 1, unknownPausedOverrides: 1 });
    expect(e.findings.dataQuality).toBe("partial");
  });

  it("allows known other context labels without treating them as supported group modes", () => {
    const s = single(); s.packageLookup.actionMode = "other"; s.packageLookup.detectionMode = "other"; s.packageLookup.sensitivity = "other";
    for (const r of s.rulesets.records) { r.kind = "other"; r.phase = "other"; }
    expect(scored(s).findings.dataQuality).toBe("complete");
    s.groups.records[0]!.mode = "other";
    expect(unscored(s).findings).toMatchObject({ dataQuality: "partial", disabledModeSharePercent: null });
  });

  it("keeps contextual gaps separate from a fully comparable primary selection", () => {
    const mutations: Array<(s: Input) => void> = [
      s => { s.packageLookup.actionMode = "unknown"; }, s => { s.packageLookup.detectionMode = "unknown"; },
      s => { s.packageLookup.sensitivity = "unknown"; }, s => { s.packageLookup.modifiedAt = null; },
      s => { s.groups.records[0]!.reportedRuleCount = null; }, s => { s.groups.records[0]!.modifiedAt = null; },
      s => { s.rulesets.zoneAlias = "other"; }, s => { s.rulesets.zoneAlias = null; },
      s => { s.rulesets.records[0]!.kind = "unknown"; }, s => { s.rulesets.records[0]!.phase = "unknown"; },
      s => { s.rulesets.records[0]!.versionAlias = null; }, s => { s.rulesets.records[0]!.updatedAt = null; },
      s => { s.overrides.zoneAlias = "other"; }, s => { s.overrides.zoneAlias = null; },
      s => { s.overrides.records[0]!.paused = null; }, s => { s.overrides.records[0]!.urlPatternCount = null; },
      s => { s.overrides.records[0]!.overriddenRuleCount = null; }, s => { s.overrides.records[0]!.rewrittenActionCount = null; },
    ];
    for (const mutate of mutations) {
      const s = single(); mutate(s);
      const e = scored(s);
      expect(e.decision).toMatchObject({ score: 100, confidence: 1 });
      expect(e.findings.dataQuality).toBe("partial");
    }
  });

  it("preserves minimum/maximum epochs and signed offsets rather than excluding future observations", () => {
    const s = single(); s.capturedAt = 4_102_444_800;
    s.packageLookup.modifiedAt = 1; s.groups.records[0]!.modifiedAt = 1; s.rulesets.records[0]!.updatedAt = 1;
    const a = scored(s).findings;
    expect(a.packageLookup.modifiedOffsetSeconds).toBe(-4_102_444_799);
    expect(a.groups.records[0]!.modifiedOffsetSeconds).toBe(-4_102_444_799);
    expect(a.rulesets.records[1]!.updatedOffsetSeconds).toBe(-4_102_444_799);
    s.capturedAt = 1; s.packageLookup.modifiedAt = 4_102_444_800;
    s.groups.records[0]!.modifiedAt = 4_102_444_800; s.rulesets.records[0]!.updatedAt = 4_102_444_800;
    const b = scored(s).findings;
    expect(b.packageLookup.modifiedOffsetSeconds).toBe(4_102_444_799);
    expect(b.groups.records[0]!.modifiedOffsetSeconds).toBe(4_102_444_799);
    expect(b.rulesets.records[1]!.updatedOffsetSeconds).toBe(4_102_444_799);
    expect(b.dataQuality).toBe("complete");
  });

  it("distinguishes complete empty collections from all unavailable sources without inventing zero scores", () => {
    const empty = base(); empty.groups.records = []; empty.rulesets.records = []; empty.overrides.records = [];
    const a = unscored(empty).findings;
    expect(a).toMatchObject({ dataQuality: "complete", disabledModeSharePercent: null, groupComparisonCoverage: null });
    expect(Object.values(a.summary).every(n => n === 0)).toBe(true);
    const absent = base(); absent.packageLookup = noPackage("unavailable", "unknown");
    absent.groups = { state: "unavailable", zoneAlias: null, packageAlias: null, records: [] };
    absent.rulesets = { state: "unavailable", zoneAlias: null, records: [] };
    absent.overrides = { state: "unavailable", zoneAlias: null, records: [] };
    const b = unscored(absent).findings;
    expect(b).toMatchObject({ dataQuality: "unavailable", disabledModeSharePercent: null, groupComparisonCoverage: null });
    expect(Object.values(b.summary).every(n => n === 0)).toBe(true);
    expect(b).not.toEqual(a);
  });

  it("retains unavailable optional context while continuing a known primary comparison", () => {
    const s = single();
    s.rulesets = { state: "unavailable", zoneAlias: null, records: [] };
    s.overrides = { state: "unavailable", zoneAlias: null, records: [] };
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 100, confidence: 1 });
    expect(e.findings).toMatchObject({ dataQuality: "partial", rulesets: { state: "unavailable", zoneIdentity: "unknown", records: [] },
      overrides: { state: "unavailable", zoneIdentity: "unknown", records: [] } });
    expect(e.join.sources.slice(2).map(s => [s.status, s.records])).toEqual([["degraded", 0], ["degraded", 0]]);
  });

  it("canonicalizes each namespace with case-sensitive identity and without mutating caller observations", () => {
    const s = base(); const before = structuredClone(s);
    const deepFreeze = (value: unknown): void => {
      if (value && typeof value === "object") { for (const child of Object.values(value)) deepFreeze(child); Object.freeze(value); }
    };
    deepFreeze(s);
    expect(scored(s).findings).toEqual(expected());
    expect(s).toEqual(before);
    const permuted = base(); permuted.groups.records.reverse(); permuted.rulesets.records.reverse(); permuted.overrides.records.reverse();
    expect(scored(permuted).findings).toEqual(expected());
    const wrongCase = single(); wrongCase.groups.records[0]!.packageAlias = "Package";
    expect(unscored(wrongCase).findings.groups.records[0]!.comparisonReason).toBe("group_package_mismatch");
    const crossNamespace = single(); crossNamespace.groups.records[0]!.alias = "a";
    expect(WafGroupConfigurationInput.safeParse(crossNamespace).success).toBe(true);
  });

  it("rejects duplicate aliases and all unavailable-source contradictions", () => {
    for (const name of ["groups", "rulesets", "overrides"] as const) {
      const duplicate = base(); duplicate[name].records[1]!.alias = duplicate[name].records[0]!.alias;
      expect(WafGroupConfigurationInput.safeParse(duplicate).success).toBe(false);
      const unavailable = base(); unavailable[name].state = "unavailable";
      expect(WafGroupConfigurationInput.safeParse(unavailable).success).toBe(false);
      unavailable[name].records = [];
      expect(WafGroupConfigurationInput.safeParse(unavailable).success).toBe(false);
    }
    const groupPackage = single(); groupPackage.groups = { state: "unavailable", zoneAlias: null, packageAlias: "package", records: [] };
    expect(WafGroupConfigurationInput.safeParse(groupPackage).success).toBe(false);
    for (const outcome of ["found", "confirmed_absent"] as const) {
      const s = single(); s.packageLookup = { ...noPackage("unavailable", "unknown"), outcome };
      expect(WafGroupConfigurationInput.safeParse(s).success).toBe(false);
    }
  });

  it("rejects metadata attached to nonfound lookups while allowing explicit unknown fields on found lookups", () => {
    for (const outcome of ["confirmed_absent", "unknown"] as const) {
      const variants: Array<Partial<Input["packageLookup"]>> = [
        { returnedZoneAlias: "zone" }, { returnedPackageAlias: "package" }, { actionMode: "block" },
        { detectionMode: "traditional" }, { sensitivity: "low" }, { modifiedAt: 1 },
      ];
      for (const variant of variants) {
        const s = single(); s.packageLookup = { ...noPackage("complete", outcome), ...variant };
        expect(WafGroupConfigurationInput.safeParse(s).success).toBe(false);
      }
    }
    const s = single(); s.packageLookup = { ...noPackage("complete", "unknown"), outcome: "found" };
    const f = unscored(s).findings;
    expect(f.packageLookup).toMatchObject({ outcome: "found", zoneIdentity: "unknown", packageIdentity: "unknown" });
    expect(f.groups.records[0]!.comparisonReason).toBe("package_zone_unknown");
  });

  it("requires every input field and rejects extra data at all object boundaries", () => {
    const s = single();
    const remove = (value: object, key: string) => Object.fromEntries(Object.entries(value).filter(([k]) => k !== key));
    for (const key of Object.keys(s)) expect(WafGroupConfigurationInput.safeParse(remove(s, key)).success).toBe(false);
    for (const name of ["packageLookup", "groups", "rulesets", "overrides"] as const) {
      for (const key of Object.keys(s[name])) expect(WafGroupConfigurationInput.safeParse({ ...s, [name]: remove(s[name], key) }).success).toBe(false);
      expect(WafGroupConfigurationInput.safeParse({ ...s, [name]: { ...s[name], extra: "unsupported" } }).success).toBe(false);
    }
    for (const name of ["groups", "rulesets", "overrides"] as const) {
      const row = s[name].records[0]!;
      for (const key of Object.keys(row)) expect(WafGroupConfigurationInput.safeParse({ ...s,
        [name]: { ...s[name], records: [remove(row, key)] },
      }).success).toBe(false);
      expect(WafGroupConfigurationInput.safeParse({ ...s,
        [name]: { ...s[name], records: [{ ...row, expression: "unsupported_synthetic_value" }] },
      }).success).toBe(false);
    }
    expect(WafGroupConfigurationInput.safeParse({ ...s, providerToken: "unsupported_synthetic_value" }).success).toBe(false);
  });

  it("rejects malformed aliases, times, counts, labels, booleans and over-bound arrays", () => {
    for (const alias of ["", "x".repeat(49), "white space", "name@example", "path/part", "á"]) {
      expect(WafGroupConfigurationInput.safeParse({ ...single(), zoneAlias: alias }).success).toBe(false);
    }
    for (const time of [0, -1, 1.5, 4_102_444_801, NaN, Infinity, "1000"]) {
      const s = single();
      expect(WafGroupConfigurationInput.safeParse({ ...s, capturedAt: time }).success).toBe(false);
      expect(WafGroupConfigurationInput.safeParse({ ...s, packageLookup: { ...s.packageLookup, modifiedAt: time } }).success).toBe(false);
      expect(WafGroupConfigurationInput.safeParse({ ...s, groups: { ...s.groups, records: [{ ...s.groups.records[0], modifiedAt: time }] } }).success).toBe(false);
      expect(WafGroupConfigurationInput.safeParse({ ...s, rulesets: { ...s.rulesets, records: [{ ...s.rulesets.records[0], updatedAt: time }] } }).success).toBe(false);
    }
    for (const count of [-1, 0.5, 2_147_483_648, NaN, Infinity, "0"]) {
      const s = single();
      expect(WafGroupConfigurationInput.safeParse({ ...s, groups: { ...s.groups, records: [{ ...s.groups.records[0], reportedRuleCount: count }] } }).success).toBe(false);
      for (const field of ["urlPatternCount", "overriddenRuleCount", "rewrittenActionCount"]) {
        expect(WafGroupConfigurationInput.safeParse({ ...s, overrides: { ...s.overrides,
          records: [{ ...s.overrides.records[0], [field]: count }] } }).success).toBe(false);
      }
    }
    for (const name of ["groups", "rulesets", "overrides"] as const) {
      const s = single();
      for (const state of ["complete", "partial"] as const) expect(WafGroupConfigurationInput.safeParse({ ...s,
        [name]: { ...s[name], state, records: Array.from({ length: 9 }, (_, i) => ({ ...s[name].records[0], alias: "row" + i })) },
      }).success).toBe(false);
    }
    const s = single();
    for (const mode of ["disabled", "ON", "", null, 0]) expect(WafGroupConfigurationInput.safeParse({
      ...s, groups: { ...s.groups, records: [{ ...s.groups.records[0], mode }] },
    }).success).toBe(false);
    for (const paused of ["false", 0, undefined]) expect(WafGroupConfigurationInput.safeParse({
      ...s, overrides: { ...s.overrides, records: [{ ...s.overrides.records[0], paused }] },
    }).success).toBe(false);
  });

  it("recomputes every derived count, identity, reason, order, offset, ratio and quality", () => {
    const mutations: Array<(f: Findings) => void> = [
      f => { f.packageLookup.zoneIdentity = "mismatch"; }, f => { f.packageLookup.packageIdentity = "unknown"; },
      f => { f.packageLookup.modifiedOffsetSeconds = 200; },
      f => { f.groups.zoneIdentity = "unknown"; }, f => { f.groups.packageIdentity = "mismatch"; },
      f => { f.groups.records[0]!.packageMembership = "other_package"; },
      f => { f.groups.records[0]!.modifiedOffsetSeconds = 100; },
      f => { f.groups.records[0]!.comparison = "reported_off"; },
      f => { f.groups.records[0]!.comparisonReason = "group_mode_unknown"; },
      f => { f.groups.records.reverse(); }, f => { f.rulesets.records.reverse(); }, f => { f.overrides.records.reverse(); },
      f => { f.rulesets.zoneIdentity = "unknown"; }, f => { f.overrides.zoneIdentity = "mismatch"; },
      f => { f.rulesets.records[0]!.updatedOffsetSeconds = 100; },
      f => { f.disabledModeSharePercent = 50; }, f => { f.groupComparisonCoverage = 0; }, f => { f.dataQuality = "partial"; },
      f => { f.packageLookup.outcome = "unknown"; }, f => { f.groups.state = "unavailable"; },
    ];
    for (const key of Object.keys(expected().summary) as Array<keyof Findings["summary"]>) {
      mutations.push(f => { f.summary[key] = f.summary[key] === 0 ? 1 : 0; });
    }
    for (const mutate of mutations) {
      const f = expected(); mutate(f);
      expect(WafGroupConfigurationFindings.safeParse(f).success).toBe(false);
    }
    expect(WafGroupConfigurationFindings.safeParse({ ...expected(), extra: true }).success).toBe(false);
    const incomplete = { ...expected(), groups: { ...expected().groups, records: expected().groups.records.slice(1) } };
    expect(WafGroupConfigurationFindings.safeParse(incomplete).success).toBe(false);
  });

  it("measures complete maximum-cardinality dense, sparse, mixed and unscored evidence without trimming", () => {
    const alias = (prefix: string) => prefix.padEnd(48, "x");
    const dense = single();
    dense.scopeAlias = alias("scope"); dense.zoneAlias = alias("zone"); dense.packageAlias = alias("package"); dense.capturedAt = 4_102_444_800;
    dense.packageLookup = {
      state: "complete", outcome: "found", returnedZoneAlias: dense.zoneAlias, returnedPackageAlias: dense.packageAlias,
      actionMode: "challenge", detectionMode: "traditional", sensitivity: "medium", modifiedAt: 1_000_000_000,
    };
    dense.groups = { state: "complete", zoneAlias: dense.zoneAlias, packageAlias: dense.packageAlias,
      records: Array.from({ length: 8 }, (_, i) => ({ alias: alias("g" + i), packageAlias: dense.packageAlias,
        mode: i % 3 === 0 ? "on" : i % 3 === 1 ? "off" : "default_off", reportedRuleCount: 2_147_483_647, modifiedAt: 1_000_000_000 })) };
    dense.rulesets = { state: "complete", zoneAlias: dense.zoneAlias,
      records: Array.from({ length: 8 }, (_, i) => ({ alias: alias("r" + i), kind: "managed", phase: "managed_firewall",
        versionAlias: alias("v" + i), updatedAt: 1_000_000_000 })) };
    dense.overrides = { state: "complete", zoneAlias: dense.zoneAlias,
      records: Array.from({ length: 8 }, (_, i) => ({ alias: alias("o" + i), paused: i % 2 === 1,
        urlPatternCount: 2_147_483_647, overriddenRuleCount: 2_147_483_647, rewrittenActionCount: 2_147_483_647 })) };
    const a = scored(dense);
    expect(a.decision).toMatchObject({ score: 62.5, confidence: 1 });
    expect(a.findings.summary).toMatchObject({ groups: 8, comparableGroups: 8, comparableOnGroups: 3,
      comparableOffGroups: 3, comparableDefaultOffGroups: 2, rulesets: 8, overrides: 8, pausedOverrides: 4, unpausedOverrides: 4 });
    expect(a.findings.dataQuality).toBe("complete");
    const degradedDense = structuredClone(dense);
    degradedDense.packageLookup.state = "partial"; degradedDense.groups.state = "partial";
    degradedDense.rulesets.state = "partial"; degradedDense.overrides.state = "partial";
    const b = scored(degradedDense);
    expect(b.decision).toMatchObject({ score: 62.5, confidence: 1 });
    expect(b.findings.summary).toEqual(a.findings.summary);
    const sparse = structuredClone(dense);
    sparse.packageLookup.actionMode = "unknown"; sparse.packageLookup.detectionMode = "unknown";
    sparse.packageLookup.sensitivity = "unknown"; sparse.packageLookup.modifiedAt = null;
    sparse.groups.state = "partial";
    for (const g of sparse.groups.records) { g.packageAlias = null; g.mode = "unknown"; g.reportedRuleCount = null; g.modifiedAt = null; }
    sparse.groups.records[0]!.packageAlias = sparse.packageAlias; sparse.groups.records[0]!.mode = "off";
    sparse.rulesets.state = "partial"; sparse.rulesets.zoneAlias = null;
    for (const r of sparse.rulesets.records) { r.kind = "unknown"; r.phase = "unknown"; r.versionAlias = null; r.updatedAt = null; }
    sparse.overrides.state = "partial"; sparse.overrides.zoneAlias = null;
    for (const o of sparse.overrides.records) { o.paused = null; o.urlPatternCount = null; o.overriddenRuleCount = null; o.rewrittenActionCount = null; }
    const c = scored(sparse);
    expect(c.decision).toMatchObject({ score: 100, confidence: 1 / 8 });
    expect(c.findings.summary).toMatchObject({ groups: 8, rawOffGroups: 1, rawUnknownModeGroups: 7,
      focalPackageGroups: 1, unknownPackageGroups: 7, comparableGroups: 1, comparableOffGroups: 1,
      unresolvedGroups: 7, rulesets: 8, unknownKindRulesets: 8, unknownPhaseRulesets: 8, overrides: 8, unknownPausedOverrides: 8 });
    const mixed = structuredClone(dense); mixed.groups.state = "partial";
    mixed.groups.records[3]!.mode = "unknown"; mixed.groups.records[3]!.reportedRuleCount = null; mixed.groups.records[3]!.modifiedAt = null;
    mixed.groups.records[4]!.mode = "other";
    mixed.groups.records[5]!.packageAlias = alias("other");
    mixed.groups.records[6]!.packageAlias = null;
    mixed.rulesets.records[0]!.kind = "unknown"; mixed.rulesets.records[0]!.versionAlias = null;
    mixed.overrides.zoneAlias = alias("another_zone"); mixed.overrides.records[0]!.paused = null;
    const d = scored(mixed);
    expect(d.decision).toMatchObject({ score: 75, confidence: 4 / 8 });
    expect(d.findings.summary).toMatchObject({ comparableGroups: 4, comparableOnGroups: 1, comparableOffGroups: 2,
      comparableDefaultOffGroups: 1, unresolvedGroups: 4, rulesets: 8, overrides: 8 });
    const unresolved = structuredClone(dense); unresolved.groups.packageAlias = alias("wrong_package");
    const f = unscored(unresolved).findings;
    expect(f.groups.records.map(g => g.comparisonReason)).toEqual(Array(8).fill("group_collection_package_mismatch"));
    expect(f.summary).toEqual({ ...a.findings.summary, comparableGroups: 0, comparableOnGroups: 0,
      comparableOffGroups: 0, comparableDefaultOffGroups: 0, unresolvedGroups: 8 });
    expect(f.rulesets).toEqual(a.findings.rulesets); expect(f.overrides).toEqual(a.findings.overrides);
    expect(f.groups.records).toHaveLength(8);
    const outer = { protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: f };
    const measured = {
      tool: TOOL, groups: 8, rulesets: 8, overrides: 8, aliasLength: 48,
      inputBytes: bytes(dense), denseBytes: bytes(a), degradedDenseBytes: bytes(b), sparseBytes: bytes(c),
      mixedBytes: bytes(d), unscoredBytes: bytes(outer), providerCalls: 0, providerCallBasis: "source_review_only",
    };
    for (const size of [measured.denseBytes, measured.degradedDenseBytes, measured.sparseBytes, measured.mixedBytes, measured.unscoredBytes]) {
      expect(size).toBeLessThanOrEqual(20_000);
    }
    process.stdout.write("HUGR_WAF_GROUP_CONFIGURATION_BOUND " + JSON.stringify(measured) + "\n");
  });
});
