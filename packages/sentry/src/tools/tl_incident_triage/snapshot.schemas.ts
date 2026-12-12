// Explicit incident and rule lookup identities; supplied observations only.
import { z } from "zod";
import { observationId, epochSeconds, sourceState, compare, pct } from "@hugr-datadog/shared/protocol/snapshot";

const ruleReference = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("known"), alias: observationId }),
  z.strictObject({ state: z.literal("none") }),
  z.strictObject({ state: z.literal("unknown") }),
]);
const outcome = z.enum(["found", "confirmed_absent", "unknown"]);
const incidentLookup = z.strictObject({
  requestedAlias: observationId,
  outcome,
  returnedAlias: observationId.nullable(),
  status: z.enum(["warning", "critical", "resolved", "other", "unknown"]),
  startedAt: epochSeconds.nullable(),
  detectedAt: epochSeconds.nullable(),
  ruleRef: ruleReference,
});
const ruleLookup = z.strictObject({
  requestedAlias: observationId,
  outcome,
  returnedAlias: observationId.nullable(),
  status: z.enum(["active", "inactive", "other", "unknown"]),
  aggregateAlias: observationId.nullable(),
  timeWindowMinutes: z.number().int().min(0).max(525_600).nullable(),
  threshold: z.number().finite().min(-1_000_000_000).max(1_000_000_000).nullable(),
});
const context = {
  scopeAlias: observationId,
  capturedAt: epochSeconds,
  basis: z.literal("supplied_incident_rule_associations"),
};

export const IncidentRuleAssociationInput = z.strictObject({
  ...context,
  selections: z.strictObject({ state: sourceState, incidentAliases: z.array(observationId).max(6) }),
  incidents: z.strictObject({ state: sourceState, records: z.array(incidentLookup).max(6) }),
  rules: z.strictObject({ state: sourceState, records: z.array(ruleLookup).max(6) }),
}).superRefine((s, ctx) => {
  for (const [family, state, keys] of [
    ["selections", s.selections.state, s.selections.incidentAliases],
    ["incidents", s.incidents.state, s.incidents.records.map(r => r.requestedAlias)],
    ["rules", s.rules.state, s.rules.records.map(r => r.requestedAlias)],
  ] as const) {
    if (state === "unavailable" && keys.length) {
      ctx.addIssue({ code: "custom", path: [family], message: "Unavailable source must contain no observations" });
    }
    if (new Set(keys).size !== keys.length) {
      ctx.addIssue({ code: "custom", path: [family], message: "Duplicate key within a source namespace" });
    }
  }
  s.incidents.records.forEach((r, i) => {
    if (r.outcome === "found" ? r.returnedAlias === null : r.returnedAlias !== null
      || r.status !== "unknown" || r.startedAt !== null || r.detectedAt !== null || r.ruleRef.state !== "unknown") {
      ctx.addIssue({ code: "custom", path: ["incidents", "records", i], message: "Found incident requires returned identity; nonfound incident requires null/unknown context" });
    }
  });
  s.rules.records.forEach((r, i) => {
    if (r.outcome === "found" ? r.returnedAlias === null : r.returnedAlias !== null
      || r.status !== "unknown" || r.aggregateAlias !== null || r.timeWindowMinutes !== null || r.threshold !== null) {
      ctx.addIssue({ code: "custom", path: ["rules", "records", i], message: "Found rule requires returned identity; nonfound rule requires null/unknown context" });
    }
  });
});
type Input = z.infer<typeof IncidentRuleAssociationInput>;
type IncidentLookup = z.infer<typeof incidentLookup>;
type RuleLookup = z.infer<typeof ruleLookup>;

const index = z.number().int().min(0).max(5);
const count = z.number().int().min(0).max(6);
const offset = z.number().int().min(-4_102_444_800).max(4_102_444_800).nullable();
const identityResolution = z.enum([
  "identity_matched", "identity_mismatch", "confirmed_absent", "lookup_unknown", "lookup_not_supplied", "source_unavailable",
]);
type IdentityResolution = z.infer<typeof identityResolution>;
const selectionFinding = z.strictObject({
  incidentAlias: observationId,
  incidentIndex: index.nullable(),
  incidentResolution: identityResolution,
  ruleIndex: index.nullable(),
  ruleResolution: z.enum([
    "identity_matched", "identity_mismatch", "confirmed_absent", "reference_none", "reference_unknown",
    "lookup_unknown", "lookup_not_supplied", "source_unavailable", "incident_unresolved", "incident_absent",
  ]),
  classification: z.enum(["matched_rule", "rule_absent", "incident_absent", "no_rule", "unresolved"]),
});
type SelectionFinding = z.infer<typeof selectionFinding>;
const findingsShape = z.strictObject({
  ...context,
  selections: z.strictObject({ state: sourceState, records: z.array(selectionFinding).max(6) }),
  incidents: z.strictObject({
    state: sourceState,
    records: z.array(incidentLookup.extend({
      selectionIndex: index.nullable(),
      rawRuleIndex: index.nullable(),
      startedOffsetSeconds: offset,
      detectedOffsetSeconds: offset,
    })).max(6),
  }),
  rules: z.strictObject({
    state: sourceState,
    records: z.array(ruleLookup.extend({
      selectionIndexes: z.array(index).max(6),
      rawIncidentIndexes: z.array(index).max(6),
    })).max(6),
  }),
  counts: z.strictObject({
    selectedIncidents: count,
    matchedRules: count,
    absentIncidents: count,
    absentRules: count,
    noRuleReferences: count,
    unresolvedSelections: count,
    determinateSelections: count,
    associationGaps: count,
    suppliedIncidentLookups: count,
    usedIncidentLookups: count,
    unusedIncidentLookups: count,
    suppliedRuleLookups: count,
    usedRuleLookups: count,
    unusedRuleLookups: count,
    rawReferencedRuleLookups: count,
  }),
  coverage: z.strictObject({ state: z.enum(["complete", "partial"]), determinateSelectionFraction: z.number().min(0).max(1).nullable() }),
  associationGapSharePercent: z.number().min(0).max(100).nullable(),
});
type Findings = z.infer<typeof findingsShape>;

export function incidentEvidenceIncomplete(r: IncidentLookup): boolean {
  return r.outcome === "unknown" || (r.outcome === "found" && (
    r.returnedAlias !== r.requestedAlias || r.status === "unknown" || r.startedAt === null || r.detectedAt === null || r.ruleRef.state === "unknown"
  ));
}
export function ruleEvidenceIncomplete(r: RuleLookup): boolean {
  return r.outcome === "unknown" || (r.outcome === "found" && (
    r.returnedAlias !== r.requestedAlias || r.status === "unknown" || r.aggregateAlias === null || r.timeWindowMinutes === null || r.threshold === null
  ));
}
function resolveIdentity(row: IncidentLookup | RuleLookup | undefined, state: Input["incidents"]["state"]): IdentityResolution {
  if (!row) return state === "unavailable" ? "source_unavailable" : "lookup_not_supplied";
  if (row.outcome === "confirmed_absent") return "confirmed_absent";
  if (row.outcome === "unknown") return "lookup_unknown";
  return row.returnedAlias === row.requestedAlias ? "identity_matched" : "identity_mismatch";
}

export function deriveIncidentRuleAssociation(s: Input): Findings {
  const selectedAliases = [...s.selections.incidentAliases].sort(compare);
  const incidents = [...s.incidents.records].sort((a, b) => compare(a.requestedAlias, b.requestedAlias));
  const rules = [...s.rules.records].sort((a, b) => compare(a.requestedAlias, b.requestedAlias));
  const selectionIndexes = new Map(selectedAliases.map((alias, i) => [alias, i]));
  const incidentIndexes = new Map(incidents.map((r, i) => [r.requestedAlias, i]));
  const ruleIndexes = new Map(rules.map((r, i) => [r.requestedAlias, i]));
  const selections = selectedAliases.map<SelectionFinding>(incidentAlias => {
    const incidentIndex = incidentIndexes.get(incidentAlias) ?? null;
    const incident = incidentIndex === null ? undefined : incidents[incidentIndex];
    const incidentResolution = resolveIdentity(incident, s.incidents.state);
    const base = { incidentAlias, incidentIndex, incidentResolution, ruleIndex: null };
    if (incidentResolution === "confirmed_absent") return { ...base, ruleResolution: "incident_absent", classification: "incident_absent" };
    if (incidentResolution !== "identity_matched") return { ...base, ruleResolution: "incident_unresolved", classification: "unresolved" };
    const reference = incident!.ruleRef;
    if (reference.state === "none") return { ...base, ruleResolution: "reference_none", classification: "no_rule" };
    if (reference.state === "unknown") return { ...base, ruleResolution: "reference_unknown", classification: "unresolved" };
    const ruleIndex = ruleIndexes.get(reference.alias) ?? null;
    const rule = ruleIndex === null ? undefined : rules[ruleIndex];
    const ruleResolution = resolveIdentity(rule, s.rules.state);
    return {
      ...base, ruleIndex, ruleResolution,
      classification: ruleResolution === "identity_matched" ? "matched_rule" : ruleResolution === "confirmed_absent" ? "rule_absent" : "unresolved",
    };
  });
  const incidentRows = incidents.map(r => ({
    ...r,
    selectionIndex: selectionIndexes.get(r.requestedAlias) ?? null,
    rawRuleIndex: r.ruleRef.state === "known" ? ruleIndexes.get(r.ruleRef.alias) ?? null : null,
    startedOffsetSeconds: r.startedAt === null ? null : r.startedAt - s.capturedAt,
    detectedOffsetSeconds: r.detectedAt === null ? null : r.detectedAt - s.capturedAt,
  }));
  const ruleRows = rules.map((r, i) => ({
    ...r,
    selectionIndexes: selections.flatMap((selected, j) => selected.ruleIndex === i ? [j] : []),
    rawIncidentIndexes: incidentRows.flatMap((incident, j) => incident.rawRuleIndex === i ? [j] : []),
  }));
  const matchedRules = selections.filter(r => r.classification === "matched_rule").length;
  const absentIncidents = selections.filter(r => r.classification === "incident_absent").length;
  const absentRules = selections.filter(r => r.classification === "rule_absent").length;
  const noRuleReferences = selections.filter(r => r.classification === "no_rule").length;
  const associationGaps = absentIncidents + absentRules + noRuleReferences;
  const determinateSelections = matchedRules + associationGaps;
  const unresolvedSelections = selections.length - determinateSelections;
  const usedIncidentLookups = incidentRows.filter(r => r.selectionIndex !== null).length;
  const usedRuleLookups = ruleRows.filter(r => r.selectionIndexes.length > 0).length;
  const partial = s.selections.state !== "complete" || s.incidents.state !== "complete" || s.rules.state !== "complete"
    || unresolvedSelections > 0 || incidents.some(incidentEvidenceIncomplete) || rules.some(ruleEvidenceIncomplete);
  return {
    scopeAlias: s.scopeAlias, capturedAt: s.capturedAt, basis: s.basis,
    selections: { state: s.selections.state, records: selections },
    incidents: { state: s.incidents.state, records: incidentRows },
    rules: { state: s.rules.state, records: ruleRows },
    counts: {
      selectedIncidents: selections.length, matchedRules, absentIncidents, absentRules, noRuleReferences, unresolvedSelections, determinateSelections, associationGaps,
      suppliedIncidentLookups: incidents.length, usedIncidentLookups, unusedIncidentLookups: incidents.length - usedIncidentLookups,
      suppliedRuleLookups: rules.length, usedRuleLookups, unusedRuleLookups: rules.length - usedRuleLookups,
      rawReferencedRuleLookups: ruleRows.filter(r => r.rawIncidentIndexes.length > 0).length,
    },
    coverage: { state: partial ? "partial" : "complete", determinateSelectionFraction: selections.length ? determinateSelections / selections.length : null },
    associationGapSharePercent: determinateSelections ? pct(associationGaps, determinateSelections) : null,
  };
}

export const IncidentRuleAssociationFindings = findingsShape.superRefine((f, ctx) => {
  const input = IncidentRuleAssociationInput.safeParse({
    scopeAlias: f.scopeAlias, capturedAt: f.capturedAt, basis: f.basis,
    selections: { state: f.selections.state, incidentAliases: f.selections.records.map(r => r.incidentAlias) },
    incidents: { state: f.incidents.state, records: f.incidents.records.map(({ requestedAlias, outcome, returnedAlias, status, startedAt, detectedAt, ruleRef }) => ({ requestedAlias, outcome, returnedAlias, status, startedAt, detectedAt, ruleRef })) },
    rules: { state: f.rules.state, records: f.rules.records.map(({ requestedAlias, outcome, returnedAlias, status, aggregateAlias, timeWindowMinutes, threshold }) => ({ requestedAlias, outcome, returnedAlias, status, aggregateAlias, timeWindowMinutes, threshold })) },
  });
  if (!input.success || JSON.stringify(f) !== JSON.stringify(deriveIncidentRuleAssociation(input.data))) {
    ctx.addIssue({ code: "custom", message: "Findings must retain sorted observations and exact identity chains, raw references, indexes, offsets, counts, coverage and share" });
  }
});
