// Pure review of supplied DLP configuration; no payload inspection or TP/FP verdict.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, compare, pct, snapshotReport,
  type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "cf_dlp_profile_configuration_snapshot";
const nullableAlias = observationId.nullable();
const profileType = z.enum(["custom", "predefined", "other", "unknown"]);
const profile = z.strictObject({
  state: sourceState, outcome: z.enum(["found", "confirmed_absent", "unknown"]),
  returnedAlias: nullableAlias, type: profileType,
});
const entry = z.strictObject({
  alias: observationId, type: profileType, enabled: z.boolean().nullable(),
  validation: z.enum(["configured", "none", "unknown"]),
});
const references = z.strictObject({ state: sourceState, aliases: z.array(observationId).max(4) });
const rule = z.strictObject({
  alias: observationId, enabled: z.boolean().nullable(), httpFilter: z.boolean().nullable(),
  profileReferences: references,
  action: z.enum(["block", "isolate", "audit", "allow", "other", "unknown"]),
  precedence: z.number().int().min(0).max(2_147_483_647).nullable(),
});
const logging = z.strictObject({
  state: sourceState, enabled: z.boolean().nullable(), publicKeyConfigured: z.boolean().nullable(),
});
const context = {
  scopeAlias: observationId, profileAlias: observationId, capturedAt: epochSeconds,
  basis: z.literal("supplied_dlp_profile_configuration"),
};
export const DlpProfileConfigurationInput = z.strictObject({
  ...context, profile,
  entries: z.strictObject({ state: sourceState, profileAlias: nullableAlias, records: z.array(entry).max(8) }),
  payloadLogging: logging,
  gatewayRules: z.strictObject({ state: sourceState, records: z.array(rule).max(8) }),
}).superRefine((s, ctx) => {
  const p = s.profile;
  if (p.state === "unavailable" && p.outcome !== "unknown") {
    ctx.addIssue({ code: "custom", path: ["profile"], message: "Unavailable profile lookup must remain unknown" });
  }
  if ((p.outcome === "found" && p.returnedAlias === null)
    || (p.outcome !== "found" && (p.returnedAlias !== null || p.type !== "unknown"))) {
    ctx.addIssue({ code: "custom", path: ["profile"], message: "Found lookup requires identity; nonfound lookup cannot assert metadata" });
  }
  for (const [path, source] of [["entries", s.entries], ["gatewayRules", s.gatewayRules]] as const) {
    if (source.state === "unavailable" && source.records.length > 0) {
      ctx.addIssue({ code: "custom", path: [path], message: "Unavailable source cannot contain records" });
    }
    if (new Set(source.records.map(r => r.alias)).size !== source.records.length) {
      ctx.addIssue({ code: "custom", path: [path], message: "Duplicate alias within source namespace" });
    }
  }
  if (s.entries.state === "unavailable" && s.entries.profileAlias !== null) {
    ctx.addIssue({ code: "custom", path: ["entries"], message: "Unavailable entry collection cannot assert profile identity" });
  }
  if (s.payloadLogging.state === "unavailable"
    && (s.payloadLogging.enabled !== null || s.payloadLogging.publicKeyConfigured !== null)) {
    ctx.addIssue({ code: "custom", path: ["payloadLogging"], message: "Unavailable logging configuration must remain unknown" });
  }
  for (const [index, r] of s.gatewayRules.records.entries()) {
    if ((r.profileReferences.state === "unavailable" && r.profileReferences.aliases.length > 0)
      || new Set(r.profileReferences.aliases).size !== r.profileReferences.aliases.length) {
      ctx.addIssue({ code: "custom", path: ["gatewayRules", "records", index, "profileReferences"],
        message: "Unavailable references must be empty and supplied references must be unique" });
    }
  }
});
type Input = z.infer<typeof DlpProfileConfigurationInput>;
const profileIdentitySchema = z.enum(["matched", "mismatch", "confirmed_absent", "unknown"]);
const scopeIdentitySchema = z.enum(["matched", "mismatch", "unknown"]);
const entryComparison = z.enum(["configured", "not_configured", "not_applicable", "unknown"]);
const entryReason = z.enum([
  "profile_unavailable", "profile_absent", "profile_lookup_unknown", "profile_identity_mismatch",
  "entry_scope_mismatch", "entry_scope_unknown", "entry_disabled", "enabled_unknown", "validation_unknown", "comparable",
]);
const membership = z.enum(["focal_profile", "other_profiles", "reference_none", "unknown"]);
const association = z.enum(["matches", "does_not_match", "unknown"]);
const associationReason = z.enum([
  "other_profile_references", "no_profile_reference", "rule_disabled", "http_filter_absent",
  "focal_enabled_http", "unknown_profile_references", "enabled_unknown", "http_filter_unknown",
]);
const entryFinding = entry.extend({ comparison: entryComparison, comparisonReason: entryReason });
const ruleFinding = rule.extend({ profileMembership: membership, association, associationReason });
const count = z.number().int().min(0).max(8);
const index = z.number().int().min(0).max(7);
const findingsShape = z.strictObject({
  ...context,
  profile: profile.extend({ identity: profileIdentitySchema }),
  entries: z.strictObject({
    state: sourceState, profileAlias: nullableAlias, records: z.array(entryFinding).max(8), scopeIdentity: scopeIdentitySchema,
  }),
  payloadLogging: logging,
  gatewayRules: z.strictObject({ state: sourceState, records: z.array(ruleFinding).max(8) }),
  gatewayPresence: z.strictObject({
    state: z.enum(["observed_match", "no_match_in_supplied_selection", "unknown"]),
    reason: z.enum([
      "matching_rule_observations", "complete_selection_without_possible_match", "incomplete_selection",
      "unresolved_candidates", "incomplete_selection_and_unresolved_candidates",
    ]),
    matchingRuleIndexes: z.array(index).max(8), unresolvedRuleIndexes: z.array(index).max(8),
  }),
  summary: z.strictObject({
    entries: count, enabledEntries: count, disabledEntries: count, unknownEnabledEntries: count,
    validationConfiguredEntries: count, validationAbsentEntries: count, unknownValidationEntries: count,
    comparableEntries: count, comparableConfiguredEntries: count, comparableUnconfiguredEntries: count,
    gatewayRules: count, focalProfileReferences: count, otherProfileReferences: count, noProfileReferences: count,
    unknownProfileReferences: count, enabledHttpReferences: count, excludedHttpReferences: count, unknownHttpReferences: count,
  }),
  validationConfiguredSharePercent: z.number().min(0).max(100).nullable(),
  entryComparisonCoverage: z.number().min(0).max(1).nullable(),
  dataQuality: sourceState,
});
type Findings = z.infer<typeof findingsShape>;

function profileIdentity(s: Input): z.infer<typeof profileIdentitySchema> {
  return s.profile.outcome === "found" ? s.profile.returnedAlias === s.profileAlias ? "matched" : "mismatch"
    : s.profile.outcome === "confirmed_absent" ? "confirmed_absent" : "unknown";
}
function entryScope(s: Input): z.infer<typeof scopeIdentitySchema> {
  return s.entries.profileAlias === null ? "unknown" : s.entries.profileAlias === s.profileAlias ? "matched" : "mismatch";
}
function classifyEntry(s: Input, r: Input["entries"]["records"][number]): z.infer<typeof entryFinding> {
  const comparisonReason: z.infer<typeof entryReason> =
    s.profile.state === "unavailable" ? "profile_unavailable"
      : s.profile.outcome === "confirmed_absent" ? "profile_absent"
      : s.profile.outcome === "unknown" ? "profile_lookup_unknown"
      : profileIdentity(s) !== "matched" ? "profile_identity_mismatch"
      : entryScope(s) === "mismatch" ? "entry_scope_mismatch"
      : entryScope(s) === "unknown" ? "entry_scope_unknown"
      : r.enabled === false ? "entry_disabled"
      : r.enabled === null ? "enabled_unknown"
      : r.validation === "unknown" ? "validation_unknown" : "comparable";
  const comparison: z.infer<typeof entryComparison> = comparisonReason === "entry_disabled" ? "not_applicable"
    : comparisonReason === "comparable" ? r.validation === "configured" ? "configured" : "not_configured" : "unknown";
  return { ...r, comparison, comparisonReason };
}
function classifyRule(s: Input, r: Input["gatewayRules"]["records"][number]): z.infer<typeof ruleFinding> {
  const profileReferences = { state: r.profileReferences.state, aliases: [...r.profileReferences.aliases].sort(compare) };
  const profileMembership: z.infer<typeof membership> = profileReferences.aliases.includes(s.profileAlias) ? "focal_profile"
    : profileReferences.state !== "complete" ? "unknown" : profileReferences.aliases.length ? "other_profiles" : "reference_none";
  let result: z.infer<typeof association>, reason: z.infer<typeof associationReason>;
  if (profileMembership === "other_profiles") { result = "does_not_match"; reason = "other_profile_references"; }
  else if (profileMembership === "reference_none") { result = "does_not_match"; reason = "no_profile_reference"; }
  else if (r.enabled === false) { result = "does_not_match"; reason = "rule_disabled"; }
  else if (r.httpFilter === false) { result = "does_not_match"; reason = "http_filter_absent"; }
  else if (profileMembership === "focal_profile" && r.enabled === true && r.httpFilter === true) {
    result = "matches"; reason = "focal_enabled_http";
  } else {
    result = "unknown"; reason = profileMembership === "unknown" ? "unknown_profile_references"
      : r.enabled === null ? "enabled_unknown" : "http_filter_unknown";
  }
  return { ...r, profileReferences, profileMembership, association: result, associationReason: reason };
}
function profileGap(s: Input): boolean {
  return s.profile.state !== "complete" || s.profile.outcome === "unknown"
    || (s.profile.outcome === "found" && (profileIdentity(s) !== "matched" || s.profile.type === "unknown"));
}
function entriesGap(s: Input): boolean {
  return s.entries.state !== "complete" || entryScope(s) !== "matched"
    || s.entries.records.some(r => r.type === "unknown" || r.enabled === null || r.validation === "unknown");
}
function loggingGap(s: Input): boolean {
  return s.payloadLogging.state !== "complete" || s.payloadLogging.enabled === null || s.payloadLogging.publicKeyConfigured === null;
}
function rulesGap(s: Input): boolean {
  return s.gatewayRules.state !== "complete" || s.gatewayRules.records.some(r => r.enabled === null || r.httpFilter === null
    || r.profileReferences.state !== "complete" || r.action === "unknown" || r.precedence === null);
}
function derive(s: Input): Findings {
  const entries = [...s.entries.records].sort((a, b) => compare(a.alias, b.alias)).map(r => classifyEntry(s, r));
  const rules = [...s.gatewayRules.records].sort((a, b) => compare(a.alias, b.alias)).map(r => classifyRule(s, r));
  const matchingRuleIndexes = rules.flatMap((r, i) => r.association === "matches" ? [i] : []);
  const unresolvedRuleIndexes = rules.flatMap((r, i) => r.association === "unknown" ? [i] : []);
  const gatewayPresence: Findings["gatewayPresence"] = {
    state: matchingRuleIndexes.length ? "observed_match"
      : s.gatewayRules.state === "complete" && !unresolvedRuleIndexes.length ? "no_match_in_supplied_selection" : "unknown",
    reason: matchingRuleIndexes.length ? "matching_rule_observations"
      : s.gatewayRules.state === "complete" && !unresolvedRuleIndexes.length ? "complete_selection_without_possible_match"
      : s.gatewayRules.state !== "complete" && unresolvedRuleIndexes.length ? "incomplete_selection_and_unresolved_candidates"
      : s.gatewayRules.state !== "complete" ? "incomplete_selection" : "unresolved_candidates",
    matchingRuleIndexes, unresolvedRuleIndexes,
  };
  const comparableConfiguredEntries = entries.filter(r => r.comparison === "configured").length;
  const comparableUnconfiguredEntries = entries.filter(r => r.comparison === "not_configured").length;
  const comparableEntries = comparableConfiguredEntries + comparableUnconfiguredEntries;
  return {
    scopeAlias: s.scopeAlias, profileAlias: s.profileAlias, capturedAt: s.capturedAt, basis: s.basis,
    profile: { ...s.profile, identity: profileIdentity(s) },
    entries: { state: s.entries.state, profileAlias: s.entries.profileAlias, records: entries, scopeIdentity: entryScope(s) },
    payloadLogging: { ...s.payloadLogging },
    gatewayRules: { state: s.gatewayRules.state, records: rules },
    gatewayPresence,
    summary: {
      entries: entries.length, enabledEntries: entries.filter(r => r.enabled === true).length,
      disabledEntries: entries.filter(r => r.enabled === false).length, unknownEnabledEntries: entries.filter(r => r.enabled === null).length,
      validationConfiguredEntries: entries.filter(r => r.validation === "configured").length,
      validationAbsentEntries: entries.filter(r => r.validation === "none").length,
      unknownValidationEntries: entries.filter(r => r.validation === "unknown").length,
      comparableEntries, comparableConfiguredEntries, comparableUnconfiguredEntries,
      gatewayRules: rules.length, focalProfileReferences: rules.filter(r => r.profileMembership === "focal_profile").length,
      otherProfileReferences: rules.filter(r => r.profileMembership === "other_profiles").length,
      noProfileReferences: rules.filter(r => r.profileMembership === "reference_none").length,
      unknownProfileReferences: rules.filter(r => r.profileMembership === "unknown").length,
      enabledHttpReferences: matchingRuleIndexes.length,
      excludedHttpReferences: rules.filter(r => r.association === "does_not_match").length,
      unknownHttpReferences: unresolvedRuleIndexes.length,
    },
    validationConfiguredSharePercent: comparableEntries ? pct(comparableConfiguredEntries, comparableEntries) : null,
    entryComparisonCoverage: entries.length ? comparableEntries / entries.length : null,
    dataQuality: [s.profile.state, s.entries.state, s.payloadLogging.state, s.gatewayRules.state].every(state => state === "unavailable")
      ? "unavailable" : profileGap(s) || entriesGap(s) || loggingGap(s) || rulesGap(s) ? "partial" : "complete",
  };
}
export const DlpProfileConfigurationFindings = findingsShape.superRefine((f, ctx) => {
  const parsed = DlpProfileConfigurationInput.safeParse({
    scopeAlias: f.scopeAlias, profileAlias: f.profileAlias, capturedAt: f.capturedAt, basis: f.basis,
    profile: { state: f.profile.state, outcome: f.profile.outcome, returnedAlias: f.profile.returnedAlias, type: f.profile.type },
    entries: {
      state: f.entries.state, profileAlias: f.entries.profileAlias,
      records: f.entries.records.map(({ alias, type, enabled, validation }) => ({ alias, type, enabled, validation })),
    },
    payloadLogging: f.payloadLogging,
    gatewayRules: {
      state: f.gatewayRules.state,
      records: f.gatewayRules.records.map(({ alias, enabled, httpFilter, profileReferences, action, precedence }) =>
        ({ alias, enabled, httpFilter, profileReferences, action, precedence })),
    },
  });
  if (!parsed.success || JSON.stringify(f) !== JSON.stringify(derive(parsed.data))) {
    ctx.addIssue({ code: "custom", message: "Findings must retain canonical observations and exact identities, comparisons, references, counts, ratios and quality" });
  }
});

export function assessDlpProfileConfiguration(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const s = DlpProfileConfigurationInput.parse(raw);
  const findings = DlpProfileConfigurationFindings.parse(derive(s));
  if (findings.validationConfiguredSharePercent === null) return { kind: "not_scored", reason: "insufficient_evidence", findings };
  const confidence = findings.entryComparisonCoverage!;
  const partial = findings.dataQuality !== "complete";
  return snapshotReport({
    tool: TOOL,
    scope: { scope: s.scopeAlias, profile: s.profileAlias, captured_at: s.capturedAt, source: "supplied normalized DLP profile configuration" },
    decision: {
      verdict: partial ? "partial_dlp_profile_configuration" : "observed_dlp_profile_configuration",
      headline: findings.summary.comparableConfiguredEntries + " / " + findings.summary.comparableEntries
        + " comparable enabled entries explicitly report configured validation.",
      score: findings.validationConfiguredSharePercent,
      score_semantics: "Configured validation / known validation state of enabled entries in an identity-matched profile and collection (%). A descriptive configuration share, not false-positive probability, detection effectiveness, enforcement, exposure or data loss.",
      confidence, counts: findings.summary,
      rationale: [
        "Profile lookup and entry-collection identity must both match. Disabled entries and unknown enablement or validation remain visible outside the comparable denominator.",
        "Confidence is comparable entries / all supplied entry rows, not calibrated certainty. Numerical coverage is separate from source completeness and contextual metadata.",
        "A gateway association requires an explicit focal profile reference plus enabled and HTTP flags. Actions, precedence, logging configuration and key-presence flags never establish enforcement or payload availability.",
      ],
    },
    sources: [
      { source: "supplied_profile_lookup", status: profileGap(s) ? "degraded" : "ok", records: s.profile.state === "unavailable" ? 0 : 1 },
      { source: "supplied_profile_entries", status: entriesGap(s) ? "degraded" : "ok", records: s.entries.records.length },
      { source: "supplied_payload_logging", status: loggingGap(s) ? "degraded" : "ok", records: s.payloadLogging.state === "unavailable" ? 0 : 1 },
      { source: "supplied_gateway_rules", status: rulesGap(s) ? "degraded" : "ok", records: s.gatewayRules.records.length },
    ],
    degraded: partial ? [{
      source: s.basis, code: "partial_data",
      reason: "Incomplete selections, mismatched or unknown identities, partial reference lists and unknown metadata remain visible.",
      impact: "Only comparable supplied entries enter the configuration share; independent context cannot establish detection quality or a violation.",
      confidence_penalty: 1 - confidence,
    }] : [],
    affected: [],
    impact: "Configuration observations only. No true/false-positive determination, payload availability, device attribution, policy enforcement, leak, compromise, detection quality or remediation is established.",
    skillPath: "packages/cloudflare/src/tools/tl_dlp_violation_triage/MIGRATION.md",
    rules: [
      "Supply one profile, at most eight entries, eight gateway rules and four profile-reference aliases per rule. Collections and reference lists are caller-selected evidence; declared completeness is not independently verified paging or account coverage.",
      "All accepted rows and references are retained, including disabled entries, unrelated rules, unknown fields and full unscored findings. Oversized inputs are rejected; a caller-selected incomplete reference set must explicitly remain partial.",
      "An explicit focal reference is a positive witness under a partial list. Other-profile or no-reference membership needs a complete list; omission from a partial list never proves absence.",
      "Gateway membership counters count rule rows, not aliases. A known incompatible reference, disabled rule or absent HTTP flag excludes the conjunction despite other unknowns; action and precedence remain independent metadata.",
      "Logging and public-key-configuration booleans are supplied context only. No key material, payloads, raw patterns, emails, device identities, traffic expressions or credentials are accepted as dedicated fields.",
      "Use consistently normalized non-sensitive aliases. Syntax alone cannot attest authorization, provenance or anonymization; capturedAt is supplied context, not a freshness or causal assessment.",
      "No provider call, credential access, file read, payload inspection, pattern evaluation, discovery, persistence, probe, rule change, exfiltration or remediation occurs.",
    ],
    findings,
  }, now);
}
