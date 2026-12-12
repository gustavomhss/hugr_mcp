// Pure analysis of explicitly selected incident/rule lookup observations.
import type { z } from "zod";
import { snapshotReport, type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
import {
  IncidentRuleAssociationInput, IncidentRuleAssociationFindings, deriveIncidentRuleAssociation,
  incidentEvidenceIncomplete, ruleEvidenceIncomplete,
} from "./snapshot.schemas.js";

export { IncidentRuleAssociationInput, IncidentRuleAssociationFindings } from "./snapshot.schemas.js";
export const TOOL = "sentry_incident_rule_association_snapshot";
type Findings = z.infer<typeof IncidentRuleAssociationFindings>;

export function assessIncidentRuleAssociation(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const s = IncidentRuleAssociationInput.parse(raw);
  const findings = IncidentRuleAssociationFindings.parse(deriveIncidentRuleAssociation(s));
  if (findings.associationGapSharePercent === null) return { kind: "not_scored", reason: "insufficient_evidence", findings };
  const coverage = findings.coverage.determinateSelectionFraction!;
  const partial = findings.coverage.state === "partial";
  const incidentsDegraded = s.incidents.state !== "complete" || s.incidents.records.some(incidentEvidenceIncomplete)
    || findings.selections.records.some(r => r.incidentResolution === "lookup_not_supplied");
  const rulesDegraded = s.rules.state !== "complete" || s.rules.records.some(ruleEvidenceIncomplete)
    || findings.selections.records.some(r => r.ruleResolution === "lookup_not_supplied");
  return snapshotReport({
    tool: TOOL,
    scope: { scope: s.scopeAlias, captured_at: s.capturedAt, source: "supplied normalized incident and alert-rule lookup evidence" },
    decision: {
      verdict: partial ? "partial_incident_rule_associations" : "observed_incident_rule_associations",
      headline: findings.counts.associationGaps + " / " + findings.counts.determinateSelections + " determinate selected incident chains have an explicitly absent incident or rule, or an explicit no-rule reference.",
      score: findings.associationGapSharePercent,
      score_semantics: "Confirmed-absent incidents plus identity-matched incidents with an explicit no-rule reference or a confirmed-absent referenced rule / determinate selected incident chains (%). Association evidence-gap share only; not severity, rule correctness, breach, incident failure or service health.",
      confidence: coverage, counts: findings.counts,
      rationale: [
        "Each selected incident counts once. The requested lookup must return that incident's identity before its rule reference can advance the chain; a found rule must independently match the requested rule identity.",
        "Unknown, missing, unavailable and identity-mismatched lookup evidence stays unresolved. Complete selection declarations never manufacture negative lookups. Explicit absence and explicit no-rule references are supplied observations only.",
        "Confidence is determinate / selected incident chains, not calibrated certainty. Status, timestamps, rule configuration and raw references from unused or mismatched incident observations do not add determinate selections.",
        "Raw lookup references and selected-chain indexes are distinct. A selected-chain rule index witnesses the requested rule lookup and can point to an unknown, absent or identity-mismatched result; only identity_matched establishes the returned rule association.",
      ],
    },
    sources: [
      { source: "supplied_incident_selection", status: s.selections.state === "complete" ? "ok" : "degraded", records: s.selections.incidentAliases.length },
      { source: "supplied_incident_lookups", status: incidentsDegraded ? "degraded" : "ok", records: s.incidents.records.length },
      { source: "supplied_rule_lookups", status: rulesDegraded ? "degraded" : "ok", records: s.rules.records.length },
    ],
    degraded: partial ? [{
      source: s.basis, code: "partial_data",
      reason: "Incomplete source sets, unresolved selected chains, identity mismatches or unknown supplied lookup metadata remain visible.",
      impact: "The share describes determinate selected chains only. All independent observations and raw references remain available, including unused evidence.",
      confidence_penalty: 1 - coverage,
    }] : [],
    affected: [],
    impact: "Incident/rule association evidence only. No active-incident duration, threshold breach, severity escalation, rule correctness, deletion, incident cause, customer impact or service health is established.",
    skillPath: "packages/sentry/src/tools/tl_incident_triage/MIGRATION.md",
    rules: [
      "Supply at most six explicitly selected incident aliases, six incident lookups and six rule lookups. All sources must declare complete, partial or unavailable; unavailable collections must be empty.",
      "Use authorized, consistently scoped non-sensitive aliases. No raw organization, incident or rule identifiers, titles, aggregate expressions, projects, user data, URLs, payloads or credentials are accepted; alias syntax cannot verify anonymization or provenance.",
      "Never normalize a failed, denied, omitted or unavailable lookup to confirmed_absent. A confirmed-absent observation concerns the supplied scope at capture time, not deletion or global nonexistence.",
      "Found observations retain returned identities and metadata even when those identities mismatch. Do not redirect a selection to another requested row or complete its rule chain using the mismatched incident's raw rule reference.",
      "Every supplied lookup and raw reference is retained. Zero window/threshold values and negative thresholds are numeric observations, not unknowns or evidence of valid rule operation.",
      "Started and detected timestamps retain signed offsets from capture time, including future or inverted observations. They do not establish active duration, detection latency, freshness or consistent chronology.",
      "An empty selection has null coverage; a nonempty all-unresolved selection has zero coverage. Both preserve complete unscored findings without an invented zero score or clean-incident assertion.",
      "No APIs, SDKs, credentials, provider discovery, file reads, persistence, publishing, escalation, commands or remediation are used.",
    ],
    findings,
  }, now);
}
