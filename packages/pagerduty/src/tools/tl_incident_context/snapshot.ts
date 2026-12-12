// Pure comparison of explicit incident/service context; no live context assembly.
import type { z } from "zod";
import { snapshotReport, type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
import {
  IncidentServiceContextInput, IncidentServiceContextFindings, deriveIncidentServiceContext,
  incidentHasUnknownContext, serviceHasUnusableContext,
} from "./snapshot.schemas.js";

export { IncidentServiceContextInput, IncidentServiceContextFindings } from "./snapshot.schemas.js";
export const TOOL = "pd_incident_service_context_snapshot";
type Findings = z.infer<typeof IncidentServiceContextFindings>;

export function assessIncidentServiceContext(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const s = IncidentServiceContextInput.parse(raw);
  const findings = IncidentServiceContextFindings.parse(deriveIncidentServiceContext(s));
  if (findings.contextDifferenceSharePercent === null) return { kind: "not_scored", reason: "insufficient_evidence", findings };
  const coverage = findings.coverage.comparableDimensionFraction!;
  const partial = findings.coverage.state === "partial";
  const serviceSourceDegraded = s.serviceSourceState !== "complete" || s.services.some(serviceHasUnusableContext)
    || findings.incidents.some(r => ["lookup_unknown", "lookup_not_supplied", "source_unavailable", "identity_mismatch"].includes(r.serviceResolution));
  return snapshotReport({
    tool: TOOL,
    scope: { scope: s.scopeAlias, captured_at: s.capturedAt, source: "supplied incident/service identity and context observations" },
    decision: {
      verdict: partial ? "partial_incident_service_context" : findings.counts.differentDimensions > 0 ? "observed_incident_service_differences" : "observed_incident_service_agreement",
      headline: findings.counts.differentDimensions + " / " + findings.counts.comparableDimensions + " comparable policy/team dimensions differ in the supplied incident and service observations.",
      score: findings.contextDifferenceSharePercent,
      score_semantics: "Different policy/team dimensions / comparable policy/team dimensions (%). Descriptive reference/set comparison only; not drift, routing correctness, responder ownership, urgency, impact or incident health.",
      confidence: coverage, counts: findings.counts,
      rationale: [
        "A service lookup is joined by requested alias and usable only when its found returned identity equals the incident's explicit service reference. Missing lookups stay unknown even in a complete selection.",
        "Policy and team comparisons remain independent. Policy requires two known-or-none references; team-set equality or difference requires two complete sets. Partial team witnesses describe listed aliases only.",
        "There are two selected context dimensions per incident. An explicit none service reference excludes both as not applicable; unknown references and unresolved lookups remain in the coverage denominator. Confidence is comparable / eligible dimensions.",
        "Known status and urgency labels, shared lookups, unused observations and source completeness do not prove cause, ownership, current routing behavior or a required response. Metadata uncertainty can coexist with full comparison coverage.",
      ],
    },
    sources: [
      { source: "supplied_incident_context", status: s.incidentSourceState !== "complete" || s.incidents.some(incidentHasUnknownContext) ? "degraded" : "ok", records: s.incidents.length },
      { source: "supplied_service_lookups", status: serviceSourceDegraded ? "degraded" : "ok", records: s.services.length },
    ],
    degraded: partial ? [{ source: s.basis, code: "partial_data", reason: "Incomplete source sets, unresolved identities, unknown independent metadata or non-comparable context dimensions remain visible.",
      impact: "The difference share describes comparable dimensions only; supplied context uncertainty does not convert into a difference or an operational conclusion.", confidence_penalty: 1 - coverage }] : [],
    affected: [],
    impact: "Observed incident/service references and team sets only. No affected resources, routing fault, ownership gap, cause, incident severity, service health or escalation requirement is established.",
    skillPath: "packages/pagerduty/src/tools/tl_incident_context/MIGRATION.md",
    rules: [
      "Supply at most six selected incident observations, six service lookup observations and four unique team aliases per set. All sources and lists are explicit; unavailable evidence must be empty.",
      "Use stable non-sensitive aliases, not names, contact details, raw identifiers, URLs, credentials or content. Alias syntax cannot independently establish anonymization or provenance.",
      "Known, none and unknown references are different. Complete-empty teams are known empty; partial-empty or unavailable teams are not. A confirmed-absent service lookup does not prove deletion or denied access.",
      "Do not join a mismatched returned service to another requested alias or compare its metadata with the selected incident. Reverse indexes witness the requested lookup, including mismatched and unknown outcomes.",
      "Unmatched team indexes mean no equal alias in the other supplied list; they do not prove absence outside an incomplete list. Every observation and witness is retained, including unused service evidence.",
      "Differences can reflect distinct observations without establishing configuration drift or error. Captured time supplies context only; no freshness, chronology, acknowledgement, incident event or causal analysis occurs.",
      "No APIs, event collection, SDKs, credentials, raw fields, provider discovery, persistence, publishing, execution or remediation are used.",
    ], findings,
  }, now);
}
