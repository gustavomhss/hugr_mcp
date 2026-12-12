import { assessIssueEventDetail, IssueEventDetailInput, IssueEventDetailFindings, TOOL as TOOL_0 } from "@hugr/sentry/issue-event-detail-snapshot";
import { assessWarningDisputeAssociation, WarningDisputeAssociationInput, WarningDisputeAssociationFindings, TOOL as TOOL_1 } from "@hugr/stripe/warning-dispute-association-snapshot";
import { assessFunctionErrorEvidence, FunctionErrorEvidenceInput, FunctionErrorEvidenceFindings, TOOL as TOOL_2 } from "@hugr/supabase/function-error-evidence-snapshot";
import { defineLocalTool, UnscoredSnapshotFailure } from "../registry.js";

export function createIssueWarningFunctionCandidates(now: () => Date = () => new Date()) {
  return [
    defineLocalTool({
      id: "sentry/issue_triage_and_forensics",
      name: TOOL_0,
      description: "Offline: check supplied issue-event detail lookups against explicit requested event and issue identities while retaining normalized diagnostic metadata, unused lookups and timestamp disagreements. No incident-cause or source-map diagnosis.",
      input: IssueEventDetailInput,
      findings: IssueEventDetailFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessIssueEventDetail(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
    defineLocalTool({
      id: "stripe/fraud_coverage_gap_analysis",
      name: TOOL_1,
      description: "Offline: associate supplied dispute and warning rows through explicit charge references, preserving every pair witness and independent warning chronology. No fraud-prevention, Radar-effectiveness or monitoring-program conclusion.",
      input: WarningDisputeAssociationInput,
      findings: WarningDisputeAssociationFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessWarningDisputeAssociation(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
    defineLocalTool({
      id: "supabase/incident_triage",
      name: TOOL_2,
      description: "Offline: calculate the error share of supplied known function execution counts, retain zero and unknown counts, and join exact inventory aliases while preserving independent API request context. No project-health, incident-cause or remediation conclusion.",
      input: FunctionErrorEvidenceInput,
      findings: FunctionErrorEvidenceFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessFunctionErrorEvidence(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
  ];
}
