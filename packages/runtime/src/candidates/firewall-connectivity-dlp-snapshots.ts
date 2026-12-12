import { assessFirewallControlComparison, FirewallControlComparisonInput, FirewallControlComparisonFindings, TOOL as TOOL_0 } from "@hugr/vercel/firewall-control-comparison-snapshot";
import { assessFleetIntervalEventAssociation, FleetIntervalEventAssociationInput, FleetIntervalEventAssociationFindings, TOOL as TOOL_1 } from "@hugr/cloudflare/fleet-interval-event-association-snapshot";
import { assessDlpProfileConfiguration, DlpProfileConfigurationInput, DlpProfileConfigurationFindings, TOOL as TOOL_2 } from "@hugr/cloudflare/dlp-profile-configuration-snapshot";
import { defineLocalTool, UnscoredSnapshotFailure } from "../registry.js";

export function createFirewallConnectivityDlpCandidates(now: () => Date = () => new Date()) {
  return [
    defineLocalTool({
      id: "vercel/firewall_incident_state",
      name: TOOL_0,
      description: "Offline: compare three explicitly expected firewall controls with identity-checked supplied observations, retaining rule and exception inventories, unknown flags and signed offsets as independent context. No incident phase or enforcement conclusion.",
      input: FirewallControlComparisonInput,
      findings: FirewallControlComparisonFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessFirewallControlComparison(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
    defineLocalTool({
      id: "cloudflare/connectivity_investigation",
      name: TOOL_1,
      description: "Offline: associate supplied WARP events with explicit fleet observation intervals at the focal location, retaining reciprocal witnesses, unknown relations and independent count differences. No inferred adjacency, network reachability or incident cause.",
      input: FleetIntervalEventAssociationInput,
      findings: FleetIntervalEventAssociationFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessFleetIntervalEventAssociation(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
    defineLocalTool({
      id: "cloudflare/dlp_violation_triage",
      name: TOOL_2,
      description: "Offline: review supplied DLP entry validation configuration and explicit enabled HTTP rule references to an identity-checked profile, preserving partial references, disabled entries and logging context. No payload validity, detection efficacy or leakage verdict.",
      input: DlpProfileConfigurationInput,
      findings: DlpProfileConfigurationFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessDlpProfileConfiguration(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
  ];
}
