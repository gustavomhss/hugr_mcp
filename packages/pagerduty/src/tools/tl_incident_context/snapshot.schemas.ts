// Bounded, normalized incident/service observations and reproducible evidence.
// Alias namespaces are explicit; returned service identities never repair a lookup.
import { z } from "zod";
import { observationId, epochSeconds, sourceState, compare, pct } from "@hugr-datadog/shared/protocol/snapshot";

const reference = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("known"), alias: observationId }),
  z.strictObject({ state: z.literal("none") }),
  z.strictObject({ state: z.literal("unknown") }),
]);
const teamSet = z.strictObject({ state: sourceState, aliases: z.array(observationId).max(4) }).superRefine((s, ctx) => {
  if (new Set(s.aliases).size !== s.aliases.length) ctx.addIssue({ code: "custom", path: ["aliases"], message: "Duplicate team alias" });
  if (s.state === "unavailable" && s.aliases.length > 0) ctx.addIssue({ code: "custom", path: ["aliases"], message: "Unavailable team evidence must be empty" });
});
const incident = z.strictObject({
  incidentAlias: observationId,
  serviceRef: reference,
  escalationPolicyRef: reference,
  teams: teamSet,
  status: z.enum(["triggered", "acknowledged", "resolved", "other", "unknown"]),
  urgency: z.enum(["high", "low", "unknown"]),
});
const service = z.strictObject({
  requestedAlias: observationId,
  outcome: z.enum(["found", "confirmed_absent", "unknown"]),
  returnedAlias: observationId.nullable(),
  escalationPolicyRef: reference,
  teams: teamSet,
  status: z.enum(["active", "warning", "critical", "maintenance", "disabled", "other", "unknown"]),
});
const context = {
  scopeAlias: observationId,
  capturedAt: epochSeconds,
  basis: z.literal("supplied_incident_service_context"),
  incidentSourceState: sourceState,
  serviceSourceState: sourceState,
};

export const IncidentServiceContextInput = z.strictObject({
  ...context,
  incidents: z.array(incident).max(6),
  services: z.array(service).max(6),
}).superRefine((s, ctx) => {
  for (const [path, state, aliases] of [
    ["incidents", s.incidentSourceState, s.incidents.map(r => r.incidentAlias)],
    ["services", s.serviceSourceState, s.services.map(r => r.requestedAlias)],
  ] as const) {
    if (new Set(aliases).size !== aliases.length) ctx.addIssue({ code: "custom", path: [path], message: "Duplicate identity within source family" });
    if (state === "unavailable" && aliases.length > 0) ctx.addIssue({ code: "custom", path: [path], message: "Unavailable source must be empty" });
  }
  s.services.forEach((r, i) => {
    if (r.outcome === "found" ? r.returnedAlias === null
      : r.returnedAlias !== null || r.escalationPolicyRef.state !== "unknown" || r.teams.state !== "unavailable" || r.teams.aliases.length > 0 || r.status !== "unknown") {
      ctx.addIssue({ code: "custom", path: ["services", i], message: "Lookup outcome and retained service metadata disagree" });
    }
  });
});
type Input = z.infer<typeof IncidentServiceContextInput>;
type Incident = z.infer<typeof incident>;
type Service = z.infer<typeof service>;
const rowIndex = z.number().int().min(0).max(5);
const teamIndex = z.number().int().min(0).max(3);
const rowCount = z.number().int().min(0).max(6);
const dimensionCount = z.number().int().min(0).max(12);
const comparisonState = z.enum(["same", "different", "unknown", "not_applicable"]);
const serviceResolution = z.enum([
  "identity_matched", "identity_mismatch", "confirmed_absent", "reference_absent",
  "reference_unknown", "lookup_unknown", "lookup_not_supplied", "source_unavailable",
]);
const policyComparison = z.strictObject({
  state: comparisonState,
  reason: z.enum(["references_equal", "references_differ", "reference_unknown", "service_context_unresolved", "service_reference_absent"]),
});
const teamComparison = z.strictObject({
  state: comparisonState,
  reason: z.enum(["complete_sets_equal", "complete_sets_differ", "team_sets_incomplete", "service_context_unresolved", "service_reference_absent"]),
  commonTeamIndexes: z.array(z.strictObject({ incidentTeamIndex: teamIndex, serviceTeamIndex: teamIndex })).max(4),
  incidentUnmatchedTeamIndexes: z.array(teamIndex).max(4),
  serviceUnmatchedTeamIndexes: z.array(teamIndex).max(4),
});

export function incidentHasUnknownContext(r: Incident): boolean {
  return r.serviceRef.state === "unknown" || r.escalationPolicyRef.state === "unknown"
    || r.teams.state !== "complete" || r.status === "unknown" || r.urgency === "unknown";
}
export function serviceHasUnusableContext(r: Service): boolean {
  return r.outcome === "unknown" || (r.outcome === "found"
    && (r.requestedAlias !== r.returnedAlias || r.escalationPolicyRef.state === "unknown" || r.teams.state !== "complete" || r.status === "unknown"));
}

function resolveService(r: Incident, lookup: Service | undefined, source: Input["serviceSourceState"]): z.infer<typeof serviceResolution> {
  if (r.serviceRef.state === "none") return "reference_absent";
  if (r.serviceRef.state === "unknown") return "reference_unknown";
  if (lookup === undefined) return source === "unavailable" ? "source_unavailable" : "lookup_not_supplied";
  if (lookup.outcome === "unknown") return "lookup_unknown";
  if (lookup.outcome === "confirmed_absent") return "confirmed_absent";
  return lookup.returnedAlias === r.serviceRef.alias ? "identity_matched" : "identity_mismatch";
}
function comparePolicies(r: Incident, matchedService: Service | null): z.infer<typeof policyComparison> {
  if (r.serviceRef.state === "none") return { state: "not_applicable", reason: "service_reference_absent" };
  if (matchedService === null) return { state: "unknown", reason: "service_context_unresolved" };
  const a = r.escalationPolicyRef, b = matchedService.escalationPolicyRef;
  if (a.state === "unknown" || b.state === "unknown") return { state: "unknown", reason: "reference_unknown" };
  const same = a.state === "none" ? b.state === "none" : b.state === "known" && a.alias === b.alias;
  return { state: same ? "same" : "different", reason: same ? "references_equal" : "references_differ" };
}
function compareTeams(r: Incident, matchedService: Service | null): z.infer<typeof teamComparison> {
  const emptyWitnesses = { commonTeamIndexes: [], incidentUnmatchedTeamIndexes: [], serviceUnmatchedTeamIndexes: [] };
  if (r.serviceRef.state === "none") return { state: "not_applicable", reason: "service_reference_absent", ...emptyWitnesses };
  if (matchedService === null) return { state: "unknown", reason: "service_context_unresolved", ...emptyWitnesses };
  const a = r.teams.aliases, b = matchedService.teams.aliases;
  const commonTeamIndexes = a.flatMap((alias, incidentTeamIndex) => {
    const serviceTeamIndex = b.indexOf(alias);
    return serviceTeamIndex < 0 ? [] : [{ incidentTeamIndex, serviceTeamIndex }];
  });
  const incidentUnmatchedTeamIndexes = a.flatMap((alias, i) => b.includes(alias) ? [] : [i]);
  const serviceUnmatchedTeamIndexes = b.flatMap((alias, i) => a.includes(alias) ? [] : [i]);
  const witnesses = { commonTeamIndexes, incidentUnmatchedTeamIndexes, serviceUnmatchedTeamIndexes };
  if (r.teams.state !== "complete" || matchedService.teams.state !== "complete") return { state: "unknown", reason: "team_sets_incomplete", ...witnesses };
  const same = incidentUnmatchedTeamIndexes.length === 0 && serviceUnmatchedTeamIndexes.length === 0;
  return { state: same ? "same" : "different", reason: same ? "complete_sets_equal" : "complete_sets_differ", ...witnesses };
}

export function deriveIncidentServiceContext(s: Input) {
  const sourceIncidents = [...s.incidents].sort((a, b) => compare(a.incidentAlias, b.incidentAlias))
    .map(r => ({ ...r, teams: { ...r.teams, aliases: [...r.teams.aliases].sort(compare) } }));
  const sourceServices = [...s.services].sort((a, b) => compare(a.requestedAlias, b.requestedAlias))
    .map(r => ({ ...r, teams: { ...r.teams, aliases: [...r.teams.aliases].sort(compare) } }));
  const byRequested = new Map(sourceServices.map((r, i) => [r.requestedAlias, i]));
  const incidents = sourceIncidents.map(r => {
    const serviceIndex = r.serviceRef.state === "known" ? byRequested.get(r.serviceRef.alias) ?? null : null;
    const lookup = serviceIndex === null ? undefined : sourceServices[serviceIndex];
    const resolution = resolveService(r, lookup, s.serviceSourceState);
    const matchedService = resolution === "identity_matched" ? lookup! : null;
    return { ...r, serviceIndex, serviceResolution: resolution,
      policyComparison: comparePolicies(r, matchedService), teamComparison: compareTeams(r, matchedService) };
  });
  const services = sourceServices.map((r, i) => ({ ...r,
    referencingIncidentIndexes: incidents.flatMap((incident, j) => incident.serviceIndex === i ? [j] : []) }));
  const countResolution = (value: z.infer<typeof serviceResolution>) => incidents.filter(r => r.serviceResolution === value).length;
  const countDimension = (family: "policyComparison" | "teamComparison", value: z.infer<typeof comparisonState>) => incidents.filter(r => r[family].state === value).length;
  const samePolicyDimensions = countDimension("policyComparison", "same"), differentPolicyDimensions = countDimension("policyComparison", "different");
  const unknownPolicyDimensions = countDimension("policyComparison", "unknown"), notApplicablePolicyDimensions = countDimension("policyComparison", "not_applicable");
  const sameTeamDimensions = countDimension("teamComparison", "same"), differentTeamDimensions = countDimension("teamComparison", "different");
  const unknownTeamDimensions = countDimension("teamComparison", "unknown"), notApplicableTeamDimensions = countDimension("teamComparison", "not_applicable");
  const selectedDimensions = 2 * incidents.length, notApplicableDimensions = notApplicablePolicyDimensions + notApplicableTeamDimensions;
  const eligibleDimensions = selectedDimensions - notApplicableDimensions;
  const sameDimensions = samePolicyDimensions + sameTeamDimensions, differentDimensions = differentPolicyDimensions + differentTeamDimensions;
  const comparableDimensions = sameDimensions + differentDimensions, unknownDimensions = unknownPolicyDimensions + unknownTeamDimensions;
  const usedServices = services.filter(r => r.referencingIncidentIndexes.length > 0).length;
  const counts = {
    selectedIncidents: incidents.length, matchedServiceIncidents: countResolution("identity_matched"), mismatchedServiceIncidents: countResolution("identity_mismatch"),
    confirmedAbsentServiceIncidents: countResolution("confirmed_absent"), absentServiceReferenceIncidents: countResolution("reference_absent"),
    unknownServiceIncidents: incidents.filter(r => ["reference_unknown", "lookup_unknown", "lookup_not_supplied", "source_unavailable"].includes(r.serviceResolution)).length,
    suppliedServices: services.length, usedServices, unusedServices: services.length - usedServices,
    samePolicyDimensions, differentPolicyDimensions, unknownPolicyDimensions, notApplicablePolicyDimensions,
    sameTeamDimensions, differentTeamDimensions, unknownTeamDimensions, notApplicableTeamDimensions,
    selectedDimensions, notApplicableDimensions, eligibleDimensions, comparableDimensions, sameDimensions, differentDimensions, unknownDimensions,
  };
  const partial = s.incidentSourceState !== "complete" || s.serviceSourceState !== "complete" || unknownDimensions > 0
    || s.incidents.some(incidentHasUnknownContext) || s.services.some(serviceHasUnusableContext);
  return { ...s, incidents, services, counts,
    coverage: { state: partial ? "partial" as const : "complete" as const,
      comparableDimensionFraction: eligibleDimensions > 0 ? comparableDimensions / eligibleDimensions : null },
    contextDifferenceSharePercent: comparableDimensions > 0 ? pct(differentDimensions, comparableDimensions) : null };
}

export const IncidentServiceContextFindings = z.strictObject({
  ...context,
  incidents: z.array(incident.extend({ serviceIndex: rowIndex.nullable(), serviceResolution, policyComparison, teamComparison })).max(6),
  services: z.array(service.extend({ referencingIncidentIndexes: z.array(rowIndex).max(6) })).max(6),
  counts: z.strictObject({
    selectedIncidents: rowCount, matchedServiceIncidents: rowCount, mismatchedServiceIncidents: rowCount,
    confirmedAbsentServiceIncidents: rowCount, absentServiceReferenceIncidents: rowCount, unknownServiceIncidents: rowCount,
    suppliedServices: rowCount, usedServices: rowCount, unusedServices: rowCount,
    samePolicyDimensions: rowCount, differentPolicyDimensions: rowCount, unknownPolicyDimensions: rowCount, notApplicablePolicyDimensions: rowCount,
    sameTeamDimensions: rowCount, differentTeamDimensions: rowCount, unknownTeamDimensions: rowCount, notApplicableTeamDimensions: rowCount,
    selectedDimensions: dimensionCount, notApplicableDimensions: dimensionCount, eligibleDimensions: dimensionCount,
    comparableDimensions: dimensionCount, sameDimensions: dimensionCount, differentDimensions: dimensionCount, unknownDimensions: dimensionCount,
  }),
  coverage: z.strictObject({ state: z.enum(["complete", "partial"]), comparableDimensionFraction: z.number().min(0).max(1).nullable() }),
  contextDifferenceSharePercent: z.number().min(0).max(100).nullable(),
}).superRefine((f, ctx) => {
  const { incidents, services, counts: _counts, coverage: _coverage, contextDifferenceSharePercent: _share, ...base } = f;
  const parsed = IncidentServiceContextInput.safeParse({ ...base,
    incidents: incidents.map(({ serviceIndex: _index, serviceResolution: _resolution, policyComparison: _policy, teamComparison: _teams, ...r }) => r),
    services: services.map(({ referencingIncidentIndexes: _indexes, ...r }) => r),
  });
  if (!parsed.success) { ctx.addIssue({ code: "custom", message: "Findings contain inconsistent source observations" }); return; }
  const expected = deriveIncidentServiceContext(parsed.data);
  for (const key of ["incidents", "services", "counts", "coverage", "contextDifferenceSharePercent"] as const) {
    if (JSON.stringify(f[key]) !== JSON.stringify(expected[key])) ctx.addIssue({ code: "custom", path: [key], message: "Derived context must match retained evidence" });
  }
});
