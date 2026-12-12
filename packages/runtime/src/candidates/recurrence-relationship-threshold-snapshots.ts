// Bounded offline candidates; the imported live handlers remain separate.
import {
  assessLogSignatureRecurrence,
  LogSignatureRecurrenceInput,
  LogSignatureRecurrenceFindings,
  TOOL as LOG_TOOL,
} from "@hugr/aws-cloudwatch/log-signature-recurrence-snapshot";
import {
  assessInterfaceRelationship,
  InterfaceRelationshipInput,
  InterfaceRelationshipFindings,
  TOOL as INTERFACE_TOOL,
} from "@hugr/aws-ec2/interface-relationship-snapshot";
import {
  assessMacieBucketFindingThreshold,
  MacieBucketFindingThresholdInput,
  MacieBucketFindingThresholdFindings,
  TOOL as MACIE_TOOL,
} from "@hugr/aws-security-ext/macie-bucket-finding-threshold-snapshot";
import { defineLocalTool, UnscoredSnapshotFailure } from "../registry.js";

export function createRecurrenceRelationshipThresholdCandidates(now: () => Date = () => new Date()) {
  return [
    defineLocalTool({
      id: "aws-cloudwatch/log_error_investigation",
      name: LOG_TOOL,
      description: "Offline: group supplied normalized log signatures within an explicit time window, preserving unknown times, signatures and streams. Observed recurrence does not establish a cause or service health.",
      input: LogSignatureRecurrenceInput,
      findings: LogSignatureRecurrenceFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessLogSignatureRecurrence(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
    defineLocalTool({
      id: "aws-ec2/network_interface_diagnosis",
      name: INTERFACE_TOOL,
      description: "Offline: compare explicit expectations for selected interface relationships in supplied VPC, subnet and attachment observations. Inconclusive checks remain visible; no network reachability or causal diagnosis is inferred.",
      input: InterfaceRelationshipInput,
      findings: InterfaceRelationshipFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessInterfaceRelationship(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
    defineLocalTool({
      id: "aws-security-ext/macie_finding_summary",
      name: MACIE_TOOL,
      description: "Offline: compare supplied finding observations with operator-selected bucket thresholds and severity criteria. Preserve unknown attribution and severity without assigning account-wide risk or claiming scan completeness.",
      input: MacieBucketFindingThresholdInput,
      findings: MacieBucketFindingThresholdFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessMacieBucketFindingThreshold(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
  ] as const;
}
