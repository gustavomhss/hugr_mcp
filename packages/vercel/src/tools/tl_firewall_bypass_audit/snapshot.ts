// Pure review of supplied literal address references in scoped firewall records.
// No condition evaluation, network access, provider client or operational action.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, compare, pct, snapshotReport,
  type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "vercel_firewall_exception_reference_snapshot";
const alias = observationId.nullable();
const time = epochSeconds.nullable();
const action = z.enum(["allow", "block", "deny", "drop", "challenge", "log", "other", "unknown"]);
const condition = z.strictObject({
  alias: observationId, kind: z.enum(["address", "other", "unknown"]), targetAlias: alias,
  operator: z.enum(["eq", "neq", "in", "not_in", "other", "unknown"]), negated: z.boolean().nullable(),
});
const conditions = z.strictObject({ state: sourceState, records: z.array(condition).max(4) });
const bypass = z.strictObject({
  alias: observationId, targetAlias: alias, action, noteAlias: alias, createdAt: time,
});
const rule = z.strictObject({
  alias: observationId, nameAlias: alias, active: z.boolean().nullable(), action, updatedAt: time, conditions,
});
const collectionContext = { state: sourceState, teamAlias: alias, projectAlias: alias };
const context = {
  scopeAlias: observationId, teamAlias: observationId, projectAlias: observationId,
  capturedAt: epochSeconds, basis: z.literal("supplied_literal_address_references"),
};
export const FirewallExceptionReferenceInput = z.strictObject({
  ...context,
  bypasses: z.strictObject({ ...collectionContext, records: z.array(bypass).max(8) }),
  rules: z.strictObject({ ...collectionContext, records: z.array(rule).max(8) }),
}).superRefine((s, ctx) => {
  for (const [key, source] of [["bypasses", s.bypasses], ["rules", s.rules]] as const) {
    if (source.state === "unavailable" && (source.records.length || source.teamAlias !== null || source.projectAlias !== null)) {
      ctx.addIssue({ code: "custom", path: [key], message: "Unavailable collection must be empty with unknown identities" });
    }
    if (new Set(source.records.map(r => r.alias)).size !== source.records.length) {
      ctx.addIssue({ code: "custom", path: [key, "records"], message: "Aliases must be unique within each collection" });
    }
  }
  for (const [index, r] of s.rules.records.entries()) {
    if (r.conditions.state === "unavailable" && r.conditions.records.length) {
      ctx.addIssue({ code: "custom", path: ["rules", "records", index, "conditions"], message: "Unavailable conditions must be empty" });
    }
    if (new Set(r.conditions.records.map(c => c.alias)).size !== r.conditions.records.length) {
      ctx.addIssue({ code: "custom", path: ["rules", "records", index, "conditions", "records"], message: "Condition aliases must be unique within each rule" });
    }
  }
});
type Input = z.infer<typeof FirewallExceptionReferenceInput>;
type Rule = Input["rules"]["records"][number];
type Condition = Rule["conditions"]["records"][number];
type Bypass = Input["bypasses"]["records"][number];
type Relation = boolean | null;
const scopeIdentitySchema = z.enum(["matched", "mismatch", "unknown"]);
type ScopeIdentity = z.infer<typeof scopeIdentitySchema>;
const offset = z.number().int().min(-4_102_444_799).max(4_102_444_799).nullable();
const indexes = z.array(z.number().int().min(0).max(7)).max(8);
const reference = z.enum(["referenced", "not_referenced", "unknown"]);
const reason = z.enum([
  "rule_source_unavailable", "bypass_scope_mismatch", "rule_scope_mismatch",
  "bypass_scope_unknown", "rule_scope_unknown", "known_reference",
  "unresolved_rule_pairs", "partial_rule_selection", "complete_no_reference",
]);
const bypassFindings = bypass.extend({
  createdOffsetSeconds: offset, referencingRuleIndexes: indexes, unknownRuleIndexes: indexes, reference, reason,
});
const conditionFindings = condition.extend({ equalBypassIndexes: indexes, unknownBypassIndexes: indexes });
const ruleFindings = rule.extend({
  conditions: z.strictObject({ state: sourceState, records: z.array(conditionFindings).max(4) }),
  updatedOffsetSeconds: offset, activity: z.enum(["active_blocking", "not_active_blocking", "unknown"]),
  referencingBypassIndexes: indexes, unknownBypassIndexes: indexes,
});
const rowCount = z.number().int().min(0).max(8);
const findingsShape = z.strictObject({
  ...context,
  bypasses: z.strictObject({ ...collectionContext, records: z.array(bypassFindings).max(8), scopeIdentity: scopeIdentitySchema }),
  rules: z.strictObject({ ...collectionContext, records: z.array(ruleFindings).max(8), scopeIdentity: scopeIdentitySchema }),
  summary: z.strictObject({
    bypasses: rowCount, referencedBypasses: rowCount, unreferencedBypasses: rowCount, unresolvedBypasses: rowCount,
    rules: rowCount, activeBlockingRules: rowCount, inactiveOrNonblockingRules: rowCount, unknownRuleActivity: rowCount,
    conditions: z.number().int().min(0).max(32), equalConditionPairs: z.number().int().min(0).max(256),
    unknownConditionPairs: z.number().int().min(0).max(256),
  }),
  referenceSharePercent: z.number().min(0).max(100).nullable(),
  comparisonCoverage: z.number().min(0).max(1).nullable(), dataQuality: sourceState,
});
type Findings = z.infer<typeof findingsShape>;

function scopeIdentity(s: Input, source: Input["bypasses"] | Input["rules"]): ScopeIdentity {
  if ((source.teamAlias !== null && source.teamAlias !== s.teamAlias)
    || (source.projectAlias !== null && source.projectAlias !== s.projectAlias)) return "mismatch";
  return source.teamAlias !== null && source.projectAlias !== null ? "matched" : "unknown";
}
function ruleActivity(r: Rule): Relation {
  if (r.active === false || ["allow", "challenge", "log", "other"].includes(r.action)) return false;
  return r.active === true && ["block", "deny", "drop"].includes(r.action) ? true : null;
}
function literalRelation(b: Bypass, c: Condition): Relation {
  if (c.kind === "other" || (b.targetAlias !== null && c.targetAlias !== null && b.targetAlias !== c.targetAlias)) return false;
  return c.kind === "address" && b.targetAlias !== null && c.targetAlias !== null ? true : null;
}
function literalPresence(r: Rule, values: Relation[]): Relation {
  if (values.some(v => v === true)) return true;
  return r.conditions.state === "complete" && values.every(v => v === false) ? false : null;
}
const conjunction = (a: Relation, b: Relation): Relation => a === false || b === false ? false : a === true && b === true ? true : null;
const captureOffset = (value: number | null, capturedAt: number) => value === null ? null : value - capturedAt;
const knownTime = (value: number | null, capturedAt: number) => value !== null && value <= capturedAt;
const selectedIndexes = (values: Relation[], selected: Relation) => values.flatMap((value, index) => value === selected ? [index] : []);

function classify(s: Input, bypassScope: ScopeIdentity, ruleScope: ScopeIdentity, values: Relation[]): Pick<z.infer<typeof bypassFindings>, "reference" | "reason"> {
  let why: z.infer<typeof reason>;
  if (s.rules.state === "unavailable") why = "rule_source_unavailable";
  else if (bypassScope === "mismatch") why = "bypass_scope_mismatch";
  else if (ruleScope === "mismatch") why = "rule_scope_mismatch";
  else if (bypassScope === "unknown") why = "bypass_scope_unknown";
  else if (ruleScope === "unknown") why = "rule_scope_unknown";
  else if (values.some(v => v === true)) why = "known_reference";
  else if (values.some(v => v === null)) why = "unresolved_rule_pairs";
  else if (s.rules.state === "partial") why = "partial_rule_selection";
  else why = "complete_no_reference";
  return { reference: why === "known_reference" ? "referenced" : why === "complete_no_reference" ? "not_referenced" : "unknown", reason: why };
}
function bypassesComplete(s: Input): boolean {
  return s.bypasses.state === "complete" && scopeIdentity(s, s.bypasses) === "matched"
    && s.bypasses.records.every(b => b.targetAlias !== null && b.noteAlias !== null && b.action !== "unknown" && knownTime(b.createdAt, s.capturedAt));
}
function rulesComplete(s: Input): boolean {
  return s.rules.state === "complete" && scopeIdentity(s, s.rules) === "matched"
    && s.rules.records.every(r => r.nameAlias !== null && r.active !== null && r.action !== "unknown" && knownTime(r.updatedAt, s.capturedAt)
      && r.conditions.state === "complete" && r.conditions.records.every(c => c.kind !== "unknown" && c.targetAlias !== null && c.operator !== "unknown" && c.negated !== null));
}
function derive(s: Input): Findings {
  const bypasses = [...s.bypasses.records].sort((a, b) => compare(a.alias, b.alias));
  const rules = [...s.rules.records].sort((a, b) => compare(a.alias, b.alias))
    .map(r => ({ ...r, conditions: { state: r.conditions.state, records: [...r.conditions.records].sort((a, b) => compare(a.alias, b.alias)) } }));
  const bypassScope = scopeIdentity(s, s.bypasses), ruleScope = scopeIdentity(s, s.rules);
  const rawRelations = rules.map(r => r.conditions.records.map(c => bypasses.map(b => literalRelation(b, c))));
  const activities = rules.map(ruleActivity);
  const scoped = bypassScope === "matched" && ruleScope === "matched" && s.rules.state !== "unavailable";
  const pairs = rules.map((r, ri) => bypasses.map((_, bi) => scoped
    ? conjunction(activities[ri]!, literalPresence(r, rawRelations[ri]!.map(values => values[bi]!))) : null));
  const bypassRows = bypasses.map((b, bi) => {
    const values = pairs.map(row => row[bi]!);
    return { ...b, createdOffsetSeconds: captureOffset(b.createdAt, s.capturedAt),
      referencingRuleIndexes: selectedIndexes(values, true), unknownRuleIndexes: selectedIndexes(values, null),
      ...classify(s, bypassScope, ruleScope, values) };
  });
  const ruleRows = rules.map((r, ri) => ({
    ...r, conditions: { state: r.conditions.state, records: r.conditions.records.map((c, ci) => ({
      ...c, equalBypassIndexes: selectedIndexes(rawRelations[ri]![ci]!, true), unknownBypassIndexes: selectedIndexes(rawRelations[ri]![ci]!, null),
    })) }, updatedOffsetSeconds: captureOffset(r.updatedAt, s.capturedAt),
    activity: activities[ri] === true ? "active_blocking" as const : activities[ri] === false ? "not_active_blocking" as const : "unknown" as const,
    referencingBypassIndexes: selectedIndexes(pairs[ri]!, true), unknownBypassIndexes: selectedIndexes(pairs[ri]!, null),
  }));
  const referenced = bypassRows.filter(b => b.reference === "referenced").length;
  const unreferenced = bypassRows.filter(b => b.reference === "not_referenced").length;
  const unresolved = bypassRows.length - referenced - unreferenced;
  return {
    scopeAlias: s.scopeAlias, teamAlias: s.teamAlias, projectAlias: s.projectAlias, capturedAt: s.capturedAt, basis: s.basis,
    bypasses: { state: s.bypasses.state, teamAlias: s.bypasses.teamAlias, projectAlias: s.bypasses.projectAlias, records: bypassRows, scopeIdentity: bypassScope },
    rules: { state: s.rules.state, teamAlias: s.rules.teamAlias, projectAlias: s.rules.projectAlias, records: ruleRows, scopeIdentity: ruleScope },
    summary: {
      bypasses: bypassRows.length, referencedBypasses: referenced, unreferencedBypasses: unreferenced, unresolvedBypasses: unresolved,
      rules: ruleRows.length, activeBlockingRules: activities.filter(v => v === true).length,
      inactiveOrNonblockingRules: activities.filter(v => v === false).length, unknownRuleActivity: activities.filter(v => v === null).length,
      conditions: rawRelations.reduce((total, rows) => total + rows.length, 0),
      equalConditionPairs: rawRelations.flat(2).filter(v => v === true).length,
      unknownConditionPairs: rawRelations.flat(2).filter(v => v === null).length,
    },
    referenceSharePercent: referenced + unreferenced ? pct(referenced, referenced + unreferenced) : null,
    comparisonCoverage: bypassRows.length ? (referenced + unreferenced) / bypassRows.length : null,
    dataQuality: s.bypasses.state === "unavailable" && s.rules.state === "unavailable" ? "unavailable"
      : !unresolved && bypassesComplete(s) && rulesComplete(s) ? "complete" : "partial",
  };
}

export const FirewallExceptionReferenceFindings = findingsShape.superRefine((f, ctx) => {
  const parsed = FirewallExceptionReferenceInput.safeParse({
    scopeAlias: f.scopeAlias, teamAlias: f.teamAlias, projectAlias: f.projectAlias, capturedAt: f.capturedAt, basis: f.basis,
    bypasses: { state: f.bypasses.state, teamAlias: f.bypasses.teamAlias, projectAlias: f.bypasses.projectAlias,
      records: f.bypasses.records.map(({ alias, targetAlias, action, noteAlias, createdAt }) => ({ alias, targetAlias, action, noteAlias, createdAt })) },
    rules: { state: f.rules.state, teamAlias: f.rules.teamAlias, projectAlias: f.rules.projectAlias,
      records: f.rules.records.map(({ alias, nameAlias, active, action, updatedAt, conditions }) => ({
        alias, nameAlias, active, action, updatedAt,
        conditions: { state: conditions.state, records: conditions.records.map(({ alias, kind, targetAlias, operator, negated }) => ({ alias, kind, targetAlias, operator, negated })) },
      })) },
  });
  if (!parsed.success || JSON.stringify(f) !== JSON.stringify(derive(parsed.data))) {
    ctx.addIssue({ code: "custom", message: "Findings must retain canonical observations, exact raw and scoped relations, reciprocal indexes, offsets, reasons, counts, share, coverage and quality" });
  }
});

export function assessFirewallExceptionReference(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const s = FirewallExceptionReferenceInput.parse(raw);
  const findings = FirewallExceptionReferenceFindings.parse(derive(s));
  if (findings.referenceSharePercent === null) return { kind: "not_scored", reason: "insufficient_evidence", findings };
  const coverage = findings.comparisonCoverage!, partial = findings.dataQuality !== "complete";
  return snapshotReport({
    tool: TOOL,
    scope: { scope: s.scopeAlias, team: s.teamAlias, project: s.projectAlias, captured_at: s.capturedAt, source: "supplied normalized exception and rule references" },
    decision: {
      verdict: partial ? "partial_firewall_exception_references" : findings.summary.referencedBypasses ? "observed_firewall_exception_references" : "no_observed_firewall_exception_references",
      headline: findings.summary.referencedBypasses + " / " + (findings.summary.referencedBypasses + findings.summary.unreferencedBypasses) + " determinate supplied exceptions have literal address references in explicitly active blocking rules.",
      score: findings.referenceSharePercent,
      score_semantics: "Referenced / determinate supplied exception rows (%). A descriptive literal-reference share, not rule applicability, effective bypass, orphan status, risk or security effectiveness.",
      confidence: coverage, counts: findings.summary,
      rationale: [
        "Exact caller-normalized address aliases establish literal references only. Operators and negation remain context; no condition or address expression is evaluated.",
        "Both collection identities must match. Known positive references survive partial selections; a negative requires complete rules and no unresolved rule pair.",
        "Confidence is determinate / supplied exception rows. Raw condition equalities, rule activity and timestamps remain independent evidence when scope or missing observations prevent a primary comparison.",
      ],
    },
    sources: [
      { source: "supplied_firewall_exceptions", status: bypassesComplete(s) ? "ok" : "degraded", records: s.bypasses.records.length },
      { source: "supplied_firewall_rule_references", status: rulesComplete(s) ? "ok" : "degraded", records: s.rules.records.length },
    ],
    degraded: partial ? [{
      source: "supplied_firewall_exception_evidence", code: "partial_data",
      reason: "Partial sources, unresolved references, identity disagreements, unknown metadata or future timestamps remain visible.",
      impact: "Known references can retain full numerical coverage with incomplete independent context; no actual filtering or bypass effect is established.",
      confidence_penalty: 1 - coverage,
    }] : [],
    affected: [],
    impact: "Supplied configuration-reference observations only. No traffic matching, exception override, enforced policy, vulnerability, stale entry, removal safety or incident cause is established.",
    skillPath: "packages/vercel/src/tools/tl_firewall_bypass_audit/MIGRATION.md",
    rules: [
      "Supply one focal team/project and at most eight exceptions plus eight rules with four conditions each. Completeness describes only the supplied selection.",
      "Known inactive rules or known nonblocking actions are decisive false components. Complete absence of a literal condition reference is also decisive even if rule activity is unknown.",
      "Raw condition equalities retain both equal and unknown exception indexes independently of activity and scope. Scoped positive and unknown rule pairs retain reciprocal indexes; negatives are their complement in the complete supplied pair domain.",
      "A complete empty rule selection gives a known no-reference for each accepted exception. Partial or unavailable empty selections never establish absence.",
      "Every accepted field, inactive rule, unknown observation and signed capture-relative timestamp survives scored and unscored results. Future times remain evidence, without an inferred stale-entry threshold.",
      "Use normalized non-sensitive aliases only. No IP, CIDR, expression, token, credential or free-text note is accepted. Alias syntax cannot attest authorization, anonymization or consistent normalization.",
      "No provider call, credential load, file read, network probe, bypass attempt, persistence, configuration change or remediation occurs.",
    ], findings,
  }, now);
}
