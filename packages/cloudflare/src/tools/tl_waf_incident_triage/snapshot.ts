// Supplied configuration only. No collection, expressions or enforcement simulation.
import { z } from "zod";
import { observationId, epochSeconds, sourceState, compare, pct, snapshotReport, type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "cf_waf_custom_rule_state_snapshot";
const alias = observationId.nullable();
const time = epochSeconds.nullable();
const identitySchema = z.enum(["matched", "mismatch", "unknown"]);
const kind = z.enum(["zone", "custom", "root", "managed", "other", "unknown"]);
const phase = z.enum(["custom_firewall", "managed_firewall", "other", "unknown"]);
const action = z.enum(["block", "challenge", "js_challenge", "managed_challenge", "log", "skip", "execute", "other", "unknown"]);
const mode = z.enum(["block", "challenge", "js_challenge", "whitelist", "other", "unknown"]);
const target = z.enum(["ip", "ip_range", "asn", "country", "other", "unknown"]);
const scopeKind = z.enum(["zone", "account", "other", "unknown"]);
const context = { scopeAlias: observationId, accountAlias: observationId, zoneAlias: observationId, capturedAt: epochSeconds, basis: z.literal("supplied_waf_custom_rule_states") };
const source = { state: sourceState, zoneAlias: alias, observedAt: time };
const ruleset = z.strictObject({ alias: observationId, zoneAlias: alias, kind, phase, versionAlias: alias, updatedAt: time });
const rule = z.strictObject({ alias: observationId, zoneAlias: alias, rulesetAlias: alias, enabled: z.boolean().nullable(), action, position: z.number().int().min(1).max(1_000_000).nullable(), updatedAt: time });
const ipRule = z.strictObject({ alias: observationId, scopeKind, scopeAlias: alias, mode, targetKind: target, targetAlias: alias });
export const WafCustomRuleStateInput = z.strictObject({
  ...context,
  rulesets: z.strictObject({ ...source, records: z.array(ruleset).max(6) }),
  rules: z.strictObject({ ...source, records: z.array(rule).max(8) }),
  ipAccess: z.strictObject({ ...source, records: z.array(ipRule).max(4) }),
}).superRefine((s, ctx) => {
  for (const [name, c] of [["rulesets", s.rulesets], ["rules", s.rules], ["ipAccess", s.ipAccess]] as const) {
    if (c.state === "unavailable" && (c.zoneAlias !== null || c.observedAt !== null || c.records.length > 0)) ctx.addIssue({ code: "custom", path: [name], message: "Unavailable collection must have no observations" });
    if (new Set(c.records.map(r => r.alias)).size !== c.records.length) ctx.addIssue({ code: "custom", path: [name], message: "Duplicate observation alias" });
  }
});
type Input = z.infer<typeof WafCustomRuleStateInput>;
type Identity = z.infer<typeof identitySchema>;
const offset = z.number().int().min(-4_102_444_799).max(4_102_444_799).nullable();
const reason = z.enum([
  "rulesets_unavailable", "rule_collection_zone_mismatch", "ruleset_collection_zone_mismatch", "rule_zone_mismatch", "referenced_ruleset_zone_mismatch",
  "rule_collection_zone_unknown", "ruleset_collection_zone_unknown", "rule_zone_unknown", "ruleset_reference_unknown", "ruleset_not_supplied",
  "referenced_ruleset_zone_unknown", "ruleset_kind_other", "ruleset_kind_unknown", "ruleset_phase_other", "ruleset_phase_unknown", "enabled_unknown", "comparable",
]);
const ruleFinding = rule.extend({ zoneIdentity: identitySchema, updatedOffsetSeconds: offset, rulesetIndex: z.number().int().min(0).max(5).nullable(), rulesetReference: z.enum(["supplied", "not_supplied", "unknown"]), comparison: z.enum(["enabled", "disabled", "unknown"]), comparisonReason: reason });
const count = z.number().int().min(0).max(8);
const enrichedSource = { ...source, zoneIdentity: identitySchema, observedOffsetSeconds: offset };
const findingsShape = z.strictObject({
  ...context,
  rulesets: z.strictObject({ ...source, records: z.array(ruleset.extend({ zoneIdentity: identitySchema, updatedOffsetSeconds: offset, referencingRuleIndexes: z.array(z.number().int().min(0).max(7)).max(8) })).max(6), zoneIdentity: enrichedSource.zoneIdentity, observedOffsetSeconds: offset }),
  rules: z.strictObject({ ...source, records: z.array(ruleFinding).max(8), zoneIdentity: identitySchema, observedOffsetSeconds: offset }),
  ipAccess: z.strictObject({ ...source, records: z.array(ipRule.extend({ focalScope: scopeKind })).max(4), zoneIdentity: identitySchema, observedOffsetSeconds: offset }),
  summary: z.strictObject({
    rules: count, rulesets: count, ipAccessRules: count, rawEnabledRules: count, rawDisabledRules: count, rawUnknownEnabledRules: count,
    comparableRules: count, enabledRules: count, disabledRules: count, unresolvedRules: count,
    suppliedRulesetReferences: count, missingRulesetReferences: count, unknownRulesetReferences: count, referencedRulesets: count, unusedRulesets: count,
    zoneKindRulesets: count, customKindRulesets: count, otherKindRulesets: count, unknownKindRulesets: count,
    customPhaseRulesets: count, managedPhaseRulesets: count, otherPhaseRulesets: count, unknownPhaseRulesets: count,
    zoneIpAccessRules: count, accountIpAccessRules: count, otherIpAccessRules: count, unknownIpAccessRules: count,
    blockIpAccessRules: count, challengeIpAccessRules: count, whitelistIpAccessRules: count, otherModeIpAccessRules: count, unknownModeIpAccessRules: count,
  }),
  disabledRuleSharePercent: z.number().min(0).max(100).nullable(), ruleComparisonCoverage: z.number().min(0).max(1).nullable(), dataQuality: sourceState,
});
type Findings = z.infer<typeof findingsShape>;
const identity = (actual: string | null, expected: string): Identity => actual === null ? "unknown" : actual === expected ? "matched" : "mismatch";
const delta = (t: number | null, captured: number) => t === null ? null : t - captured;

function classify(s: Input, r: Input["rules"]["records"][number], sets: Input["rulesets"]["records"]): z.infer<typeof ruleFinding> {
  const idx = r.rulesetAlias === null ? -1 : sets.findIndex(x => x.alias === r.rulesetAlias);
  const rs = idx < 0 ? undefined : sets[idx];
  const rc = identity(s.rules.zoneAlias, s.zoneAlias), sc = identity(s.rulesets.zoneAlias, s.zoneAlias), ri = identity(r.zoneAlias, s.zoneAlias);
  const si = rs ? identity(rs.zoneAlias, s.zoneAlias) : "unknown";
  const comparisonReason: z.infer<typeof reason> =
    s.rulesets.state === "unavailable" ? "rulesets_unavailable"
      : rc === "mismatch" ? "rule_collection_zone_mismatch"
      : sc === "mismatch" ? "ruleset_collection_zone_mismatch"
      : ri === "mismatch" ? "rule_zone_mismatch"
      : rs && si === "mismatch" ? "referenced_ruleset_zone_mismatch"
      : rc === "unknown" ? "rule_collection_zone_unknown"
      : sc === "unknown" ? "ruleset_collection_zone_unknown"
      : ri === "unknown" ? "rule_zone_unknown"
      : r.rulesetAlias === null ? "ruleset_reference_unknown"
      : !rs ? "ruleset_not_supplied"
      : si === "unknown" ? "referenced_ruleset_zone_unknown"
      : rs.kind === "root" || rs.kind === "managed" || rs.kind === "other" ? "ruleset_kind_other"
      : rs.kind === "unknown" ? "ruleset_kind_unknown"
      : rs.phase === "managed_firewall" || rs.phase === "other" ? "ruleset_phase_other"
      : rs.phase === "unknown" ? "ruleset_phase_unknown"
      : r.enabled === null ? "enabled_unknown" : "comparable";
  return { ...r, zoneIdentity: ri, updatedOffsetSeconds: delta(r.updatedAt, s.capturedAt), rulesetIndex: idx < 0 ? null : idx,
    rulesetReference: r.rulesetAlias === null ? "unknown" : idx < 0 ? "not_supplied" : "supplied",
    comparison: comparisonReason !== "comparable" ? "unknown" : r.enabled ? "enabled" : "disabled", comparisonReason };
}
function ipScope(s: Input, r: Input["ipAccess"]["records"][number]): z.infer<typeof scopeKind> {
  if (r.scopeKind === "other" || r.scopeKind === "unknown") return r.scopeKind;
  if (r.scopeAlias === null) return "unknown";
  return r.scopeAlias === (r.scopeKind === "zone" ? s.zoneAlias : s.accountAlias) ? r.scopeKind : "other";
}
function sourceGap(s: Input, c: { state: z.infer<typeof sourceState>; zoneAlias: string | null; observedAt: number | null }): boolean {
  return c.state !== "complete" || identity(c.zoneAlias, s.zoneAlias) !== "matched" || c.observedAt === null;
}
function gaps(s: Input, f: Pick<Findings, "rulesets" | "rules" | "ipAccess">) {
  return {
    rulesets: sourceGap(s, s.rulesets) || f.rulesets.records.some(r => r.zoneIdentity !== "matched" || r.kind === "unknown" || r.phase === "unknown" || r.versionAlias === null || r.updatedAt === null),
    rules: sourceGap(s, s.rules) || f.rules.records.some(r => r.comparison === "unknown" || r.action === "unknown" || r.position === null || r.updatedAt === null),
    ipAccess: sourceGap(s, s.ipAccess) || f.ipAccess.records.some(r => r.focalScope === "unknown" || r.mode === "unknown" || r.targetKind === "unknown" || r.targetAlias === null),
  };
}
function derive(s: Input): Findings {
  const sortedRules = [...s.rules.records].sort((a, b) => compare(a.alias, b.alias));
  const sortedSets = [...s.rulesets.records].sort((a, b) => compare(a.alias, b.alias));
  const rulesets = { ...s.rulesets, records: sortedSets.map(r => ({ ...r, zoneIdentity: identity(r.zoneAlias, s.zoneAlias), updatedOffsetSeconds: delta(r.updatedAt, s.capturedAt), referencingRuleIndexes: sortedRules.flatMap((x, i) => x.rulesetAlias === r.alias ? [i] : []) })), zoneIdentity: identity(s.rulesets.zoneAlias, s.zoneAlias), observedOffsetSeconds: delta(s.rulesets.observedAt, s.capturedAt) };
  const rules = { ...s.rules, records: sortedRules.map(r => classify(s, r, sortedSets)), zoneIdentity: identity(s.rules.zoneAlias, s.zoneAlias), observedOffsetSeconds: delta(s.rules.observedAt, s.capturedAt) };
  const ipAccess = { ...s.ipAccess, records: [...s.ipAccess.records].sort((a, b) => compare(a.alias, b.alias)).map(r => ({ ...r, focalScope: ipScope(s, r) })), zoneIdentity: identity(s.ipAccess.zoneAlias, s.zoneAlias), observedOffsetSeconds: delta(s.ipAccess.observedAt, s.capturedAt) };
  const enabledRules = rules.records.filter(r => r.comparison === "enabled").length, disabledRules = rules.records.filter(r => r.comparison === "disabled").length;
  const comparableRules = enabledRules + disabledRules;
  const g = gaps(s, { rulesets, rules, ipAccess });
  return { scopeAlias: s.scopeAlias, accountAlias: s.accountAlias, zoneAlias: s.zoneAlias, capturedAt: s.capturedAt, basis: s.basis, rulesets, rules, ipAccess,
    summary: {
      rules: rules.records.length, rulesets: rulesets.records.length, ipAccessRules: ipAccess.records.length,
      rawEnabledRules: rules.records.filter(r => r.enabled === true).length, rawDisabledRules: rules.records.filter(r => r.enabled === false).length, rawUnknownEnabledRules: rules.records.filter(r => r.enabled === null).length,
      comparableRules, enabledRules, disabledRules, unresolvedRules: rules.records.length - comparableRules,
      suppliedRulesetReferences: rules.records.filter(r => r.rulesetReference === "supplied").length, missingRulesetReferences: rules.records.filter(r => r.rulesetReference === "not_supplied").length, unknownRulesetReferences: rules.records.filter(r => r.rulesetReference === "unknown").length,
      referencedRulesets: rulesets.records.filter(r => r.referencingRuleIndexes.length > 0).length, unusedRulesets: rulesets.records.filter(r => r.referencingRuleIndexes.length === 0).length,
      zoneKindRulesets: rulesets.records.filter(r => r.kind === "zone").length, customKindRulesets: rulesets.records.filter(r => r.kind === "custom").length, otherKindRulesets: rulesets.records.filter(r => ["root", "managed", "other"].includes(r.kind)).length, unknownKindRulesets: rulesets.records.filter(r => r.kind === "unknown").length,
      customPhaseRulesets: rulesets.records.filter(r => r.phase === "custom_firewall").length, managedPhaseRulesets: rulesets.records.filter(r => r.phase === "managed_firewall").length, otherPhaseRulesets: rulesets.records.filter(r => r.phase === "other").length, unknownPhaseRulesets: rulesets.records.filter(r => r.phase === "unknown").length,
      zoneIpAccessRules: ipAccess.records.filter(r => r.focalScope === "zone").length, accountIpAccessRules: ipAccess.records.filter(r => r.focalScope === "account").length, otherIpAccessRules: ipAccess.records.filter(r => r.focalScope === "other").length, unknownIpAccessRules: ipAccess.records.filter(r => r.focalScope === "unknown").length,
      blockIpAccessRules: ipAccess.records.filter(r => r.mode === "block").length, challengeIpAccessRules: ipAccess.records.filter(r => r.mode === "challenge" || r.mode === "js_challenge").length, whitelistIpAccessRules: ipAccess.records.filter(r => r.mode === "whitelist").length, otherModeIpAccessRules: ipAccess.records.filter(r => r.mode === "other").length, unknownModeIpAccessRules: ipAccess.records.filter(r => r.mode === "unknown").length,
    },
    disabledRuleSharePercent: comparableRules ? pct(disabledRules, comparableRules) : null,
    ruleComparisonCoverage: rules.records.length ? comparableRules / rules.records.length : null,
    dataQuality: [s.rulesets.state, s.rules.state, s.ipAccess.state].every(x => x === "unavailable") ? "unavailable" : Object.values(g).some(Boolean) ? "partial" : "complete",
  };
}
export const WafCustomRuleStateFindings = findingsShape.superRefine((f, ctx) => {
  const parsed = WafCustomRuleStateInput.safeParse({ scopeAlias: f.scopeAlias, accountAlias: f.accountAlias, zoneAlias: f.zoneAlias, capturedAt: f.capturedAt, basis: f.basis,
    rulesets: { state: f.rulesets.state, zoneAlias: f.rulesets.zoneAlias, observedAt: f.rulesets.observedAt, records: f.rulesets.records.map(({ alias, zoneAlias, kind, phase, versionAlias, updatedAt }) => ({ alias, zoneAlias, kind, phase, versionAlias, updatedAt })) },
    rules: { state: f.rules.state, zoneAlias: f.rules.zoneAlias, observedAt: f.rules.observedAt, records: f.rules.records.map(({ alias, zoneAlias, rulesetAlias, enabled, action, position, updatedAt }) => ({ alias, zoneAlias, rulesetAlias, enabled, action, position, updatedAt })) },
    ipAccess: { state: f.ipAccess.state, zoneAlias: f.ipAccess.zoneAlias, observedAt: f.ipAccess.observedAt, records: f.ipAccess.records.map(({ alias, scopeKind, scopeAlias, mode, targetKind, targetAlias }) => ({ alias, scopeKind, scopeAlias, mode, targetKind, targetAlias })) },
  });
  if (!parsed.success || JSON.stringify(f) !== JSON.stringify(derive(parsed.data))) ctx.addIssue({ code: "custom", message: "Findings must retain canonical observations and exact references, classifications, counts, offsets and quality" });
});
export function assessWafCustomRuleState(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const s = WafCustomRuleStateInput.parse(raw), f = WafCustomRuleStateFindings.parse(derive(s));
  if (f.disabledRuleSharePercent === null) return { kind: "not_scored", reason: "insufficient_evidence", findings: f };
  const confidence = f.ruleComparisonCoverage!, partial = f.dataQuality !== "complete", g = gaps(s, f);
  const affected = f.rules.records.filter(r => r.comparison === "disabled").map(r => r.alias);
  return snapshotReport({ tool: TOOL, scope: { scope: s.scopeAlias, account: s.accountAlias, zone: s.zoneAlias, captured_at: s.capturedAt, source: "supplied normalized custom-rule states" },
    decision: { verdict: partial ? "partial_waf_custom_rule_states" : "observed_waf_custom_rule_states", headline: `${f.summary.disabledRules} / ${f.summary.comparableRules} comparable supplied custom-rule rows report disabled.`, score: f.disabledRuleSharePercent, score_semantics: "Disabled / comparable supplied custom-rule configuration rows (%). Not enforcement, protection, attack probability, security risk or incident severity.", confidence, counts: f.summary,
      rationale: ["Resolve exact supplied ruleset references and independently check collection/row zones, supported kind and custom phase before comparing enabled labels.", "Confidence is comparable rows / supplied rows. IP Access and unused ruleset metadata remain separate context and can degrade quality without changing coverage.", "A missing ruleset is not provider absence. Rule actions, positions and timestamps do not prove evaluated traffic or effective protection."] },
    sources: [ { source: "supplied_rulesets", status: g.rulesets ? "degraded" : "ok", records: s.rulesets.records.length }, { source: "supplied_custom_rules", status: g.rules ? "degraded" : "ok", records: s.rules.records.length }, { source: "supplied_ip_access", status: g.ipAccess ? "degraded" : "ok", records: s.ipAccess.records.length } ],
    degraded: partial ? [{ source: s.basis, code: "partial_data", reason: "Incomplete sources, unresolved rule states or unknown independent configuration metadata remain visible.", impact: "Only comparable supplied rule states enter the descriptive share; context cannot fill missing primary evidence.", confidence_penalty: 1 - confidence }] : [],
    affected, impact: "Aliases identify supplied rows reporting disabled. Operational impact and effective enforcement remain unknown.", skillPath: "packages/cloudflare/src/tools/tl_waf_incident_triage/MIGRATION.md",
    rules: ["At most six rulesets, eight rules and four IP Access records; use consistent non-sensitive aliases. No provenance, anonymization or authorization is independently attested.", "Preserve every accepted raw field, exact reciprocal references, false/null values, signed timestamps and complete unscored evidence. Reject excess input rather than trim output.", "This current Rulesets observation contract does not invoke deprecated Firewall Rules APIs, evaluate expressions, collect requests, probe targets, mutate configuration or execute remediation."], findings: f,
    nextAction: partial || affected.length ? { action: "Review supplied rule states, referenced ruleset metadata and independent IP Access context.", why: "Configuration labels require operator interpretation; they do not establish traffic effects or authorize a configuration change." } : undefined,
  }, now);
}
