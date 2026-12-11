// Bounded offline candidates; the imported live handlers remain separate.
import {
  assessDevicePostureEvidence,
  DevicePostureEvidenceInput,
  DevicePostureEvidenceFindings,
  TOOL as POSTURE_TOOL,
} from "@hugr/cloudflare/device-posture-evidence-snapshot";
import {
  assessReplayIssueAssociation,
  ReplayIssueAssociationInput,
  ReplayIssueAssociationFindings,
  TOOL as REPLAY_TOOL,
} from "@hugr/sentry/replay-issue-association-snapshot";
import {
  assessEdgeConfigFingerprint,
  EdgeConfigFingerprintInput,
  EdgeConfigFingerprintFindings,
  TOOL as CONFIG_TOOL,
} from "@hugr/vercel/edge-config-fingerprint-snapshot";
import { defineLocalTool, UnscoredSnapshotFailure } from "../registry.js";

export function createPostureReplayConfigCandidates(now: () => Date = () => new Date()) {
  return [
    defineLocalTool({
      id: "cloudflare/device_posture_triage",
      name: POSTURE_TOOL,
      description: "Offline: compare supplied focal-rule posture checks, join fleet observations and audit an explicit integration reference. Preserve unknown and unused observations without inferring root cause or actual compliance.",
      input: DevicePostureEvidenceInput,
      findings: DevicePostureEvidenceFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessDevicePostureEvidence(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
    defineLocalTool({
      id: "sentry/replay_evidence_harvest",
      name: REPLAY_TOOL,
      description: "Offline: join selected replay references to explicitly supplied issue associations and issue-detail observations. Preserve unresolved and unused evidence without equating event identifiers with issue identifiers or inferring escalation.",
      input: ReplayIssueAssociationInput,
      findings: ReplayIssueAssociationFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessReplayIssueAssociation(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
    defineLocalTool({
      id: "vercel/edge_config_investigation",
      name: CONFIG_TOOL,
      description: "Offline: compare caller-attested comparable Edge Config metadata with a designated reference. Preserve independent digest, item-count and timestamp evidence without inferring propagation state or rollback need.",
      input: EdgeConfigFingerprintInput,
      findings: EdgeConfigFingerprintFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessEdgeConfigFingerprint(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
  ];
}
