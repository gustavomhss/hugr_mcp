import { describe, it, expect } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import {
  TOOL, IncidentRuleAssociationInput, IncidentRuleAssociationFindings, assessIncidentRuleAssociation,
} from "./snapshot.js";

const now = () => new Date("2026-01-01T00:00:00Z");
const base = () => ({
  scopeAlias: "sample", capturedAt: 1000, basis: "supplied_incident_rule_associations",
  selections: { state: "complete", incidentAliases: ["f", "e", "d", "c", "b", "a"] },
  incidents: { state: "complete", records: [
    { requestedAlias: "z", outcome: "found", returnedAlias: "z", status: "unknown", startedAt: null, detectedAt: 900, ruleRef: { state: "known", alias: "r3" } },
    { requestedAlias: "e", outcome: "found", returnedAlias: "foreign", status: "other", startedAt: 700, detectedAt: 750, ruleRef: { state: "known", alias: "r1" } },
    { requestedAlias: "d", outcome: "found", returnedAlias: "d", status: "warning", startedAt: 800, detectedAt: 810, ruleRef: { state: "none" } },
    { requestedAlias: "c", outcome: "confirmed_absent", returnedAlias: null, status: "unknown", startedAt: null, detectedAt: null, ruleRef: { state: "unknown" } },
    { requestedAlias: "b", outcome: "found", returnedAlias: "b", status: "critical", startedAt: 800, detectedAt: 810, ruleRef: { state: "known", alias: "r2" } },
    { requestedAlias: "a", outcome: "found", returnedAlias: "a", status: "resolved", startedAt: 1100, detectedAt: 900, ruleRef: { state: "known", alias: "r1" } },
  ] },
  rules: { state: "complete", records: [
    { requestedAlias: "r6", outcome: "found", returnedAlias: "r6", status: "other", aggregateAlias: "count", timeWindowMinutes: 5, threshold: 10 },
    { requestedAlias: "r5", outcome: "unknown", returnedAlias: null, status: "unknown", aggregateAlias: null, timeWindowMinutes: null, threshold: null },
    { requestedAlias: "r4", outcome: "found", returnedAlias: "foreign_rule", status: "active", aggregateAlias: "count", timeWindowMinutes: 5, threshold: 10 },
    { requestedAlias: "r3", outcome: "found", returnedAlias: "r3", status: "active", aggregateAlias: "count", timeWindowMinutes: 5, threshold: 10 },
    { requestedAlias: "r2", outcome: "confirmed_absent", returnedAlias: null, status: "unknown", aggregateAlias: null, timeWindowMinutes: null, threshold: null },
    { requestedAlias: "r1", outcome: "found", returnedAlias: "r1", status: "inactive", aggregateAlias: "rate", timeWindowMinutes: 0, threshold: -5 },
  ] },
});
const expectedCounts = {
  selectedIncidents: 6, matchedRules: 1, absentIncidents: 1, absentRules: 1, noRuleReferences: 1,
  unresolvedSelections: 2, determinateSelections: 4, associationGaps: 3,
  suppliedIncidentLookups: 6, usedIncidentLookups: 5, unusedIncidentLookups: 1,
  suppliedRuleLookups: 6, usedRuleLookups: 2, unusedRuleLookups: 4, rawReferencedRuleLookups: 3,
};
const expected = () => ({
  scopeAlias: "sample", capturedAt: 1000, basis: "supplied_incident_rule_associations",
  selections: { state: "complete", records: [
    { incidentAlias: "a", incidentIndex: 0, incidentResolution: "identity_matched", ruleIndex: 0, ruleResolution: "identity_matched", classification: "matched_rule" },
    { incidentAlias: "b", incidentIndex: 1, incidentResolution: "identity_matched", ruleIndex: 1, ruleResolution: "confirmed_absent", classification: "rule_absent" },
    { incidentAlias: "c", incidentIndex: 2, incidentResolution: "confirmed_absent", ruleIndex: null, ruleResolution: "incident_absent", classification: "incident_absent" },
    { incidentAlias: "d", incidentIndex: 3, incidentResolution: "identity_matched", ruleIndex: null, ruleResolution: "reference_none", classification: "no_rule" },
    { incidentAlias: "e", incidentIndex: 4, incidentResolution: "identity_mismatch", ruleIndex: null, ruleResolution: "incident_unresolved", classification: "unresolved" },
    { incidentAlias: "f", incidentIndex: null, incidentResolution: "lookup_not_supplied", ruleIndex: null, ruleResolution: "incident_unresolved", classification: "unresolved" },
  ] },
  incidents: { state: "complete", records: [
    { requestedAlias: "a", outcome: "found", returnedAlias: "a", status: "resolved", startedAt: 1100, detectedAt: 900, ruleRef: { state: "known", alias: "r1" }, selectionIndex: 0, rawRuleIndex: 0, startedOffsetSeconds: 100, detectedOffsetSeconds: -100 },
    { requestedAlias: "b", outcome: "found", returnedAlias: "b", status: "critical", startedAt: 800, detectedAt: 810, ruleRef: { state: "known", alias: "r2" }, selectionIndex: 1, rawRuleIndex: 1, startedOffsetSeconds: -200, detectedOffsetSeconds: -190 },
    { requestedAlias: "c", outcome: "confirmed_absent", returnedAlias: null, status: "unknown", startedAt: null, detectedAt: null, ruleRef: { state: "unknown" }, selectionIndex: 2, rawRuleIndex: null, startedOffsetSeconds: null, detectedOffsetSeconds: null },
    { requestedAlias: "d", outcome: "found", returnedAlias: "d", status: "warning", startedAt: 800, detectedAt: 810, ruleRef: { state: "none" }, selectionIndex: 3, rawRuleIndex: null, startedOffsetSeconds: -200, detectedOffsetSeconds: -190 },
    { requestedAlias: "e", outcome: "found", returnedAlias: "foreign", status: "other", startedAt: 700, detectedAt: 750, ruleRef: { state: "known", alias: "r1" }, selectionIndex: 4, rawRuleIndex: 0, startedOffsetSeconds: -300, detectedOffsetSeconds: -250 },
    { requestedAlias: "z", outcome: "found", returnedAlias: "z", status: "unknown", startedAt: null, detectedAt: 900, ruleRef: { state: "known", alias: "r3" }, selectionIndex: null, rawRuleIndex: 2, startedOffsetSeconds: null, detectedOffsetSeconds: -100 },
  ] },
  rules: { state: "complete", records: [
    { requestedAlias: "r1", outcome: "found", returnedAlias: "r1", status: "inactive", aggregateAlias: "rate", timeWindowMinutes: 0, threshold: -5, selectionIndexes: [0], rawIncidentIndexes: [0, 4] },
    { requestedAlias: "r2", outcome: "confirmed_absent", returnedAlias: null, status: "unknown", aggregateAlias: null, timeWindowMinutes: null, threshold: null, selectionIndexes: [1], rawIncidentIndexes: [1] },
    { requestedAlias: "r3", outcome: "found", returnedAlias: "r3", status: "active", aggregateAlias: "count", timeWindowMinutes: 5, threshold: 10, selectionIndexes: [], rawIncidentIndexes: [5] },
    { requestedAlias: "r4", outcome: "found", returnedAlias: "foreign_rule", status: "active", aggregateAlias: "count", timeWindowMinutes: 5, threshold: 10, selectionIndexes: [], rawIncidentIndexes: [] },
    { requestedAlias: "r5", outcome: "unknown", returnedAlias: null, status: "unknown", aggregateAlias: null, timeWindowMinutes: null, threshold: null, selectionIndexes: [], rawIncidentIndexes: [] },
    { requestedAlias: "r6", outcome: "found", returnedAlias: "r6", status: "other", aggregateAlias: "count", timeWindowMinutes: 5, threshold: 10, selectionIndexes: [], rawIncidentIndexes: [] },
  ] },
  counts: expectedCounts,
  coverage: { state: "partial", determinateSelectionFraction: 4 / 6 },
  associationGapSharePercent: 75,
});
const known = () => ({
  scopeAlias: "sample", capturedAt: 1000, basis: "supplied_incident_rule_associations",
  selections: { state: "complete", incidentAliases: ["a"] },
  incidents: { state: "complete", records: [
    { requestedAlias: "a", outcome: "found", returnedAlias: "a", status: "resolved", startedAt: 800, detectedAt: 810, ruleRef: { state: "known", alias: "rule" } },
  ] },
  rules: { state: "complete", records: [
    { requestedAlias: "rule", outcome: "found", returnedAlias: "rule", status: "inactive", aggregateAlias: "count", timeWindowMinutes: 0, threshold: 0 },
  ] },
});
function scored(raw: unknown = base()) {
  const result = assessIncidentRuleAssociation(raw, now);
  if (result.kind !== "validated_candidate") throw Error("Expected a scored association snapshot");
  const prepared = prepareQualifiedEnvelope(TOOL, result.envelope, IncidentRuleAssociationFindings);
  if (!prepared.ok) throw Error(prepared.reason);
  return result.envelope;
}

describe(TOOL, () => {
  it("retains full handwritten findings, both identity checks and separate raw references", () => {
    const e = scored();
    expect(e.findings).toEqual(expected());
    expect(e.decision).toMatchObject({ score: 75, confidence: 4 / 6, counts: expectedCounts, verdict: "partial_incident_rule_associations" });
    expect(e.join.sources).toEqual([
      { source: "supplied_incident_selection", status: "ok", records: 6 },
      { source: "supplied_incident_lookups", status: "degraded", records: 6 },
      { source: "supplied_rule_lookups", status: "degraded", records: 6 },
    ]);
    expect(e.impact.affected_resources).toEqual([]);
    expect(e.impact.blast_radius).toEqual({ operational_impact_known: false });
    expect(e.next_actions).toEqual([]);
    expect(e.join.edges).toEqual([]);
    expect(e.memory.persisted).toBe(false);
  });

  it("retains mismatched, unused and independently known metadata in complete unscored findings", () => {
    const f = expected();
    const findings = {
      ...f,
      selections: { state: "complete", records: [
        { incidentAlias: "e", incidentIndex: 4, incidentResolution: "identity_mismatch", ruleIndex: null, ruleResolution: "incident_unresolved", classification: "unresolved" },
        { incidentAlias: "f", incidentIndex: null, incidentResolution: "lookup_not_supplied", ruleIndex: null, ruleResolution: "incident_unresolved", classification: "unresolved" },
      ] },
      incidents: { state: "complete", records: f.incidents.records.map(r => ({ ...r, selectionIndex: r.requestedAlias === "e" ? 0 : null })) },
      rules: { state: "complete", records: f.rules.records.map(r => ({ ...r, selectionIndexes: [] })) },
      counts: { selectedIncidents: 2, matchedRules: 0, absentIncidents: 0, absentRules: 0, noRuleReferences: 0,
        unresolvedSelections: 2, determinateSelections: 0, associationGaps: 0,
        suppliedIncidentLookups: 6, usedIncidentLookups: 1, unusedIncidentLookups: 5,
        suppliedRuleLookups: 6, usedRuleLookups: 0, unusedRuleLookups: 6, rawReferencedRuleLookups: 3 },
      coverage: { state: "partial", determinateSelectionFraction: 0 }, associationGapSharePercent: null,
    };
    expect(assessIncidentRuleAssociation({ ...base(), selections: { state: "complete", incidentAliases: ["f", "e"] } }, now))
      .toEqual({ kind: "not_scored", reason: "insufficient_evidence", findings });
    expect(IncidentRuleAssociationFindings.parse(findings)).toEqual(findings);
  });

  it("honors explicitly selected resolved incidents and zero configuration observations", () => {
    const e = scored(known());
    expect(e.findings.selections.records[0]).toMatchObject({ classification: "matched_rule", incidentResolution: "identity_matched", ruleResolution: "identity_matched" });
    expect(e.findings.incidents.records[0]?.status).toBe("resolved");
    expect(e.findings.rules.records[0]).toMatchObject({ status: "inactive", timeWindowMinutes: 0, threshold: 0 });
    expect(e.decision).toMatchObject({ score: 0, confidence: 1, verdict: "observed_incident_rule_associations" });
    expect(e.degraded).toEqual([]);
    expect(e).not.toHaveProperty("durationMinutes");
  });

  it("counts selected chains separately when several use one rule lookup", () => {
    const input = known();
    input.selections.incidentAliases.push("b");
    input.incidents.records.push({ ...input.incidents.records[0]!, requestedAlias: "b", returnedAlias: "b" });
    const e = scored(input);
    expect(e.findings.counts).toMatchObject({ selectedIncidents: 2, matchedRules: 2, determinateSelections: 2, usedRuleLookups: 1, rawReferencedRuleLookups: 1 });
    expect(e.findings.rules.records[0]).toMatchObject({ selectionIndexes: [0, 1], rawIncidentIndexes: [0, 1] });
  });

  it("uses the common two-decimal percentage while retaining exact fractional coverage", () => {
    const e = scored({ ...base(), selections: { state: "complete", incidentAliases: ["a", "b", "d", "f"] } });
    expect(e.decision).toMatchObject({ score: 66.67, confidence: 3 / 4 });
    expect(e.findings).toMatchObject({ associationGapSharePercent: 66.67, coverage: { determinateSelectionFraction: 0.75 } });
  });

  it.each(["complete", "partial", "unavailable"])("preserves an empty %s selection without an invented score", state => {
    const result = assessIncidentRuleAssociation({ ...known(), selections: { state, incidentAliases: [] } }, now);
    expect(result).toMatchObject({ kind: "not_scored", findings: {
      selections: { state, records: [] },
      incidents: { records: [{ selectionIndex: null, rawRuleIndex: 0 }] },
      rules: { records: [{ selectionIndexes: [], rawIncidentIndexes: [0] }] },
      coverage: { state: state === "complete" ? "complete" : "partial", determinateSelectionFraction: null }, associationGapSharePercent: null,
    } });
    expect(result).not.toHaveProperty("envelope");
  });

  it.each(["complete", "partial", "unavailable"])("does not turn an empty %s incident source into absence", state => {
    expect(assessIncidentRuleAssociation({ ...known(), incidents: { state, records: [] } }, now)).toMatchObject({ kind: "not_scored", findings: {
      selections: { records: [{ incidentIndex: null, incidentResolution: state === "unavailable" ? "source_unavailable" : "lookup_not_supplied", ruleIndex: null, ruleResolution: "incident_unresolved", classification: "unresolved" }] },
      incidents: { state, records: [] }, counts: { absentIncidents: 0, associationGaps: 0 }, coverage: { determinateSelectionFraction: 0 },
    } });
  });

  it.each(["complete", "partial", "unavailable"])("does not turn an empty %s rule source into absence", state => {
    expect(assessIncidentRuleAssociation({ ...known(), rules: { state, records: [] } }, now)).toMatchObject({ kind: "not_scored", findings: {
      selections: { records: [{ incidentIndex: 0, incidentResolution: "identity_matched", ruleIndex: null, ruleResolution: state === "unavailable" ? "source_unavailable" : "lookup_not_supplied", classification: "unresolved" }] },
      rules: { state, records: [] }, counts: { absentRules: 0, associationGaps: 0 }, coverage: { determinateSelectionFraction: 0 },
    } });
  });

  it("retains explicit incident absence even when no rule source was available", () => {
    const e = scored({ ...known(), incidents: { state: "complete", records: [{ requestedAlias: "a", outcome: "confirmed_absent", returnedAlias: null, status: "unknown", startedAt: null, detectedAt: null, ruleRef: { state: "unknown" } }] }, rules: { state: "unavailable", records: [] } });
    expect(e.findings.selections.records[0]).toMatchObject({ classification: "incident_absent", ruleResolution: "incident_absent" });
    expect(e.decision).toMatchObject({ score: 100, confidence: 1 });
    expect(e.join.sources[1]?.status).toBe("ok");
    expect(e.join.sources[2]?.status).toBe("degraded");
  });

  it("keeps an explicit no-rule reference distinct from unknown, without requiring a rule lookup", () => {
    const input = known();
    const e = scored({ ...input, incidents: { state: "complete", records: [{ ...input.incidents.records[0], ruleRef: { state: "none" } }] }, rules: { state: "complete", records: [] } });
    expect(e.findings.selections.records[0]).toMatchObject({ classification: "no_rule", ruleResolution: "reference_none", ruleIndex: null });
    expect(e.decision).toMatchObject({ score: 100, confidence: 1 });
    expect(e.degraded).toEqual([]);
    expect(assessIncidentRuleAssociation({ ...input, incidents: { state: "complete", records: [{ ...input.incidents.records[0], ruleRef: { state: "unknown" } }] } }, now))
      .toMatchObject({ kind: "not_scored", findings: { selections: { records: [{ ruleResolution: "reference_unknown", classification: "unresolved" }] } } });
  });

  it("does not reinterpret an unknown incident lookup as absent", () => {
    const result = assessIncidentRuleAssociation({ ...known(), incidents: { state: "complete", records: [{ requestedAlias: "a", outcome: "unknown", returnedAlias: null, status: "unknown", startedAt: null, detectedAt: null, ruleRef: { state: "unknown" } }] } }, now);
    expect(result).toMatchObject({ kind: "not_scored", findings: { selections: { records: [{ incidentIndex: 0, incidentResolution: "lookup_unknown", ruleResolution: "incident_unresolved", classification: "unresolved" }] } } });
  });

  it("separates unknown and explicitly absent rule lookup outcomes", () => {
    const input = known();
    const row = { requestedAlias: "rule", outcome: "unknown", returnedAlias: null, status: "unknown", aggregateAlias: null, timeWindowMinutes: null, threshold: null };
    expect(assessIncidentRuleAssociation({ ...input, rules: { state: "complete", records: [row] } }, now)).toMatchObject({ kind: "not_scored", findings: { selections: { records: [{ ruleIndex: 0, ruleResolution: "lookup_unknown", classification: "unresolved" }] } } });
    const e = scored({ ...input, rules: { state: "complete", records: [{ ...row, outcome: "confirmed_absent" }] } });
    expect(e.findings.selections.records[0]).toMatchObject({ ruleIndex: 0, ruleResolution: "confirmed_absent", classification: "rule_absent" });
    expect(e.decision).toMatchObject({ score: 100, confidence: 1 });
    expect(e.degraded).toEqual([]);
    expect(e.join.sources[2]?.status).toBe("ok");
  });

  it("preserves a mismatched incident's raw rule reference without advancing the selected chain", () => {
    const input = known();
    input.incidents.records[0]!.returnedAlias = "other";
    const result = assessIncidentRuleAssociation(input, now);
    expect(result).toMatchObject({ kind: "not_scored", findings: {
      selections: { records: [{ incidentIndex: 0, incidentResolution: "identity_mismatch", ruleIndex: null, ruleResolution: "incident_unresolved" }] },
      incidents: { records: [{ returnedAlias: "other", selectionIndex: 0, rawRuleIndex: 0 }] },
      rules: { records: [{ selectionIndexes: [], rawIncidentIndexes: [0] }] },
      counts: { usedIncidentLookups: 1, usedRuleLookups: 0, rawReferencedRuleLookups: 1 },
    } });
  });

  it("requires a rule's returned identity to match independently of its known metadata", () => {
    const input = known();
    input.rules.records[0]!.returnedAlias = "foreign";
    expect(assessIncidentRuleAssociation(input, now)).toMatchObject({ kind: "not_scored", findings: {
      selections: { records: [{ ruleIndex: 0, ruleResolution: "identity_mismatch", classification: "unresolved" }] },
      rules: { records: [{ returnedAlias: "foreign", status: "inactive", timeWindowMinutes: 0, threshold: 0, selectionIndexes: [0], rawIncidentIndexes: [0] }] },
    } });
  });

  it("does not redirect a requested alias to an unrelated row carrying that returned identity", () => {
    const input = known();
    input.incidents.records[0]!.requestedAlias = "other";
    expect(assessIncidentRuleAssociation(input, now)).toMatchObject({ kind: "not_scored", findings: {
      selections: { records: [{ incidentIndex: null, incidentResolution: "lookup_not_supplied", ruleIndex: null }] },
      incidents: { records: [{ requestedAlias: "other", returnedAlias: "a", selectionIndex: null, rawRuleIndex: 0 }] },
    } });
  });

  it("does not link equal incident/rule alias text without an explicit known reference", () => {
    const input = known();
    const result = assessIncidentRuleAssociation({ ...input,
      incidents: { state: "complete", records: [{ ...input.incidents.records[0], ruleRef: { state: "unknown" } }] },
      rules: { state: "complete", records: [{ ...input.rules.records[0], requestedAlias: "a", returnedAlias: "a" }] },
    }, now);
    expect(result).toMatchObject({ kind: "not_scored", findings: { incidents: { records: [{ rawRuleIndex: null }] }, rules: { records: [{ selectionIndexes: [], rawIncidentIndexes: [] }] } } });
  });

  it("preserves signed timestamp offsets without asserting active duration or chronology", () => {
    const input = known();
    input.incidents.records[0]!.startedAt = 1100;
    input.incidents.records[0]!.detectedAt = 900;
    const e = scored(input);
    expect(e.findings.incidents.records[0]).toMatchObject({ startedAt: 1100, detectedAt: 900, startedOffsetSeconds: 100, detectedOffsetSeconds: -100 });
    expect(e.findings.coverage).toEqual({ state: "complete", determinateSelectionFraction: 1 });
  });

  it("preserves unknown independent metadata while scoring an identity-matched association", () => {
    const input = known();
    const e = scored({ ...input,
      incidents: { state: "complete", records: [{ ...input.incidents.records[0], status: "unknown", startedAt: null, detectedAt: null }] },
      rules: { state: "complete", records: [{ ...input.rules.records[0], status: "unknown", aggregateAlias: null, timeWindowMinutes: null, threshold: null }] },
    });
    expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
    expect(e.findings.coverage.state).toBe("partial");
    expect(e.degraded[0]?.confidence_penalty).toBe(0);
    expect(e.findings.incidents.records[0]).toMatchObject({ startedAt: null, startedOffsetSeconds: null, detectedAt: null, detectedOffsetSeconds: null });
    expect(e.findings.rules.records[0]).toMatchObject({ timeWindowMinutes: null, threshold: null });
  });

  it("reports unused unknown metadata without changing the chain denominator", () => {
    const input = known();
    input.rules.records.push({ ...input.rules.records[0]!, requestedAlias: "unused", returnedAlias: "unused", status: "unknown" });
    const e = scored(input);
    expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
    expect(e.findings.coverage.state).toBe("partial");
    expect(e.findings.counts).toMatchObject({ selectedIncidents: 1, determinateSelections: 1, suppliedRuleLookups: 2, usedRuleLookups: 1, unusedRuleLookups: 1 });
    expect(e.findings.rules.records[1]).toMatchObject({ selectionIndexes: [], rawIncidentIndexes: [] });
  });

  it("retains a known unused raw reference without requiring its omitted rule lookup", () => {
    const input = known();
    input.incidents.records.push({ ...input.incidents.records[0]!, requestedAlias: "unused", returnedAlias: "unused", ruleRef: { state: "known", alias: "omitted" } });
    const e = scored(input);
    expect(e.findings.incidents.records[1]).toMatchObject({ selectionIndex: null, rawRuleIndex: null, ruleRef: { state: "known", alias: "omitted" } });
    expect(e.findings.coverage.state).toBe("complete");
    expect(e.degraded).toEqual([]);
  });

  it("can have complete chain coverage under declared partial source selections", () => {
    const input = known();
    input.selections.state = input.incidents.state = input.rules.state = "partial";
    const e = scored(input);
    expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
    expect(e.join.sources.every(s => s.status === "degraded")).toBe(true);
    expect(e.findings.coverage).toEqual({ state: "partial", determinateSelectionFraction: 1 });
  });

  it("is stable under input ordering and leaves supplied objects unchanged", () => {
    const input = base();
    const before = structuredClone(input);
    const first = scored(input);
    expect(input).toEqual(before);
    input.selections.incidentAliases.reverse(); input.incidents.records.reverse(); input.rules.records.reverse();
    expect(scored(input)).toEqual(first);
  });

  it.each([
    ["extra input", (s: any) => { s.raw = "not accepted"; }],
    ["extra lookup", (s: any) => { s.incidents.records[0].url = "not accepted"; }],
    ["extra ref", (s: any) => { s.incidents.records[0].ruleRef.extra = true; }],
    ["missing source", (s: any) => { delete s.rules; }],
    ["missing metadata", (s: any) => { delete s.rules.records[0].threshold; }],
    ["wrong basis", (s: any) => { s.basis = "live"; }],
    ["invalid alias", (s: any) => { s.scopeAlias = "https://private.example"; }],
    ["long alias", (s: any) => { s.rules.records[0].aggregateAlias = "a".repeat(49); }],
    ["fractional capture", (s: any) => { s.capturedAt = 1.5; }],
    ["zero timestamp", (s: any) => { s.incidents.records[0].startedAt = 0; }],
    ["fractional window", (s: any) => { s.rules.records[0].timeWindowMinutes = 0.5; }],
    ["negative window", (s: any) => { s.rules.records[0].timeWindowMinutes = -1; }],
    ["window out of range", (s: any) => { s.rules.records[0].timeWindowMinutes = 525601; }],
    ["nonfinite threshold", (s: any) => { s.rules.records[0].threshold = Infinity; }],
    ["threshold out of range", (s: any) => { s.rules.records[0].threshold = 1000000001; }],
    ["unknown enum", (s: any) => { s.incidents.records[0].status = "healthy"; }],
    ["duplicate selection", (s: any) => { s.selections.incidentAliases.push("a"); }],
    ["duplicate incident request", (s: any) => { s.incidents.records.push({ ...s.incidents.records[0] }); }],
    ["duplicate rule request", (s: any) => { s.rules.records.push({ ...s.rules.records[0] }); }],
    ["found incident without identity", (s: any) => { s.incidents.records[0].returnedAlias = null; }],
    ["found rule without identity", (s: any) => { s.rules.records[0].returnedAlias = null; }],
    ["absent incident with metadata", (s: any) => { s.incidents.records[0].outcome = "confirmed_absent"; s.incidents.records[0].returnedAlias = null; }],
    ["unknown rule with metadata", (s: any) => { s.rules.records[0].outcome = "unknown"; s.rules.records[0].returnedAlias = null; }],
    ["unavailable selections", (s: any) => { s.selections.state = "unavailable"; }],
    ["unavailable incidents", (s: any) => { s.incidents.state = "unavailable"; }],
    ["unavailable rules", (s: any) => { s.rules.state = "unavailable"; }],
  ] as const)("rejects %s", (_label, change) => {
    const input = known(); change(input);
    expect(IncidentRuleAssociationInput.safeParse(input).success).toBe(false);
    expect(() => assessIncidentRuleAssociation(input, now)).toThrow();
  });

  it.each(["selections", "incidents", "rules"])("rejects a seventh %s record", family => {
    const input = base();
    if (family === "selections") input.selections.incidentAliases.push("seventh");
    if (family === "incidents") input.incidents.records.push({ ...input.incidents.records[0]!, requestedAlias: "seventh" });
    if (family === "rules") input.rules.records.push({ ...input.rules.records[0]!, requestedAlias: "seventh" });
    expect(IncidentRuleAssociationInput.safeParse(input).success).toBe(false);
  });

  it.each([
    ["selection order", (f: any) => f.selections.records.reverse()],
    ["incident order", (f: any) => f.incidents.records.reverse()],
    ["rule order", (f: any) => f.rules.records.reverse()],
    ["rule attribution", (f: any) => { f.selections.records[4].ruleIndex = 0; }],
    ["mismatch classification", (f: any) => { f.selections.records[4].classification = "matched_rule"; }],
    ["raw reverse index", (f: any) => { f.rules.records[0].rawIncidentIndexes = [0]; }],
    ["validated reverse index", (f: any) => { f.rules.records[0].selectionIndexes = [0, 4]; }],
    ["usage counts", (f: any) => { f.counts.usedRuleLookups = 3; }],
    ["coverage", (f: any) => { f.coverage.determinateSelectionFraction = 1; }],
    ["score", (f: any) => { f.associationGapSharePercent = 0; }],
    ["timestamp offset", (f: any) => { f.incidents.records[0].startedOffsetSeconds = -100; }],
    ["source completeness", (f: any) => { f.incidents.state = "unavailable"; }],
  ] as const)("rejects findings with altered %s", (_label, change) => {
    const findings = expected(); change(findings);
    expect(IncidentRuleAssociationFindings.safeParse(findings).success).toBe(false);
  });

  it("measures maximum-collection dense, mixed and complete unscored fixture bytes without truncation", () => {
    const alias = (prefix: string, i: number) => (prefix + i).padEnd(48, "x");
    const input = {
      scopeAlias: "s".repeat(48), capturedAt: 4_102_444_800, basis: "supplied_incident_rule_associations",
      selections: { state: "partial", incidentAliases: Array.from({ length: 6 }, (_, i) => alias("incident", i)) },
      incidents: { state: "partial", records: Array.from({ length: 6 }, (_, i) => ({
        requestedAlias: alias("incident", i), outcome: "found", returnedAlias: alias("incident", i), status: "resolved", startedAt: 1, detectedAt: 4_102_444_800,
        ruleRef: { state: "known", alias: alias("rule", 0) },
      })) },
      rules: { state: "partial", records: Array.from({ length: 6 }, (_, i) => ({
        requestedAlias: alias("rule", i), outcome: "found", returnedAlias: alias("rule", i), status: "inactive", aggregateAlias: alias("aggregate", i), timeWindowMinutes: 525600, threshold: -1000000000,
      })) },
    };
    const dense = scored(input);
    expect(dense.findings.selections.records).toHaveLength(6);
    expect(dense.findings.incidents.records).toHaveLength(6);
    expect(dense.findings.rules.records).toHaveLength(6);
    expect(dense.findings.rules.records[0]).toMatchObject({ selectionIndexes: [0, 1, 2, 3, 4, 5], rawIncidentIndexes: [0, 1, 2, 3, 4, 5] });
    const mixedInput = structuredClone(input);
    mixedInput.incidents.records.forEach((r, i) => { if (i % 2) r.returnedAlias = alias("mismatch", i); else r.ruleRef.alias = alias("rule", i); });
    mixedInput.rules.records[4]!.returnedAlias = alias("mismatch_rule", 4);
    const mixed = scored(mixedInput);
    const unscoredInput = structuredClone(input);
    unscoredInput.incidents.records.forEach((r, i) => { r.returnedAlias = alias("mismatch", i); });
    const unscored = assessIncidentRuleAssociation(unscoredInput, now);
    expect(unscored.kind).toBe("not_scored");
    if (unscored.kind !== "not_scored") throw Error("Expected complete unscored findings");
    expect(unscored.findings.selections.records).toHaveLength(6);
    expect(unscored.findings.incidents.records).toHaveLength(6);
    expect(unscored.findings.rules.records).toHaveLength(6);
    expect(unscored.findings.rules.records[0]).toMatchObject({ selectionIndexes: [], rawIncidentIndexes: [0, 1, 2, 3, 4, 5] });
    const bytes = (v: unknown) => Buffer.byteLength(JSON.stringify(v), "utf8");
    const measurement = {
      tool: TOOL, selections: 6, incidents: 6, rules: 6, aliasLength: 48,
      inputBytes: bytes(input), denseBytes: bytes(dense), mixedBytes: bytes(mixed),
      unscoredBytes: bytes({ protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: unscored.findings }),
      providerCalls: 0, providerCallBasis: "source_review_only",
    };
    expect(measurement.denseBytes).toBeLessThanOrEqual(20000);
    expect(measurement.mixedBytes).toBeLessThanOrEqual(20000);
    expect(measurement.unscoredBytes).toBeLessThanOrEqual(20000);
    console.log("HUGR_INCIDENT_RULE_ASSOCIATION_BOUND " + JSON.stringify(measurement));
  });
});
