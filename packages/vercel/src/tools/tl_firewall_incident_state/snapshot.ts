// Pure comparison of supplied firewall-control expectations and scoped context.
// No provider request, condition evaluation, address handling or operational action.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, compare, pct, snapshotReport,
  type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "vercel_firewall_control_comparison_snapshot";
const alias = observationId.nullable();
const time = epochSeconds.nullable();
const outcome = z.enum(["found", "confirmed_absent", "unknown"]);
const expectation = z.enum(["enabled", "disabled", "not_requested"]);
const action = z.enum(["allow", "block", "challenge", "log", "other", "unknown"]);
const lookupContext = {
  state: sourceState, outcome, returnedTeamAlias: alias, returnedProjectAlias: alias,
};
const attackMode = z.strictObject({
  ...lookupContext, enabled: z.boolean().nullable(), enabledAt: time, disabledAt: time,
});
const configuration = z.strictObject({
  ...lookupContext, configAlias: alias, firewallEnabled: z.boolean().nullable(),
  managedRulesetEnabled: z.boolean().nullable(), updatedAt: time,
});
const collectionContext = { state: sourceState, teamAlias: alias, projectAlias: alias };
const rule = z.strictObject({
  alias: observationId, nameAlias: alias, conditionAlias: alias, action, active: z.boolean().nullable(),
});
const bypass = z.strictObject({
  alias: observationId, targetAlias: alias, action, noteAlias: alias, createdAt: time,
});
const expectations = z.strictObject({ attackMode: expectation, firewall: expectation, managedRuleset: expectation });
const context = {
  scopeAlias: observationId, teamAlias: observationId, projectAlias: observationId,
  capturedAt: epochSeconds, basis: z.literal("supplied_firewall_control_expectations"),
};
export const FirewallControlComparisonInput = z.strictObject({
  ...context, expectations, attackMode, configuration,
  rules: z.strictObject({ ...collectionContext, records: z.array(rule).max(8) }),
  bypasses: z.strictObject({ ...collectionContext, records: z.array(bypass).max(8) }),
}).superRefine((s, ctx) => {
  for (const [key, source] of [["attackMode", s.attackMode], ["configuration", s.configuration]] as const) {
    if (source.state === "unavailable" && source.outcome !== "unknown") {
      ctx.addIssue({ code: "custom", path: [key], message: "Unavailable lookup must remain unknown" });
    }
    const metadata = key === "attackMode"
      ? [s.attackMode.enabled, s.attackMode.enabledAt, s.attackMode.disabledAt]
      : [s.configuration.configAlias, s.configuration.firewallEnabled, s.configuration.managedRulesetEnabled, s.configuration.updatedAt];
    if (source.outcome !== "found" && [source.returnedTeamAlias, source.returnedProjectAlias, ...metadata].some(v => v !== null)) {
      ctx.addIssue({ code: "custom", path: [key], message: "Nonfound lookup cannot assert identities or metadata" });
    }
  }
  for (const [key, source] of [["rules", s.rules], ["bypasses", s.bypasses]] as const) {
    if (source.state === "unavailable" && (source.records.length || source.teamAlias !== null || source.projectAlias !== null)) {
      ctx.addIssue({ code: "custom", path: [key], message: "Unavailable collection must be empty with unknown scope" });
    }
    if (new Set(source.records.map(r => r.alias)).size !== source.records.length) {
      ctx.addIssue({ code: "custom", path: [key, "records"], message: "Aliases must be unique within each collection" });
    }
  }
});
type Input = z.infer<typeof FirewallControlComparisonInput>;
type Lookup = Input["attackMode"] | Input["configuration"];
const identity = z.enum(["matched", "mismatch", "unknown", "not_applicable"]);
const collectionIdentity = z.enum(["matched", "mismatch", "unknown"]);
const offset = z.number().int().min(-4_102_444_799).max(4_102_444_799).nullable();
const comparison = z.strictObject({
  comparison: z.enum(["match", "mismatch", "unknown", "not_requested"]),
  reason: z.enum([
    "not_requested", "source_unavailable", "lookup_absent", "lookup_unknown",
    "team_identity_mismatch", "project_identity_mismatch",
    "team_identity_unknown", "project_identity_unknown", "value_unknown", "comparable",
  ]),
});
type Comparison = z.infer<typeof comparison>;
const controlCount = z.number().int().min(0).max(3);
const rowCount = z.number().int().min(0).max(8);
const findingsShape = z.strictObject({
  ...context, expectations,
  attackMode: attackMode.extend({
    teamIdentity: identity, projectIdentity: identity, enabledOffsetSeconds: offset, disabledOffsetSeconds: offset,
  }),
  configuration: configuration.extend({
    teamIdentity: identity, projectIdentity: identity, updatedOffsetSeconds: offset,
  }),
  rules: z.strictObject({ ...collectionContext, records: z.array(rule).max(8), scopeIdentity: collectionIdentity }),
  bypasses: z.strictObject({
    ...collectionContext,
    records: z.array(bypass.extend({ createdOffsetSeconds: offset })).max(8), scopeIdentity: collectionIdentity,
  }),
  comparisons: z.strictObject({ attackMode: comparison, firewall: comparison, managedRuleset: comparison }),
  summary: z.strictObject({
    requestedControls: controlCount, comparableControls: controlCount, matchingControls: controlCount,
    differentControls: controlCount, unknownControls: controlCount, notRequestedControls: controlCount,
    rules: rowCount, activeRules: rowCount, inactiveRules: rowCount, unknownRuleActivity: rowCount, bypassEntries: rowCount,
  }),
  deviationSharePercent: z.number().min(0).max(100).nullable(),
  comparisonCoverage: z.number().min(0).max(1).nullable(),
  dataQuality: sourceState,
});
type Findings = z.infer<typeof findingsShape>;

function lookupIdentities(s: Input, source: Lookup) {
  const one = (value: string | null, focal: string): z.infer<typeof identity> =>
    source.outcome !== "found" ? "not_applicable" : value === null ? "unknown" : value === focal ? "matched" : "mismatch";
  return { teamIdentity: one(source.returnedTeamAlias, s.teamAlias), projectIdentity: one(source.returnedProjectAlias, s.projectAlias) };
}
function scopeIdentity(s: Input, source: Input["rules"] | Input["bypasses"]): z.infer<typeof collectionIdentity> {
  if ((source.teamAlias !== null && source.teamAlias !== s.teamAlias)
    || (source.projectAlias !== null && source.projectAlias !== s.projectAlias)) return "mismatch";
  return source.teamAlias !== null && source.projectAlias !== null ? "matched" : "unknown";
}
function reconcile(s: Input, expected: z.infer<typeof expectation>, source: Lookup, value: boolean | null): Comparison {
  let reason: Comparison["reason"];
  if (expected === "not_requested") return { comparison: "not_requested", reason: "not_requested" };
  if (source.state === "unavailable") reason = "source_unavailable";
  else if (source.outcome === "confirmed_absent") reason = "lookup_absent";
  else if (source.outcome === "unknown") reason = "lookup_unknown";
  else if (source.returnedTeamAlias !== null && source.returnedTeamAlias !== s.teamAlias) reason = "team_identity_mismatch";
  else if (source.returnedProjectAlias !== null && source.returnedProjectAlias !== s.projectAlias) reason = "project_identity_mismatch";
  else if (source.returnedTeamAlias === null) reason = "team_identity_unknown";
  else if (source.returnedProjectAlias === null) reason = "project_identity_unknown";
  else if (value === null) reason = "value_unknown";
  else reason = "comparable";
  return { comparison: reason === "comparable" ? value === (expected === "enabled") ? "match" : "mismatch" : "unknown", reason };
}
function knownTime(value: number | null, capturedAt: number): boolean {
  return value !== null && value <= capturedAt;
}
function lookupMatches(s: Input, source: Lookup): boolean {
  return source.returnedTeamAlias === s.teamAlias && source.returnedProjectAlias === s.projectAlias;
}
function attackComplete(s: Input): boolean {
  const r = s.attackMode;
  return r.state === "complete" && (r.outcome === "confirmed_absent" || (r.outcome === "found" && lookupMatches(s, r)
    && r.enabled !== null && knownTime(r.enabledAt, s.capturedAt) && knownTime(r.disabledAt, s.capturedAt)));
}
function configurationComplete(s: Input): boolean {
  const r = s.configuration;
  return r.state === "complete" && (r.outcome === "confirmed_absent" || (r.outcome === "found" && lookupMatches(s, r)
    && r.configAlias !== null && r.firewallEnabled !== null && r.managedRulesetEnabled !== null && knownTime(r.updatedAt, s.capturedAt)));
}
function rulesComplete(s: Input): boolean {
  return s.rules.state === "complete" && scopeIdentity(s, s.rules) === "matched"
    && s.rules.records.every(r => r.nameAlias !== null && r.conditionAlias !== null && r.action !== "unknown" && r.active !== null);
}
function bypassesComplete(s: Input): boolean {
  return s.bypasses.state === "complete" && scopeIdentity(s, s.bypasses) === "matched"
    && s.bypasses.records.every(r => r.targetAlias !== null && r.noteAlias !== null && r.action !== "unknown" && knownTime(r.createdAt, s.capturedAt));
}
const captureOffset = (value: number | null, capturedAt: number) => value === null ? null : value - capturedAt;
function derive(s: Input): Findings {
  const comparisons = {
    attackMode: reconcile(s, s.expectations.attackMode, s.attackMode, s.attackMode.enabled),
    firewall: reconcile(s, s.expectations.firewall, s.configuration, s.configuration.firewallEnabled),
    managedRuleset: reconcile(s, s.expectations.managedRuleset, s.configuration, s.configuration.managedRulesetEnabled),
  };
  const checks = Object.values(comparisons);
  const notRequestedControls = checks.filter(r => r.comparison === "not_requested").length;
  const requestedControls = 3 - notRequestedControls;
  const matchingControls = checks.filter(r => r.comparison === "match").length;
  const differentControls = checks.filter(r => r.comparison === "mismatch").length;
  const comparableControls = matchingControls + differentControls;
  const unknownControls = requestedControls - comparableControls;
  const rules = [...s.rules.records].sort((a, b) => compare(a.alias, b.alias));
  const bypasses = [...s.bypasses.records].sort((a, b) => compare(a.alias, b.alias))
    .map(r => ({ ...r, createdOffsetSeconds: captureOffset(r.createdAt, s.capturedAt) }));
  return {
    scopeAlias: s.scopeAlias, teamAlias: s.teamAlias, projectAlias: s.projectAlias,
    capturedAt: s.capturedAt, basis: s.basis, expectations: s.expectations,
    attackMode: {
      ...s.attackMode, ...lookupIdentities(s, s.attackMode),
      enabledOffsetSeconds: captureOffset(s.attackMode.enabledAt, s.capturedAt),
      disabledOffsetSeconds: captureOffset(s.attackMode.disabledAt, s.capturedAt),
    },
    configuration: {
      ...s.configuration, ...lookupIdentities(s, s.configuration),
      updatedOffsetSeconds: captureOffset(s.configuration.updatedAt, s.capturedAt),
    },
    rules: { state: s.rules.state, teamAlias: s.rules.teamAlias, projectAlias: s.rules.projectAlias, records: rules, scopeIdentity: scopeIdentity(s, s.rules) },
    bypasses: { state: s.bypasses.state, teamAlias: s.bypasses.teamAlias, projectAlias: s.bypasses.projectAlias, records: bypasses, scopeIdentity: scopeIdentity(s, s.bypasses) },
    comparisons,
    summary: {
      requestedControls, comparableControls, matchingControls, differentControls, unknownControls, notRequestedControls,
      rules: rules.length, activeRules: rules.filter(r => r.active === true).length,
      inactiveRules: rules.filter(r => r.active === false).length, unknownRuleActivity: rules.filter(r => r.active === null).length,
      bypassEntries: bypasses.length,
    },
    deviationSharePercent: comparableControls ? pct(differentControls, comparableControls) : null,
    comparisonCoverage: requestedControls ? comparableControls / requestedControls : null,
    dataQuality: [s.attackMode.state, s.configuration.state, s.rules.state, s.bypasses.state].every(v => v === "unavailable")
      ? "unavailable" : !unknownControls && attackComplete(s) && configurationComplete(s) && rulesComplete(s) && bypassesComplete(s) ? "complete" : "partial",
  };
}

export const FirewallControlComparisonFindings = findingsShape.superRefine((f, ctx) => {
  const parsed = FirewallControlComparisonInput.safeParse({
    scopeAlias: f.scopeAlias, teamAlias: f.teamAlias, projectAlias: f.projectAlias, capturedAt: f.capturedAt,
    basis: f.basis, expectations: f.expectations,
    attackMode: {
      state: f.attackMode.state, outcome: f.attackMode.outcome,
      returnedTeamAlias: f.attackMode.returnedTeamAlias, returnedProjectAlias: f.attackMode.returnedProjectAlias,
      enabled: f.attackMode.enabled, enabledAt: f.attackMode.enabledAt, disabledAt: f.attackMode.disabledAt,
    },
    configuration: {
      state: f.configuration.state, outcome: f.configuration.outcome,
      returnedTeamAlias: f.configuration.returnedTeamAlias, returnedProjectAlias: f.configuration.returnedProjectAlias,
      configAlias: f.configuration.configAlias, firewallEnabled: f.configuration.firewallEnabled,
      managedRulesetEnabled: f.configuration.managedRulesetEnabled, updatedAt: f.configuration.updatedAt,
    },
    rules: {
      state: f.rules.state, teamAlias: f.rules.teamAlias, projectAlias: f.rules.projectAlias,
      records: f.rules.records,
    },
    bypasses: {
      state: f.bypasses.state, teamAlias: f.bypasses.teamAlias, projectAlias: f.bypasses.projectAlias,
      records: f.bypasses.records.map(({ alias, targetAlias, action, noteAlias, createdAt }) => ({ alias, targetAlias, action, noteAlias, createdAt })),
    },
  });
  if (!parsed.success || JSON.stringify(f) !== JSON.stringify(derive(parsed.data))) {
    ctx.addIssue({ code: "custom", message: "Findings must retain canonical observations and exact identities, requested comparisons, reasons, offsets, counts, share, coverage and quality" });
  }
});

export function assessFirewallControlComparison(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const s = FirewallControlComparisonInput.parse(raw);
  const findings = FirewallControlComparisonFindings.parse(derive(s));
  if (findings.deviationSharePercent === null) return { kind: "not_scored", reason: "insufficient_evidence", findings };
  const coverage = findings.comparisonCoverage!;
  const partial = findings.dataQuality !== "complete";
  return snapshotReport({
    tool: TOOL,
    scope: { scope: s.scopeAlias, team: s.teamAlias, project: s.projectAlias, captured_at: s.capturedAt, source: "supplied normalized firewall controls and context" },
    decision: {
      verdict: partial ? "partial_firewall_control_comparison" : findings.summary.differentControls ? "observed_firewall_control_differences" : "observed_firewall_control_agreement",
      headline: findings.summary.differentControls + " / " + findings.summary.comparableControls + " comparable supplied control states differ from explicitly requested states.",
      score: findings.deviationSharePercent,
      score_semantics: "Different / comparable requested firewall-control states (%). A descriptive expectation comparison, not security effectiveness, incident state, normalization readiness or risk.",
      confidence: coverage, counts: findings.summary,
      rationale: [
        "The caller explicitly chooses enabled, disabled or not_requested for each control. Known false never substitutes for unavailable, absent or unknown metadata.",
        "Both returned identities must match before a flag is comparable. A known identity mismatch precedes an unknown identity, and every independent witness remains visible.",
        "Confidence is comparable / requested controls. Rule and exception inventories, metadata and timestamps remain independent context and never supply a missing control value.",
      ],
    },
    sources: [
      { source: "supplied_attack_mode_lookup", status: attackComplete(s) ? "ok" : "degraded", records: s.attackMode.state === "unavailable" ? 0 : 1 },
      { source: "supplied_firewall_configuration", status: configurationComplete(s) ? "ok" : "degraded", records: s.configuration.state === "unavailable" ? 0 : 1 },
      { source: "supplied_rule_inventory", status: rulesComplete(s) ? "ok" : "degraded", records: s.rules.records.length },
      { source: "supplied_bypass_inventory", status: bypassesComplete(s) ? "ok" : "degraded", records: s.bypasses.records.length },
    ],
    degraded: partial ? [{
      source: "supplied_firewall_control_evidence", code: "partial_data",
      reason: "Incomplete sources, unresolved comparisons, unknown metadata, identity disagreements or future times remain visible.",
      impact: "Known flags can retain full numerical coverage with incomplete independent context. Supplied configuration does not establish actual filtering or incident outcome.",
      confidence_penalty: 1 - coverage,
    }] : [],
    affected: [],
    impact: "Supplied control and inventory observations only. No attack diagnosis, traffic filtering, exception effectiveness, security posture, normalization readiness or remediation safety is established.",
    skillPath: "packages/vercel/src/tools/tl_firewall_incident_state/MIGRATION.md",
    rules: [
      "Supply one focal team/project, three explicit control expectations and at most eight rules plus eight exception observations. Completeness describes only the supplied selection.",
      "Unrequested controls remain not_requested even when their lookup is unavailable. A confirmed-absent configuration never means its flags are false.",
      "Each lookup retains both returned identity comparisons. Every collection retains its supplied scope; a known wrong component is decisive even if another component is unknown.",
      "All active, inactive and unknown-activity rules and all exception rows survive scored and unscored results. Their descriptive counts do not establish that a mismatched collection belongs to the focal scope.",
      "Timestamp offsets are signed capture-relative arithmetic. Future values remain evidence and degrade contextual quality; no temporal ordering, incident phase or stale-entry threshold is inferred.",
      "Only normalized non-sensitive aliases are accepted for names, conditions, targets and notes. No IP, CIDR or expression is evaluated; syntax cannot attest authorization, provenance or anonymization.",
      "No provider request, credential loading, file read, persistence, endpoint probe, bypass attempt, rule change or remediation is performed.",
    ],
    findings,
  }, now);
}
