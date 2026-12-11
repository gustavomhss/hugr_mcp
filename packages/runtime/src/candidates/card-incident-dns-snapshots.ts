import {
  assessCardAuthorizationEvidence,
  CardAuthorizationEvidenceInput,
  CardAuthorizationEvidenceFindings,
  TOOL as CARD_TOOL,
} from "@hugr/stripe/card-authorization-evidence-snapshot";
import {
  assessIncidentServiceContext,
  IncidentServiceContextInput,
  IncidentServiceContextFindings,
  TOOL as INCIDENT_TOOL,
} from "@hugr/pagerduty/incident-service-context-snapshot";
import {
  assessDnsRecordSelectionEvidence,
  DnsRecordSelectionEvidenceInput,
  DnsRecordSelectionEvidenceFindings,
  TOOL as DNS_TOOL,
} from "@hugr/cloudflare/dns-record-selection-evidence-snapshot";
import { defineLocalTool, UnscoredSnapshotFailure } from "../registry.js";

export function createCardIncidentDnsCandidates(now: () => Date = () => new Date()) {
  return [
    defineLocalTool({
      id: "stripe/card_cancellation_verifier",
      name: CARD_TOOL,
      description: "Offline: compare explicit card references and authorization status observations for a selected card. Retain current-card identity, incomplete observations and excluded rows without inferring cancellation effectiveness, financial exposure or compliance clearance.",
      input: CardAuthorizationEvidenceInput,
      findings: CardAuthorizationEvidenceFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessCardAuthorizationEvidence(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
    defineLocalTool({
      id: "pagerduty/incident_context",
      name: INCIDENT_TOOL,
      description: "Offline: compare incident policy and team context with identity-matched service observations. Preserve independent unknown dimensions and unused service records without inferring incident cause, response ownership or operational impact.",
      input: IncidentServiceContextInput,
      findings: IncidentServiceContextFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessIncidentServiceContext(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
    defineLocalTool({
      id: "cloudflare/dns_incident_triage",
      name: DNS_TOOL,
      description: "Offline: match selected owner/type questions against supplied DNS record observations. Retain compatible unknown rows and independent zone, DNSSEC and secondary context without inferring DNS resolution, incident cause or firewall interference.",
      input: DnsRecordSelectionEvidenceInput,
      findings: DnsRecordSelectionEvidenceFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessDnsRecordSelectionEvidence(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
  ];
}
