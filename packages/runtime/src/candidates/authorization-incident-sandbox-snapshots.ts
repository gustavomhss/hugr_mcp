import {
  assessAuthorizationCohort,
  AuthorizationCohortInput,
  AuthorizationCohortFindings,
  TOOL as TOOL_0,
} from "@hugr/stripe/authorization-cohort-snapshot";
import {
  assessIncidentRuleAssociation,
  IncidentRuleAssociationInput,
  IncidentRuleAssociationFindings,
  TOOL as TOOL_1,
} from "@hugr/sentry/incident-rule-association-snapshot";
import {
  assessSandboxCommandAge,
  SandboxCommandAgeInput,
  SandboxCommandAgeFindings,
  TOOL as TOOL_2,
} from "@hugr/vercel/sandbox-command-age-snapshot";
import { defineLocalTool, UnscoredSnapshotFailure } from "../registry.js";

export function createAuthorizationIncidentSandboxCandidates(now: () => Date = () => new Date()) {
  return [
    defineLocalTool({
      id: "stripe/authorization_pattern_analysis",
      name: TOOL_0,
      description: "Offline: group supplied authorization observations by exact currency and merchant-category aliases within an explicit window. Retain unknown membership and amounts without inferring spending, fraud, conversion, attempt finality or financial outcomes.",
      input: AuthorizationCohortInput,
      findings: AuthorizationCohortFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessAuthorizationCohort(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
    defineLocalTool({
      id: "sentry/incident_triage",
      name: TOOL_1,
      description: "Offline: trace selected incident-to-rule associations through identity-checked supplied lookups. Retain raw references, unresolved chains and unused observations without inferring severity, threshold breaches, incident cause or operational impact.",
      input: IncidentRuleAssociationInput,
      findings: IncidentRuleAssociationFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessIncidentRuleAssociation(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
    defineLocalTool({
      id: "vercel/sandbox_incident_inspector",
      name: TOOL_2,
      description: "Offline: compare supplied command status and creation age with an explicit threshold while retaining independent sandbox lookup identities. Creation age does not establish execution duration, a hang, orphan status or a reason to terminate resources.",
      input: SandboxCommandAgeInput,
      findings: SandboxCommandAgeFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessSandboxCommandAge(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
  ];
}
