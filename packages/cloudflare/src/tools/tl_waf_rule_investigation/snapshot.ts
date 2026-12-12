// Bounded review of supplied WAF configuration. No expressions, requests or live access.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, compare, pct, snapshotReport,
  type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "cf_waf_group_configuration_snapshot";
const nullableAlias = observationId.nullable();
const nullableTime = epochSeconds.nullable();
const reportedCount = z.number().int().min(0).max(2_147_483_647).nullable();
const groupMode = z.enum(["on", "off", "default_off", "other", "unknown"]);
const actionMode = z.enum(["block", "challenge", "simulate", "other", "unknown"]);
const detectionMode = z.enum(["traditional", "anomaly", "other", "unknown"]);
const sensitivity = z.enum(["low", "medium", "high", "other", "unknown"]);
const rulesetKind = z.enum(["managed", "custom", "other", "unknown"]);
const rulesetPhase = z.enum(["managed_firewall", "custom_firewall", "other", "unknown"]);
const context = {
  scopeAlias: observationId, zoneAlias: observationId, packageAlias: observationId,
  capturedAt: epochSeconds, basis: z.literal("supplied_waf_group_configuration"),
};
const packageLookup = z.strictObject({
  state: sourceState, outcome: z.enum(["found", "confirmed_absent", "unknown"]),
  returnedZoneAlias: nullableAlias, returnedPackageAlias: nullableAlias,
  actionMode, detectionMode, sensitivity, modifiedAt: nullableTime,
});
const group = z.strictObject({
  alias: observationId, packageAlias: nullableAlias, mode: groupMode,
  reportedRuleCount: reportedCount, modifiedAt: nullableTime,
});
const ruleset = z.strictObject({
  alias: observationId, kind: rulesetKind, phase: rulesetPhase,
  versionAlias: nullableAlias, updatedAt: nullableTime,
});
const override = z.strictObject({
  alias: observationId, paused: z.boolean().nullable(), urlPatternCount: reportedCount,
  overriddenRuleCount: reportedCount, rewrittenActionCount: reportedCount,
});

export const WafGroupConfigurationInput = z.strictObject({
  ...context, packageLookup,
  groups: z.strictObject({
    state: sourceState, zoneAlias: nullableAlias, packageAlias: nullableAlias, records: z.array(group).max(8),
  }),
  rulesets: z.strictObject({ state: sourceState, zoneAlias: nullableAlias, records: z.array(ruleset).max(8) }),
  overrides: z.strictObject({ state: sourceState, zoneAlias: nullableAlias, records: z.array(override).max(8) }),
}).superRefine((s, ctx) => {
  const p = s.packageLookup;
  if (p.state === "unavailable" && p.outcome !== "unknown") {
    ctx.addIssue({ code: "custom", path: ["packageLookup"], message: "Unavailable lookup must remain unknown" });
  }
  if (p.outcome !== "found" && (p.returnedZoneAlias !== null || p.returnedPackageAlias !== null
    || p.actionMode !== "unknown" || p.detectionMode !== "unknown" || p.sensitivity !== "unknown" || p.modifiedAt !== null)) {
    ctx.addIssue({ code: "custom", path: ["packageLookup"], message: "Nonfound lookup cannot assert identities or configuration metadata" });
  }
  for (const [name, source] of [["groups", s.groups], ["rulesets", s.rulesets], ["overrides", s.overrides]] as const) {
    if (source.state === "unavailable" && (source.zoneAlias !== null || source.records.length > 0)) {
      ctx.addIssue({ code: "custom", path: [name], message: "Unavailable collection must be empty with unknown scope" });
    }
    if (new Set(source.records.map(r => r.alias)).size !== source.records.length) {
      ctx.addIssue({ code: "custom", path: [name], message: "Duplicate alias within collection namespace" });
    }
  }
  if (s.groups.state === "unavailable" && s.groups.packageAlias !== null) {
    ctx.addIssue({ code: "custom", path: ["groups"], message: "Unavailable groups cannot assert a package scope" });
  }
});
type Input = z.infer<typeof WafGroupConfigurationInput>;
const scopeIdentity = z.enum(["matched", "mismatch", "unknown"]);
const lookupIdentity = z.enum(["matched", "mismatch", "confirmed_absent", "unknown"]);
const packageMembership = z.enum(["focal_package", "other_package", "unknown"]);
const groupComparison = z.enum(["reported_on", "reported_off", "reported_default_off", "unknown"]);
const groupReason = z.enum([
  "package_unavailable", "package_absent", "package_lookup_unknown", "package_zone_mismatch",
  "package_identity_mismatch", "package_zone_unknown", "package_identity_unknown",
  "group_collection_zone_mismatch", "group_collection_package_mismatch",
  "group_collection_zone_unknown", "group_collection_package_unknown",
  "group_package_mismatch", "group_package_unknown", "group_mode_unknown", "group_mode_other", "comparable",
]);
const offset = z.number().int().min(-4_102_444_799).max(4_102_444_799).nullable();
const groupFinding = group.extend({
  packageMembership, modifiedOffsetSeconds: offset, comparison: groupComparison, comparisonReason: groupReason,
});
const count = z.number().int().min(0).max(8);
const findingsShape = z.strictObject({
  ...context,
  packageLookup: packageLookup.extend({ zoneIdentity: lookupIdentity, packageIdentity: lookupIdentity, modifiedOffsetSeconds: offset }),
  groups: z.strictObject({
    state: sourceState, zoneAlias: nullableAlias, packageAlias: nullableAlias, records: z.array(groupFinding).max(8),
    zoneIdentity: scopeIdentity, packageIdentity: scopeIdentity,
  }),
  rulesets: z.strictObject({
    state: sourceState, zoneAlias: nullableAlias,
    records: z.array(ruleset.extend({ updatedOffsetSeconds: offset })).max(8), zoneIdentity: scopeIdentity,
  }),
  overrides: z.strictObject({
    state: sourceState, zoneAlias: nullableAlias, records: z.array(override).max(8), zoneIdentity: scopeIdentity,
  }),
  summary: z.strictObject({
    groups: count, rawOnGroups: count, rawOffGroups: count, rawDefaultOffGroups: count,
    rawOtherModeGroups: count, rawUnknownModeGroups: count,
    focalPackageGroups: count, otherPackageGroups: count, unknownPackageGroups: count,
    comparableGroups: count, comparableOnGroups: count, comparableOffGroups: count,
    comparableDefaultOffGroups: count, unresolvedGroups: count,
    rulesets: count, managedKindRulesets: count, customKindRulesets: count, otherKindRulesets: count, unknownKindRulesets: count,
    managedPhaseRulesets: count, customPhaseRulesets: count, otherPhaseRulesets: count, unknownPhaseRulesets: count,
    overrides: count, pausedOverrides: count, unpausedOverrides: count, unknownPausedOverrides: count,
  }),
  disabledModeSharePercent: z.number().min(0).max(100).nullable(),
  groupComparisonCoverage: z.number().min(0).max(1).nullable(), dataQuality: sourceState,
});
type Findings = z.infer<typeof findingsShape>;

function identity(actual: string | null, expected: string): z.infer<typeof scopeIdentity> {
  return actual === null ? "unknown" : actual === expected ? "matched" : "mismatch";
}
function lookupId(s: Input, key: "zone" | "package"): z.infer<typeof lookupIdentity> {
  if (s.packageLookup.outcome === "confirmed_absent") return "confirmed_absent";
  if (s.packageLookup.outcome === "unknown") return "unknown";
  return key === "zone" ? identity(s.packageLookup.returnedZoneAlias, s.zoneAlias)
    : identity(s.packageLookup.returnedPackageAlias, s.packageAlias);
}
function membership(s: Input, row: Input["groups"]["records"][number]): z.infer<typeof packageMembership> {
  return row.packageAlias === null ? "unknown" : row.packageAlias === s.packageAlias ? "focal_package" : "other_package";
}
const timeOffset = (time: number | null, capturedAt: number) => time === null ? null : time - capturedAt;

function classifyGroup(s: Input, r: Input["groups"]["records"][number]): z.infer<typeof groupFinding> {
  const member = membership(s, r);
  const comparisonReason: z.infer<typeof groupReason> =
    s.packageLookup.state === "unavailable" ? "package_unavailable"
      : s.packageLookup.outcome === "confirmed_absent" ? "package_absent"
      : s.packageLookup.outcome === "unknown" ? "package_lookup_unknown"
      : lookupId(s, "zone") === "mismatch" ? "package_zone_mismatch"
      : lookupId(s, "package") === "mismatch" ? "package_identity_mismatch"
      : lookupId(s, "zone") === "unknown" ? "package_zone_unknown"
      : lookupId(s, "package") === "unknown" ? "package_identity_unknown"
      : identity(s.groups.zoneAlias, s.zoneAlias) === "mismatch" ? "group_collection_zone_mismatch"
      : identity(s.groups.packageAlias, s.packageAlias) === "mismatch" ? "group_collection_package_mismatch"
      : identity(s.groups.zoneAlias, s.zoneAlias) === "unknown" ? "group_collection_zone_unknown"
      : identity(s.groups.packageAlias, s.packageAlias) === "unknown" ? "group_collection_package_unknown"
      : member === "other_package" ? "group_package_mismatch"
      : member === "unknown" ? "group_package_unknown"
      : r.mode === "unknown" ? "group_mode_unknown"
      : r.mode === "other" ? "group_mode_other" : "comparable";
  const comparison: z.infer<typeof groupComparison> = comparisonReason !== "comparable" ? "unknown"
    : r.mode === "on" ? "reported_on" : r.mode === "off" ? "reported_off" : "reported_default_off";
  return {
    ...r, packageMembership: member, modifiedOffsetSeconds: timeOffset(r.modifiedAt, s.capturedAt),
    comparison, comparisonReason,
  };
}
function packageGap(s: Input): boolean {
  const p = s.packageLookup;
  return p.state !== "complete" || p.outcome === "unknown" || (p.outcome === "found"
    && (lookupId(s, "zone") !== "matched" || lookupId(s, "package") !== "matched"
      || p.actionMode === "unknown" || p.detectionMode === "unknown" || p.sensitivity === "unknown" || p.modifiedAt === null));
}
function groupsGap(s: Input): boolean {
  return s.groups.state !== "complete" || identity(s.groups.zoneAlias, s.zoneAlias) !== "matched"
    || identity(s.groups.packageAlias, s.packageAlias) !== "matched"
    || s.groups.records.some(r => membership(s, r) !== "focal_package" || r.mode === "other" || r.mode === "unknown"
      || r.reportedRuleCount === null || r.modifiedAt === null);
}
function rulesetsGap(s: Input): boolean {
  return s.rulesets.state !== "complete" || identity(s.rulesets.zoneAlias, s.zoneAlias) !== "matched"
    || s.rulesets.records.some(r => r.kind === "unknown" || r.phase === "unknown" || r.versionAlias === null || r.updatedAt === null);
}
function overridesGap(s: Input): boolean {
  return s.overrides.state !== "complete" || identity(s.overrides.zoneAlias, s.zoneAlias) !== "matched"
    || s.overrides.records.some(r => r.paused === null || r.urlPatternCount === null
      || r.overriddenRuleCount === null || r.rewrittenActionCount === null);
}

function derive(s: Input): Findings {
  const groups = [...s.groups.records].sort((a, b) => compare(a.alias, b.alias)).map(r => classifyGroup(s, r));
  const rulesets = [...s.rulesets.records].sort((a, b) => compare(a.alias, b.alias))
    .map(r => ({ ...r, updatedOffsetSeconds: timeOffset(r.updatedAt, s.capturedAt) }));
  const overrides = [...s.overrides.records].sort((a, b) => compare(a.alias, b.alias)).map(r => ({ ...r }));
  const comparableOnGroups = groups.filter(r => r.comparison === "reported_on").length;
  const comparableOffGroups = groups.filter(r => r.comparison === "reported_off").length;
  const comparableDefaultOffGroups = groups.filter(r => r.comparison === "reported_default_off").length;
  const comparableGroups = comparableOnGroups + comparableOffGroups + comparableDefaultOffGroups;
  return {
    scopeAlias: s.scopeAlias, zoneAlias: s.zoneAlias, packageAlias: s.packageAlias, capturedAt: s.capturedAt, basis: s.basis,
    packageLookup: {
      ...s.packageLookup, zoneIdentity: lookupId(s, "zone"), packageIdentity: lookupId(s, "package"),
      modifiedOffsetSeconds: timeOffset(s.packageLookup.modifiedAt, s.capturedAt),
    },
    groups: {
      state: s.groups.state, zoneAlias: s.groups.zoneAlias, packageAlias: s.groups.packageAlias, records: groups,
      zoneIdentity: identity(s.groups.zoneAlias, s.zoneAlias), packageIdentity: identity(s.groups.packageAlias, s.packageAlias),
    },
    rulesets: {
      state: s.rulesets.state, zoneAlias: s.rulesets.zoneAlias, records: rulesets, zoneIdentity: identity(s.rulesets.zoneAlias, s.zoneAlias),
    },
    overrides: {
      state: s.overrides.state, zoneAlias: s.overrides.zoneAlias, records: overrides, zoneIdentity: identity(s.overrides.zoneAlias, s.zoneAlias),
    },
    summary: {
      groups: groups.length, rawOnGroups: groups.filter(r => r.mode === "on").length,
      rawOffGroups: groups.filter(r => r.mode === "off").length,
      rawDefaultOffGroups: groups.filter(r => r.mode === "default_off").length,
      rawOtherModeGroups: groups.filter(r => r.mode === "other").length,
      rawUnknownModeGroups: groups.filter(r => r.mode === "unknown").length,
      focalPackageGroups: groups.filter(r => r.packageMembership === "focal_package").length,
      otherPackageGroups: groups.filter(r => r.packageMembership === "other_package").length,
      unknownPackageGroups: groups.filter(r => r.packageMembership === "unknown").length,
      comparableGroups, comparableOnGroups, comparableOffGroups, comparableDefaultOffGroups,
      unresolvedGroups: groups.filter(r => r.comparison === "unknown").length,
      rulesets: rulesets.length, managedKindRulesets: rulesets.filter(r => r.kind === "managed").length,
      customKindRulesets: rulesets.filter(r => r.kind === "custom").length,
      otherKindRulesets: rulesets.filter(r => r.kind === "other").length,
      unknownKindRulesets: rulesets.filter(r => r.kind === "unknown").length,
      managedPhaseRulesets: rulesets.filter(r => r.phase === "managed_firewall").length,
      customPhaseRulesets: rulesets.filter(r => r.phase === "custom_firewall").length,
      otherPhaseRulesets: rulesets.filter(r => r.phase === "other").length,
      unknownPhaseRulesets: rulesets.filter(r => r.phase === "unknown").length,
      overrides: overrides.length, pausedOverrides: overrides.filter(r => r.paused === true).length,
      unpausedOverrides: overrides.filter(r => r.paused === false).length,
      unknownPausedOverrides: overrides.filter(r => r.paused === null).length,
    },
    disabledModeSharePercent: comparableGroups ? pct(comparableOffGroups + comparableDefaultOffGroups, comparableGroups) : null,
    groupComparisonCoverage: groups.length ? comparableGroups / groups.length : null,
    dataQuality: [s.packageLookup.state, s.groups.state, s.rulesets.state, s.overrides.state].every(state => state === "unavailable")
      ? "unavailable" : packageGap(s) || groupsGap(s) || rulesetsGap(s) || overridesGap(s) ? "partial" : "complete",
  };
}

export const WafGroupConfigurationFindings = findingsShape.superRefine((f, ctx) => {
  const parsed = WafGroupConfigurationInput.safeParse({
    scopeAlias: f.scopeAlias, zoneAlias: f.zoneAlias, packageAlias: f.packageAlias, capturedAt: f.capturedAt, basis: f.basis,
    packageLookup: {
      state: f.packageLookup.state, outcome: f.packageLookup.outcome, returnedZoneAlias: f.packageLookup.returnedZoneAlias,
      returnedPackageAlias: f.packageLookup.returnedPackageAlias, actionMode: f.packageLookup.actionMode,
      detectionMode: f.packageLookup.detectionMode, sensitivity: f.packageLookup.sensitivity, modifiedAt: f.packageLookup.modifiedAt,
    },
    groups: {
      state: f.groups.state, zoneAlias: f.groups.zoneAlias, packageAlias: f.groups.packageAlias,
      records: f.groups.records.map(({ alias, packageAlias, mode, reportedRuleCount, modifiedAt }) =>
        ({ alias, packageAlias, mode, reportedRuleCount, modifiedAt })),
    },
    rulesets: {
      state: f.rulesets.state, zoneAlias: f.rulesets.zoneAlias,
      records: f.rulesets.records.map(({ alias, kind, phase, versionAlias, updatedAt }) =>
        ({ alias, kind, phase, versionAlias, updatedAt })),
    },
    overrides: { state: f.overrides.state, zoneAlias: f.overrides.zoneAlias, records: f.overrides.records },
  });
  if (!parsed.success || JSON.stringify(f) !== JSON.stringify(derive(parsed.data))) {
    ctx.addIssue({ code: "custom", message: "Findings must preserve canonical observations and exact identities, modes, reasons, offsets, counts, ratios and quality" });
  }
});

export function assessWafGroupConfiguration(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const s = WafGroupConfigurationInput.parse(raw);
  const findings = WafGroupConfigurationFindings.parse(derive(s));
  if (findings.disabledModeSharePercent === null) return { kind: "not_scored", reason: "insufficient_evidence", findings };
  const confidence = findings.groupComparisonCoverage!;
  const partial = findings.dataQuality !== "complete";
  const disabled = findings.summary.comparableOffGroups + findings.summary.comparableDefaultOffGroups;
  const affected = findings.groups.records.filter(r => r.comparison === "reported_off" || r.comparison === "reported_default_off")
    .map(r => r.alias);
  return snapshotReport({
    tool: TOOL,
    scope: { scope: s.scopeAlias, zone: s.zoneAlias, package: s.packageAlias, captured_at: s.capturedAt, source: "supplied normalized WAF group configuration" },
    decision: {
      verdict: partial ? "partial_waf_group_configuration" : "observed_waf_group_configuration",
      headline: disabled + " / " + findings.summary.comparableGroups + " comparable groups report off or default_off mode.",
      score: findings.disabledModeSharePercent,
      score_semantics: "Reported off or default_off / comparable supplied group modes after package, collection and row identity checks (%). Descriptive mode share, not effective disablement, enforcement, false-positive probability, exposure or security risk.",
      confidence, counts: findings.summary,
      rationale: [
        "Package lookup, group collection scope and each row's package reference must match before interpreting its supplied mode. Unknown and other modes never become off.",
        "Confidence is comparable groups / all supplied group rows, not calibrated certainty. Contextual completeness remains independent of numerical coverage.",
        "Off and default_off remain distinct raw modes. Package actions, ruleset kinds/phases and override summaries cannot supply a missing group comparison or establish evaluated traffic behavior.",
      ],
    },
    sources: [
      { source: "supplied_package_lookup", status: packageGap(s) ? "degraded" : "ok", records: s.packageLookup.state === "unavailable" ? 0 : 1 },
      { source: "supplied_rule_groups", status: groupsGap(s) ? "degraded" : "ok", records: s.groups.records.length },
      { source: "supplied_rulesets", status: rulesetsGap(s) ? "degraded" : "ok", records: s.rulesets.records.length },
      { source: "supplied_waf_overrides", status: overridesGap(s) ? "degraded" : "ok", records: s.overrides.records.length },
    ],
    degraded: partial ? [{
      source: s.basis, code: "partial_data",
      reason: "Incomplete sources, unknown or mismatched identities, unsupported group modes and unknown context remain visible.",
      impact: "Only comparable supplied group modes enter the descriptive share. Independent context does not complete a missing comparison.",
      confidence_penalty: 1 - confidence,
    }] : [],
    affected,
    impact: "Listed aliases identify supplied groups reporting off/default_off, not confirmed affected traffic. No enforcement, exposure, attack, false-positive rate, cause or remediation is established.",
    skillPath: "packages/cloudflare/src/tools/tl_waf_rule_investigation/MIGRATION.md",
    rules: [
      "Supply an explicit zone/package, at most eight group rows, eight rulesets and eight override summaries. Complete means complete within the caller's chosen selection, not independently verified paging or account coverage.",
      "All accepted observations survive, including other/unknown modes, other-package references, raw false and zero values, signed future offsets, unrelated context and full unscored findings. Oversized inputs are rejected rather than trimmed.",
      "Context identities stay independent. Ruleset kind/phase and reported override counts do not establish applied rules, request matches, policy precedence or effective protection. Counts are not summed into an inferred total scope.",
      "Use consistent non-sensitive aliases. Syntax does not attest authorization, anonymization or provenance. Capture and modification timestamps are supplied observations, not a freshness or causal assessment.",
      "No URLs, patterns, rule expressions, payloads, credentials or remediation instructions are accepted as dedicated fields. No collection, network request, replay, probe, configuration change, persistence or execution occurs.",
    ],
    findings,
    nextAction: partial || affected.length > 0 ? {
      action: "Review supplied rule-group modes and their scope identities alongside the independent configuration context.",
      why: "Reported configuration labels do not establish effective enforcement or justify changing a rule.",
    } : undefined,
  }, now);
}
