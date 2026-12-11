// Bounded offline candidates; the imported live handlers remain separate.
import {
  assessGuardDutyFindingDetail,
  GuardDutyFindingDetailInput,
  GuardDutyFindingDetailFindings,
  TOOL as FINDING_TOOL,
} from "@hugr/aws-security/guardduty-finding-detail-snapshot";
import {
  assessIncidentAutomationDefinition,
  IncidentAutomationDefinitionInput,
  IncidentAutomationDefinitionFindings,
  TOOL as AUTOMATION_TOOL,
} from "@hugr/pagerduty/incident-automation-definition-snapshot";
import {
  assessAccessGroupAssignmentComparison,
  AccessGroupAssignmentComparisonInput,
  AccessGroupAssignmentComparisonFindings,
  TOOL as ACCESS_GROUP_TOOL,
} from "@hugr/vercel/access-group-assignment-comparison-snapshot";
import { defineLocalTool, UnscoredSnapshotFailure } from "../registry.js";

export function createFindingAutomationAccessGroupCandidates(now: () => Date = () => new Date()) {
  return [
    defineLocalTool({
      id: "aws-security/guardduty_finding_details",
      name: FINDING_TOOL,
      description: "Offline: compare supplied finding severities with an explicit numeric minimum and retain type, resource-type and update evidence. Unknown fields remain visible; no account-wide threat level or live detector completeness is inferred.",
      input: GuardDutyFindingDetailInput,
      findings: GuardDutyFindingDetailFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessGuardDutyFindingDetail(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
    defineLocalTool({
      id: "pagerduty/incident_automation_triage",
      name: AUTOMATION_TOOL,
      description: "Offline: match supplied action and workflow definitions to an incident service using explicit alias associations, preserving runner assignment and recorded timestamp evidence. Definitions do not establish execution status, success or operational readiness.",
      input: IncidentAutomationDefinitionInput,
      findings: IncidentAutomationDefinitionFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessIncidentAutomationDefinition(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
    defineLocalTool({
      id: "vercel/access_group_restructure_audit",
      name: ACCESS_GROUP_TOOL,
      description: "Offline: compare supplied member and project assignments between two same-team access groups. Preserve exact presence and role-label differences with incomplete lists marked unknown; no effective-permission or migration outcome is inferred.",
      input: AccessGroupAssignmentComparisonInput,
      findings: AccessGroupAssignmentComparisonFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessAccessGroupAssignmentComparison(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
  ];
}
