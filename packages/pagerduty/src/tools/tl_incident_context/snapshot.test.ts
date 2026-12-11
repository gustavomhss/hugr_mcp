import { describe, it, expect } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { TOOL, IncidentServiceContextInput, IncidentServiceContextFindings, assessIncidentServiceContext } from "./snapshot.js";

const now = () => new Date("2026-01-01T00:00:00Z");
const known = (alias: string) => ({ state: "known" as const, alias });
const none = () => ({ state: "none" as const });
const unknown = () => ({ state: "unknown" as const });
const teams = (...aliases: string[]) => ({ state: "complete" as const, aliases });
const base = () => IncidentServiceContextInput.parse({
  scopeAlias: "sample", capturedAt: 1000, basis: "supplied_incident_service_context", incidentSourceState: "complete", serviceSourceState: "complete",
  incidents: [
    { incidentAlias: "incident_d", serviceRef: none(), escalationPolicyRef: none(), teams: teams(), status: "other", urgency: "low" },
    { incidentAlias: "incident_b", serviceRef: known("svc_a"), escalationPolicyRef: none(), teams: teams("team_shared", "team_b"), status: "acknowledged", urgency: "low" },
    { incidentAlias: "incident_c", serviceRef: known("svc_bad"), escalationPolicyRef: known("policy_c"), teams: teams("team_c"), status: "resolved", urgency: "low" },
    { incidentAlias: "incident_a", serviceRef: known("svc_a"), escalationPolicyRef: known("policy_a"), teams: teams("team_shared", "team_a"), status: "triggered", urgency: "high" },
  ],
  services: [
    { requestedAlias: "svc_unused", outcome: "found", returnedAlias: "svc_unused", escalationPolicyRef: unknown(), teams: { state: "partial", aliases: ["team_unused"] }, status: "unknown" },
    { requestedAlias: "svc_bad", outcome: "found", returnedAlias: "svc_different", escalationPolicyRef: known("policy_c"), teams: teams("team_c"), status: "active" },
    { requestedAlias: "svc_a", outcome: "found", returnedAlias: "svc_a", escalationPolicyRef: known("policy_a"), teams: teams("team_shared", "team_b"), status: "critical" },
  ],
});
const emptyWitnesses = () => ({ commonTeamIndexes: [], incidentUnmatchedTeamIndexes: [], serviceUnmatchedTeamIndexes: [] });
const unresolvedPolicy = () => ({ state: "unknown", reason: "service_context_unresolved" });
const unresolvedTeams = () => ({ state: "unknown", reason: "service_context_unresolved", ...emptyWitnesses() });

// Handwritten complete expectations. Each selected incident contributes two
// dimensions; incident_d explicitly has no service and contributes none eligible.
const expected = () => ({
  scopeAlias: "sample", capturedAt: 1000, basis: "supplied_incident_service_context", incidentSourceState: "complete", serviceSourceState: "complete",
  incidents: [
    { incidentAlias: "incident_a", serviceRef: known("svc_a"), escalationPolicyRef: known("policy_a"), teams: teams("team_a", "team_shared"), status: "triggered", urgency: "high",
      serviceIndex: 0, serviceResolution: "identity_matched", policyComparison: { state: "same", reason: "references_equal" },
      teamComparison: { state: "different", reason: "complete_sets_differ", commonTeamIndexes: [{ incidentTeamIndex: 1, serviceTeamIndex: 1 }], incidentUnmatchedTeamIndexes: [0], serviceUnmatchedTeamIndexes: [0] } },
    { incidentAlias: "incident_b", serviceRef: known("svc_a"), escalationPolicyRef: none(), teams: teams("team_b", "team_shared"), status: "acknowledged", urgency: "low",
      serviceIndex: 0, serviceResolution: "identity_matched", policyComparison: { state: "different", reason: "references_differ" },
      teamComparison: { state: "same", reason: "complete_sets_equal", commonTeamIndexes: [{ incidentTeamIndex: 0, serviceTeamIndex: 0 }, { incidentTeamIndex: 1, serviceTeamIndex: 1 }], incidentUnmatchedTeamIndexes: [], serviceUnmatchedTeamIndexes: [] } },
    { incidentAlias: "incident_c", serviceRef: known("svc_bad"), escalationPolicyRef: known("policy_c"), teams: teams("team_c"), status: "resolved", urgency: "low",
      serviceIndex: 1, serviceResolution: "identity_mismatch", policyComparison: unresolvedPolicy(), teamComparison: unresolvedTeams() },
    { incidentAlias: "incident_d", serviceRef: none(), escalationPolicyRef: none(), teams: teams(), status: "other", urgency: "low",
      serviceIndex: null, serviceResolution: "reference_absent", policyComparison: { state: "not_applicable", reason: "service_reference_absent" },
      teamComparison: { state: "not_applicable", reason: "service_reference_absent", ...emptyWitnesses() } },
  ],
  services: [
    { requestedAlias: "svc_a", outcome: "found", returnedAlias: "svc_a", escalationPolicyRef: known("policy_a"), teams: teams("team_b", "team_shared"), status: "critical", referencingIncidentIndexes: [0, 1] },
    { requestedAlias: "svc_bad", outcome: "found", returnedAlias: "svc_different", escalationPolicyRef: known("policy_c"), teams: teams("team_c"), status: "active", referencingIncidentIndexes: [2] },
    { requestedAlias: "svc_unused", outcome: "found", returnedAlias: "svc_unused", escalationPolicyRef: unknown(), teams: { state: "partial", aliases: ["team_unused"] }, status: "unknown", referencingIncidentIndexes: [] },
  ],
  counts: {
    selectedIncidents: 4, matchedServiceIncidents: 2, mismatchedServiceIncidents: 1, confirmedAbsentServiceIncidents: 0, absentServiceReferenceIncidents: 1, unknownServiceIncidents: 0,
    suppliedServices: 3, usedServices: 2, unusedServices: 1,
    samePolicyDimensions: 1, differentPolicyDimensions: 1, unknownPolicyDimensions: 1, notApplicablePolicyDimensions: 1,
    sameTeamDimensions: 1, differentTeamDimensions: 1, unknownTeamDimensions: 1, notApplicableTeamDimensions: 1,
    selectedDimensions: 8, notApplicableDimensions: 2, eligibleDimensions: 6, comparableDimensions: 4, sameDimensions: 2, differentDimensions: 2, unknownDimensions: 2,
  },
  coverage: { state: "partial", comparableDimensionFraction: 2 / 3 }, contextDifferenceSharePercent: 50,
});
function scored(raw: unknown = base()) {
  const result = assessIncidentServiceContext(raw, now);
  if (result.kind !== "validated_candidate") throw Error("Expected comparable context dimensions");
  const validated = prepareQualifiedEnvelope(TOOL, result.envelope, IncidentServiceContextFindings);
  if (!validated.ok) throw Error(validated.reason);
  return result.envelope;
}
function unscored(raw: unknown) {
  const result = assessIncidentServiceContext(raw, now);
  if (result.kind !== "not_scored") throw Error("Expected full unscored context");
  expect(IncidentServiceContextFindings.safeParse(result.findings).success).toBe(true);
  return result;
}
function single() {
  const s = base();
  return { ...s, incidents: [s.incidents[3]!], services: [s.services[2]!] };
}
const negativeLookup = (outcome: "unknown" | "confirmed_absent") => ({
  requestedAlias: "svc_a", outcome, returnedAlias: null, escalationPolicyRef: unknown(), teams: { state: "unavailable" as const, aliases: [] }, status: "unknown" as const,
});

describe(TOOL, () => {
  it("retains complete independent expectations, shared lookup witnesses and per-dimension differences", () => {
    const report = scored();
    expect(report.findings).toEqual(expected());
    expect(report.decision).toMatchObject({ score: 50, confidence: 2 / 3, counts: expected().counts, verdict: "partial_incident_service_context" });
    expect(report.impact.affected_resources).toEqual([]);
    expect(report.impact.blast_radius.operational_impact_known).toBe(false);
    expect(report.next_actions).toEqual([]);
    expect(report.onset.detected).toBe(false);
    expect(report.memory.persisted).toBe(false);
  });

  it("retains the full handwritten unscored result with independent known incident and unused service metadata", () => {
    const s = base();
    const raw = { ...s, incidents: s.incidents.map(r => r.incidentAlias === "incident_a" ? { ...r, serviceRef: unknown() }
      : r.incidentAlias === "incident_b" ? { ...r, serviceRef: known("svc_missing") } : r) };
    const f = expected();
    expect(unscored(raw)).toEqual({ kind: "not_scored", reason: "insufficient_evidence", findings: {
      ...f,
      incidents: [
        { ...f.incidents[0], serviceRef: unknown(), serviceIndex: null, serviceResolution: "reference_unknown", policyComparison: unresolvedPolicy(), teamComparison: unresolvedTeams() },
        { ...f.incidents[1], serviceRef: known("svc_missing"), serviceIndex: null, serviceResolution: "lookup_not_supplied", policyComparison: unresolvedPolicy(), teamComparison: unresolvedTeams() },
        f.incidents[2], f.incidents[3],
      ],
      services: [{ ...f.services[0], referencingIncidentIndexes: [] }, f.services[1], f.services[2]],
      counts: {
        selectedIncidents: 4, matchedServiceIncidents: 0, mismatchedServiceIncidents: 1, confirmedAbsentServiceIncidents: 0, absentServiceReferenceIncidents: 1, unknownServiceIncidents: 2,
        suppliedServices: 3, usedServices: 1, unusedServices: 2,
        samePolicyDimensions: 0, differentPolicyDimensions: 0, unknownPolicyDimensions: 3, notApplicablePolicyDimensions: 1,
        sameTeamDimensions: 0, differentTeamDimensions: 0, unknownTeamDimensions: 3, notApplicableTeamDimensions: 1,
        selectedDimensions: 8, notApplicableDimensions: 2, eligibleDimensions: 6, comparableDimensions: 0, sameDimensions: 0, differentDimensions: 0, unknownDimensions: 6,
      },
      coverage: { state: "partial", comparableDimensionFraction: 0 }, contextDifferenceSharePercent: null,
    } });
  });

  it("does not let a policy difference erase incomplete teams or their observed witnesses", () => {
    const s = single();
    s.incidents[0] = { ...s.incidents[0]!, escalationPolicyRef: known("policy_other"), teams: { state: "partial", aliases: ["team_shared", "team_a"] } };
    const e = scored(s);
    expect(e.findings.incidents[0]).toMatchObject({ policyComparison: { state: "different", reason: "references_differ" },
      teamComparison: { state: "unknown", reason: "team_sets_incomplete", commonTeamIndexes: [{ incidentTeamIndex: 1, serviceTeamIndex: 1 }], incidentUnmatchedTeamIndexes: [0], serviceUnmatchedTeamIndexes: [0] } });
    expect(e.decision).toMatchObject({ score: 100, confidence: 0.5 });
    expect(e.findings.counts).toMatchObject({ differentPolicyDimensions: 1, unknownTeamDimensions: 1, comparableDimensions: 1, eligibleDimensions: 2 });
  });

  it("does not let a team-set difference erase an unknown policy reference", () => {
    const s = single(); s.incidents[0]!.escalationPolicyRef = unknown();
    const e = scored(s);
    expect(e.findings.incidents[0]).toMatchObject({ policyComparison: { state: "unknown", reason: "reference_unknown" }, teamComparison: { state: "different" } });
    expect(e.decision).toMatchObject({ score: 100, confidence: 0.5 });
  });

  it("compares explicit absent policies and complete empty team sets as known evidence", () => {
    const s = single();
    s.incidents[0] = { ...s.incidents[0]!, escalationPolicyRef: none(), teams: teams() };
    s.services[0] = { ...s.services[0]!, escalationPolicyRef: none(), teams: teams() };
    const e = scored(s);
    expect(e.findings.incidents[0]).toMatchObject({ policyComparison: { state: "same" }, teamComparison: { state: "same", ...emptyWitnesses() } });
    expect(e.decision).toMatchObject({ score: 0, confidence: 1, verdict: "observed_incident_service_agreement" });
    expect(e.findings.coverage.state).toBe("complete");
    const different = scored({ ...s, services: [{ ...s.services[0], teams: teams("one") }] });
    expect(different.decision).toMatchObject({ score: 50, confidence: 1 });
    expect(different.findings.incidents[0]?.teamComparison).toMatchObject({ state: "different", serviceUnmatchedTeamIndexes: [0] });
  });

  it.each([
    ["complete", "complete"], ["complete", "partial"], ["complete", "unavailable"],
    ["partial", "complete"], ["partial", "partial"], ["partial", "unavailable"],
    ["unavailable", "complete"], ["unavailable", "partial"], ["unavailable", "unavailable"],
  ] as const)("only compares complete team sets: %s / %s", (incidentState, serviceState) => {
    const s = single();
    s.incidents[0]!.teams = { state: incidentState, aliases: incidentState === "unavailable" ? [] : ["same"] };
    s.services[0]!.teams = { state: serviceState, aliases: serviceState === "unavailable" ? [] : ["same"] };
    const e = scored(s), bothComplete = incidentState === "complete" && serviceState === "complete";
    expect(e.findings.incidents[0]?.teamComparison.state).toBe(bothComplete ? "same" : "unknown");
    expect(e.decision).toMatchObject({ score: 0, confidence: bothComplete ? 1 : 0.5 });
  });

  it("distinguishes complete-empty, partial-empty and unavailable team evidence", () => {
    for (const state of ["complete", "partial", "unavailable"] as const) {
      const s = single(); s.incidents[0]!.teams = { state, aliases: [] }; s.services[0]!.teams = teams();
      const e = scored(s);
      expect(e.findings.incidents[0]?.teams).toEqual({ state, aliases: [] });
      expect(e.findings.incidents[0]?.teamComparison.state).toBe(state === "complete" ? "same" : "unknown");
    }
  });

  it.each(["complete", "partial"] as const)("keeps an omitted lookup unknown in a %s service selection", serviceSourceState => {
    const s = single();
    const e = unscored({ ...s, serviceSourceState, services: [] });
    expect(e.findings.incidents[0]).toMatchObject({ serviceIndex: null, serviceResolution: "lookup_not_supplied", policyComparison: unresolvedPolicy(), teamComparison: unresolvedTeams() });
    expect(e.findings.counts).toMatchObject({ eligibleDimensions: 2, comparableDimensions: 0, unknownDimensions: 2 });
  });

  it("preserves known comparisons under partial source selections", () => {
    const e = scored({ ...single(), incidentSourceState: "partial", serviceSourceState: "partial" });
    expect(e.decision).toMatchObject({ score: 50, confidence: 1, verdict: "partial_incident_service_context" });
    expect(e.degraded[0]?.confidence_penalty).toBe(0);
  });

  it("keeps confirmed absence, unknown outcome and source unavailability separate", () => {
    const s = single();
    for (const outcome of ["confirmed_absent", "unknown"] as const) {
      const e = unscored({ ...s, services: [negativeLookup(outcome)] });
      expect(e.findings.incidents[0]).toMatchObject({ serviceIndex: 0, serviceResolution: outcome === "unknown" ? "lookup_unknown" : "confirmed_absent" });
      expect(e.findings.services[0]?.referencingIncidentIndexes).toEqual([0]);
      expect(e.findings.counts).toMatchObject({ eligibleDimensions: 2, comparableDimensions: 0, confirmedAbsentServiceIncidents: outcome === "confirmed_absent" ? 1 : 0 });
    }
    const unavailable = unscored({ ...s, serviceSourceState: "unavailable", services: [] });
    expect(unavailable.findings.incidents[0]?.serviceResolution).toBe("source_unavailable");
  });

  it("never uses a mismatched returned identity's otherwise matching policy or team metadata", () => {
    const s = single();
    s.services[0] = { ...s.services[0]!, returnedAlias: "other", teams: teams("team_a", "team_shared") };
    const e = unscored(s);
    expect(e.findings.incidents[0]).toMatchObject({ serviceIndex: 0, serviceResolution: "identity_mismatch", policyComparison: unresolvedPolicy(), teamComparison: unresolvedTeams() });
    expect(e.findings.services[0]).toMatchObject({ returnedAlias: "other", escalationPolicyRef: known("policy_a"), teams: teams("team_a", "team_shared"), referencingIncidentIndexes: [0] });
  });

  it("does not repair a requested identity through returned aliases or another identity namespace", () => {
    const s = single();
    s.services[0]!.requestedAlias = "other_request";
    expect(unscored(s).findings.incidents[0]?.serviceResolution).toBe("lookup_not_supplied");
    expect(unscored(s).findings.services[0]?.referencingIncidentIndexes).toEqual([]);
    s.incidents[0] = { ...s.incidents[0]!, incidentAlias: "other_request", serviceRef: unknown() };
    expect(unscored(s).findings.incidents[0]?.serviceResolution).toBe("reference_unknown");
  });

  it("counts both dimensions per incident even when several incidents reference one service", () => {
    const s = base();
    const e = scored({ ...s, incidents: [s.incidents[1], s.incidents[3]], services: [s.services[2]] });
    expect(e.findings.services[0]?.referencingIncidentIndexes).toEqual([0, 1]);
    expect(e.findings.counts).toMatchObject({ selectedIncidents: 2, usedServices: 1, eligibleDimensions: 4, comparableDimensions: 4, differentDimensions: 2 });
    expect(e.decision).toMatchObject({ score: 50, confidence: 1 });
  });

  it("excludes only explicit absent service references and retains unknown eligibility in coverage", () => {
    const s = single(), absent = base().incidents[0]!;
    const knownAbsence = scored({ ...s, incidents: [...s.incidents, absent] });
    expect(knownAbsence.decision.confidence).toBe(1);
    expect(knownAbsence.findings.counts).toMatchObject({ selectedDimensions: 4, notApplicableDimensions: 2, eligibleDimensions: 2 });
    const unresolved = scored({ ...s, incidents: [...s.incidents, { ...absent, serviceRef: unknown() }] });
    expect(unresolved.decision.confidence).toBe(0.5);
    expect(unresolved.findings.counts).toMatchObject({ selectedDimensions: 4, notApplicableDimensions: 0, eligibleDimensions: 4 });
    const allAbsent = unscored({ ...s, incidents: [absent] });
    expect(allAbsent.findings.coverage.comparableDimensionFraction).toBeNull();
    expect(allAbsent.findings.services[0]?.referencingIncidentIndexes).toEqual([]);
    expect(allAbsent.findings.incidents[0]?.teamComparison.state).toBe("not_applicable");
  });

  it("keeps status and urgency independent from context equality and operational conclusions", () => {
    for (const [status, urgency, serviceStatus] of [["triggered", "high", "critical"], ["resolved", "low", "active"], ["unknown", "unknown", "unknown"]] as const) {
      const s = single(); s.incidents[0] = { ...s.incidents[0]!, status, urgency }; s.services[0]!.status = serviceStatus;
      const e = scored(s);
      expect(e.decision).toMatchObject({ score: 50, confidence: 1 });
      expect(e.findings.incidents[0]).toMatchObject({ status, urgency });
      expect(e.findings.services[0]?.status).toBe(serviceStatus);
      expect(e.findings.coverage.state).toBe(status === "unknown" ? "partial" : "complete");
      expect(e.next_actions).toEqual([]); expect(e.impact.affected_resources).toEqual([]);
    }
  });

  it("retains independent unknown and mismatched unused metadata without changing coverage fractions", () => {
    const s = single();
    const unused = { ...s.services[0]!, requestedAlias: "unused", returnedAlias: "unused" };
    for (const row of [
      { ...unused, status: "unknown" }, { ...unused, escalationPolicyRef: unknown() },
      { ...unused, teams: { state: "partial", aliases: ["team_a"] } }, { ...unused, returnedAlias: "different" },
      { ...negativeLookup("unknown"), requestedAlias: "unused" },
    ]) {
      const e = scored({ ...s, services: [...s.services, row] });
      expect(e.decision).toMatchObject({ score: 50, confidence: 1 });
      expect(e.findings.coverage.state).toBe("partial"); expect(e.degraded[0]?.confidence_penalty).toBe(0);
      expect(e.findings.services[1]).toEqual({ ...row, teams: { ...row.teams, aliases: [...row.teams.aliases].sort() }, referencingIncidentIndexes: [] });
    }
    const absent = scored({ ...s, services: [...s.services, { ...negativeLookup("confirmed_absent"), requestedAlias: "unused" }] });
    expect(absent.findings.coverage.state).toBe("complete");
  });

  it.each(["complete", "partial", "unavailable"] as const)("retains all supplied services with an empty %s incident selection", incidentSourceState => {
    const s = single(), e = unscored({ ...s, incidentSourceState, incidents: [] });
    expect(e.findings.incidents).toEqual([]);
    expect(e.findings.services).toEqual([{ ...s.services[0], teams: teams("team_b", "team_shared"), referencingIncidentIndexes: [] }]);
    expect(e.findings.coverage).toEqual({ state: incidentSourceState === "complete" ? "complete" : "partial", comparableDimensionFraction: null });
    expect(e.findings.contextDifferenceSharePercent).toBeNull();
  });

  it("uses case-sensitive policy and team aliases without prefix-name containment", () => {
    const s = single();
    s.incidents[0] = { ...s.incidents[0]!, escalationPolicyRef: known("P"), teams: teams("a", "ab", "A") };
    s.services[0] = { ...s.services[0]!, escalationPolicyRef: known("p"), teams: teams("a", "A") };
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 100, confidence: 1 });
    expect(e.findings.incidents[0]?.teamComparison).toEqual({ state: "different", reason: "complete_sets_differ",
      commonTeamIndexes: [{ incidentTeamIndex: 0, serviceTeamIndex: 0 }, { incidentTeamIndex: 1, serviceTeamIndex: 1 }], incidentUnmatchedTeamIndexes: [2], serviceUnmatchedTeamIndexes: [] });
    s.incidents[0]!.serviceRef = known("SVC_A");
    expect(unscored(s).findings.incidents[0]?.serviceResolution).toBe("lookup_not_supplied");
  });

  it("rejects duplicate identities, contradictory unavailable sources and incoherent lookup metadata", () => {
    const s = single();
    for (const raw of [
      { ...s, incidents: [...s.incidents, s.incidents[0]] }, { ...s, services: [...s.services, s.services[0]] },
      { ...s, incidentSourceState: "unavailable" }, { ...s, serviceSourceState: "unavailable" },
      { ...s, incidents: [{ ...s.incidents[0], teams: teams("a", "a") }] },
      { ...s, services: [{ ...s.services[0], teams: { state: "unavailable", aliases: ["a"] } }] },
      { ...s, services: [{ ...s.services[0], returnedAlias: null }] },
      { ...s, services: [{ ...s.services[0], outcome: "confirmed_absent" }] },
      { ...s, services: [{ ...negativeLookup("unknown"), status: "active" }] },
      { ...s, services: [{ ...negativeLookup("confirmed_absent"), escalationPolicyRef: none() }] },
      { ...s, services: [{ ...negativeLookup("unknown"), teams: teams() }] },
    ]) expect(IncidentServiceContextInput.safeParse(raw).success).toBe(false);
  });

  it("requires explicit references and rejects omitted observations, raw values and unsupported fields", () => {
    const s = single();
    for (const ref of [null, undefined, { state: "known" }, { state: "none", alias: "a" }, { state: "unknown", alias: "a" }, { state: "absent" }]) {
      expect(IncidentServiceContextInput.safeParse({ ...s, incidents: [{ ...s.incidents[0], serviceRef: ref }] }).success).toBe(false);
      expect(IncidentServiceContextInput.safeParse({ ...s, services: [{ ...s.services[0], escalationPolicyRef: ref }] }).success).toBe(false);
    }
    for (const field of ["title", "name", "email", "url", "rawEvent", "logEntries", "priority", "credential", "customFieldValues"]) {
      expect(IncidentServiceContextInput.safeParse({ ...s, [field]: "unsupported" }).success).toBe(false);
      expect(IncidentServiceContextInput.safeParse({ ...s, incidents: [{ ...s.incidents[0], [field]: "unsupported" }] }).success).toBe(false);
      expect(IncidentServiceContextInput.safeParse({ ...s, services: [{ ...s.services[0], [field]: "unsupported" }] }).success).toBe(false);
    }
    for (const raw of [{ ...s, services: undefined }, { ...s, incidents: undefined }, { ...s, basis: "live_incident_context" },
      { ...s, incidents: [{ ...s.incidents[0], urgency: undefined }] }, { ...s, services: [{ ...s.services[0], status: undefined }] }]) {
      expect(IncidentServiceContextInput.safeParse(raw).success).toBe(false);
    }
  });

  it("enforces shared alias/epoch limits and all accepted cardinalities", () => {
    const s = single();
    for (const alias of ["", "x".repeat(49), "a.b", "a/b", "a b", "é", undefined]) {
      expect(IncidentServiceContextInput.safeParse({ ...s, scopeAlias: alias }).success).toBe(false);
      expect(IncidentServiceContextInput.safeParse({ ...s, incidents: [{ ...s.incidents[0], escalationPolicyRef: known(alias as string) }] }).success).toBe(false);
      expect(IncidentServiceContextInput.safeParse({ ...s, services: [{ ...s.services[0], teams: teams(alias as string) }] }).success).toBe(false);
    }
    for (const capturedAt of [0, -1, 1.5, 4_102_444_801, Infinity, Number.NaN, "1000", undefined]) expect(IncidentServiceContextInput.safeParse({ ...s, capturedAt }).success).toBe(false);
    for (const raw of [
      { ...s, incidents: Array.from({ length: 7 }, (_, i) => ({ ...s.incidents[0], incidentAlias: "i" + i })) },
      { ...s, services: Array.from({ length: 7 }, (_, i) => ({ ...s.services[0], requestedAlias: "s" + i })) },
      { ...s, incidents: [{ ...s.incidents[0], teams: teams("a", "b", "c", "d", "e") }] },
      { ...s, services: [{ ...s.services[0], teams: teams("a", "b", "c", "d", "e") }] },
    ]) expect(IncidentServiceContextInput.safeParse(raw).success).toBe(false);
  });

  it("recomputes and rejects fabricated joins, dimensions, witnesses, counts, ratios and ordering", () => {
    const f = expected();
    const wrongCounts = Object.keys(f.counts).map(key => ({ ...f, counts: { ...f.counts, [key]: f.counts[key as keyof typeof f.counts] + 1 } }));
    for (const raw of [
      ...wrongCounts,
      { ...f, incidents: [{ ...f.incidents[0], serviceIndex: 1 }, ...f.incidents.slice(1)] },
      { ...f, incidents: [{ ...f.incidents[0], serviceResolution: "identity_mismatch" }, ...f.incidents.slice(1)] },
      { ...f, incidents: [{ ...f.incidents[0], policyComparison: { state: "different", reason: "references_differ" } }, ...f.incidents.slice(1)] },
      { ...f, incidents: [{ ...f.incidents[0], teamComparison: { ...f.incidents[0]!.teamComparison, commonTeamIndexes: [] } }, ...f.incidents.slice(1)] },
      { ...f, incidents: [{ ...f.incidents[0], teamComparison: { ...f.incidents[0]!.teamComparison, incidentUnmatchedTeamIndexes: [] } }, ...f.incidents.slice(1)] },
      { ...f, incidents: [{ ...f.incidents[0], teamComparison: { ...f.incidents[0]!.teamComparison, serviceUnmatchedTeamIndexes: [1] } }, ...f.incidents.slice(1)] },
      { ...f, incidents: [{ ...f.incidents[0], teams: teams("team_shared", "team_a") }, ...f.incidents.slice(1)] },
      { ...f, incidents: [...f.incidents].reverse() }, { ...f, services: [...f.services].reverse() },
      { ...f, services: [{ ...f.services[0], referencingIncidentIndexes: [0] }, ...f.services.slice(1)] },
      { ...f, coverage: { state: "complete", comparableDimensionFraction: 2 / 3 } },
      { ...f, coverage: { state: "partial", comparableDimensionFraction: 1 } }, { ...f, contextDifferenceSharePercent: 100 },
      { ...f, serviceSourceState: "unavailable" }, { ...f, hidden: true },
      { ...f, incidents: [{ ...f.incidents[0], ownerMissing: true }, ...f.incidents.slice(1)] },
    ]) expect(IncidentServiceContextFindings.safeParse(raw).success).toBe(false);
  });

  it("keeps observations immutable and results deterministic across ordering and reporting clocks", () => {
    const input = base(), before = JSON.stringify(input), report = scored(input);
    expect(scored({ ...input, incidents: [...input.incidents].reverse().map(r => ({ ...r, teams: { ...r.teams, aliases: [...r.teams.aliases].reverse() } })),
      services: [...input.services].reverse().map(r => ({ ...r, teams: { ...r.teams, aliases: [...r.teams.aliases].reverse() } })) })).toEqual(report);
    expect(JSON.stringify(input)).toBe(before);
    const later = assessIncidentServiceContext(input, () => new Date("2027-01-01T00:00:00Z"));
    if (later.kind !== "validated_candidate") throw Error("Expected comparable dimensions");
    expect(later.envelope.findings).toEqual(report.findings);
    expect(later.envelope.decision).toEqual(report.decision);
    expect(later.envelope.generated_at).not.toBe(report.generated_at);
  });

  it("retains maximum cardinality, 48-character aliases and full scored/unscored records below 20KB", () => {
    const alias = (prefix: string, i: number) => prefix + String(i).padStart(2, "0") + "x".repeat(45);
    const four = (prefix: string) => teams(...Array.from({ length: 4 }, (_, i) => alias(prefix, i)));
    const maximum = { scopeAlias: "s".repeat(48), capturedAt: 4_102_444_800, basis: "supplied_incident_service_context",
      incidentSourceState: "partial", serviceSourceState: "partial",
      incidents: Array.from({ length: 6 }, (_, i) => ({ incidentAlias: alias("i", i), serviceRef: known(alias("s", i)), escalationPolicyRef: known(alias("p", i)), teams: four("a"), status: "acknowledged", urgency: "unknown" })),
      services: Array.from({ length: 6 }, (_, i) => ({ requestedAlias: alias("s", i), outcome: "found", returnedAlias: alias("s", i), escalationPolicyRef: known(alias("q", i)), teams: four("b"), status: "maintenance" })),
    };
    const sparseReport = scored(maximum);
    const dense = { ...maximum, incidents: maximum.incidents.map(r => ({ ...r, serviceRef: known(alias("s", 0)), escalationPolicyRef: known(alias("q", 0)), teams: four("b") })) };
    const denseReport = scored(dense);
    const mixed = { ...maximum, services: maximum.services.map((r, i) => i === 0 ? r : { ...r, returnedAlias: alias("x", i) }) };
    const mixedReport = scored(mixed);
    const mismatch = unscored({ ...maximum, services: maximum.services.map((r, i) => ({ ...r, returnedAlias: alias("x", i) })) });
    const unknownDense = unscored({ ...dense, services: dense.services.map((r, i) => i === 0 ? { ...r, escalationPolicyRef: unknown(), teams: { ...r.teams, state: "partial" } } : r) });
    const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value), "utf8");
    const outer = (findings: unknown) => ({ protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings });
    const envelopeBytes = Math.max(...[sparseReport, denseReport, mixedReport].map(bytes));
    const unscoredBytes = Math.max(bytes(outer(mismatch.findings)), bytes(outer(unknownDense.findings)));
    console.info("HUGR_INCIDENT_SERVICE_CONTEXT_BOUND " + JSON.stringify({ tool: TOOL, incidents: 6, services: 6, teamsPerSet: 4,
      inputBytes: bytes({ ...maximum, incidentSourceState: "complete", serviceSourceState: "complete" }), envelopeBytes, unscoredBytes,
      sparseEnvelopeBytes: bytes(sparseReport), denseEnvelopeBytes: bytes(denseReport), mixedEnvelopeBytes: bytes(mixedReport),
      mismatchUnscoredBytes: bytes(outer(mismatch.findings)), denseUnscoredBytes: bytes(outer(unknownDense.findings)),
      providerCalls: 0, providerCallBasis: "source_review_only" }));
    expect(envelopeBytes).toBeLessThanOrEqual(20_000); expect(unscoredBytes).toBeLessThanOrEqual(20_000);
    for (const findings of [sparseReport.findings, denseReport.findings, mixedReport.findings, mismatch.findings, unknownDense.findings]) {
      expect(findings.incidents).toHaveLength(6); expect(findings.services).toHaveLength(6);
      expect(findings.incidents.every(r => r.teams.aliases.length === 4)).toBe(true);
      expect(findings.services.every(r => r.teams.aliases.length === 4)).toBe(true);
    }
    expect(sparseReport.decision).toMatchObject({ score: 100, confidence: 1 });
    expect(denseReport.decision).toMatchObject({ score: 0, confidence: 1 });
    expect(mixedReport.decision).toMatchObject({ score: 100, confidence: 1 / 6 });
    expect(denseReport.findings.services[0]?.referencingIncidentIndexes).toEqual([0, 1, 2, 3, 4, 5]);
    expect(unknownDense.findings.incidents[0]?.teamComparison.commonTeamIndexes).toHaveLength(4);
    expect(mismatch.findings.counts).toMatchObject({ mismatchedServiceIncidents: 6, eligibleDimensions: 12, unknownDimensions: 12 });
  });
});
