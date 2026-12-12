import { assessAlertNotificationAssociation, AlertNotificationAssociationInput, AlertNotificationAssociationFindings, TOOL as TOOL_0 } from "@hugr/cloudflare/alert-notification-association-snapshot";
import { assessSsoAccessEvidence, SsoAccessEvidenceInput, SsoAccessEvidenceFindings, TOOL as TOOL_1 } from "@hugr/vercel/sso-access-evidence-snapshot";
import { assessNetworkAddressMembership, NetworkAddressMembershipInput, NetworkAddressMembershipFindings, TOOL as TOOL_2 } from "@hugr/supabase/network-address-membership-snapshot";
import { defineLocalTool, UnscoredSnapshotFailure } from "../registry.js";

export function createAlertAccessNetworkCandidates(now: () => Date = () => new Date()) {
  return [
    defineLocalTool({
      id: "cloudflare/sre_alert_investigation",
      name: TOOL_0,
      description: "Offline: relate supplied notification policy references to an explicit inclusive time window while preserving independent policy identity, alert-type and Logpush observations. No delivery-success, silence or incident-cause inference.",
      input: AlertNotificationAssociationInput,
      findings: AlertNotificationAssociationFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessAlertNotificationAssociation(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
    defineLocalTool({
      id: "vercel/sso_lockout_diagnosis",
      name: TOOL_1,
      description: "Offline: join selected user aliases to identity-checked membership and invitation lookups while retaining independent SAML context and unused records. No authentication, effective-access or lockout-cause decision.",
      input: SsoAccessEvidenceInput,
      findings: SsoAccessEvidenceFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessSsoAccessEvidence(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
    defineLocalTool({
      id: "supabase/network_threat_view",
      name: TOOL_2,
      description: "Offline: compare supplied IPv4 addresses with supplied CIDRs and retain every pair witness in both directions. Configuration remains independent context; no reachability, threat or access-enforcement inference.",
      input: NetworkAddressMembershipInput,
      findings: NetworkAddressMembershipFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessNetworkAddressMembership(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
  ];
}
