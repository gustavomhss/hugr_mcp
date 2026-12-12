// Bounded offline candidates; original live handlers stay separate.
import {
  assessIssuingEvidenceChain,
  IssuingEvidenceChainInput,
  IssuingEvidenceChainFindings,
  TOOL as ISSUING_TOOL,
} from "@hugr/stripe/issuing-evidence-chain-snapshot";
import {
  assessReleaseTargetReference,
  ReleaseTargetReferenceInput,
  ReleaseTargetReferenceFindings,
  TOOL as RELEASE_TOOL,
} from "@hugr/vercel/release-target-reference-snapshot";
import {
  assessBgpPrefixEventAssociation,
  BgpPrefixEventAssociationInput,
  BgpPrefixEventAssociationFindings,
  TOOL as BGP_TOOL,
} from "@hugr/cloudflare/bgp-prefix-event-association-snapshot";
import { defineLocalTool, UnscoredSnapshotFailure } from "../registry.js";

export function createIssuingReleaseBgpCandidates(now: () => Date = () => new Date()) {
  return [
    defineLocalTool({
      id: "stripe/transaction_dispute_evidence_chain",
      name: ISSUING_TOOL,
      description: "Offline: audit explicit dispute-to-transaction-to-authorization references and lookup identities. Retain incomplete chains and unused observations without inferring financial outcomes or dispute merit.",
      input: IssuingEvidenceChainInput,
      findings: IssuingEvidenceChainFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessIssuingEvidenceChain(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
    defineLocalTool({
      id: "vercel/canary_rollback_context",
      name: RELEASE_TOOL,
      description: "Offline: audit explicit release-stage and alias target references against supplied deployment lookup observations. Preserve current-stage resolution and independent metadata without inferring production, stability or rollback readiness.",
      input: ReleaseTargetReferenceInput,
      findings: ReleaseTargetReferenceFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessReleaseTargetReference(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
    defineLocalTool({
      id: "cloudflare/bgp_anomaly_investigation",
      name: BGP_TOOL,
      description: "Offline: associate selected prefix aliases with exact supplied announcement and event references. Preserve partial and unknown evidence without inferring routing impact, incident validity or protocol compliance.",
      input: BgpPrefixEventAssociationInput,
      findings: BgpPrefixEventAssociationFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessBgpPrefixEventAssociation(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
  ];
}
