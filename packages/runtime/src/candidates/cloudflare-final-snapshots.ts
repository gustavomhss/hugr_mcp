import { assessAccountActorReference, AccountActorReferenceInput, AccountActorReferenceFindings, TOOL as TOOL_0 } from "@hugr/cloudflare/account-actor-reference-snapshot";
import { assessCampaignIndicatorIssue, CampaignIndicatorIssueInput, CampaignIndicatorIssueFindings, TOOL as TOOL_1 } from "@hugr/cloudflare/campaign-indicator-issue-snapshot";
import { assessRouteTunnelReference, RouteTunnelReferenceInput, RouteTunnelReferenceFindings, TOOL as TOOL_2 } from "@hugr/cloudflare/route-tunnel-reference-snapshot";
import { assessEmailUrlVerdict, EmailUrlVerdictInput, EmailUrlVerdictFindings, TOOL as TOOL_3 } from "@hugr/cloudflare/email-url-verdict-snapshot";
import { assessWafCustomRuleState, WafCustomRuleStateInput, WafCustomRuleStateFindings, TOOL as TOOL_4 } from "@hugr/cloudflare/waf-custom-rule-state-snapshot";
import { assessRadarPeriodComparison, RadarPeriodComparisonInput, RadarPeriodComparisonFindings, TOOL as TOOL_5 } from "@hugr/cloudflare/radar-period-comparison-snapshot";
import { defineLocalTool, UnscoredSnapshotFailure } from "../registry.js";

export function createCloudflareFinalCandidates(now: () => Date = () => new Date()) {
  return [
    defineLocalTool({
      id: "cloudflare/account_security_investigation",
      name: TOOL_0,
      description: "Offline: review exact actor-alias references between supplied audit events and scoped member/token inventories, retaining reciprocal witnesses and independent action, time and two-factor configuration observations. No compromise or authorization conclusion.",
      input: AccountActorReferenceInput,
      findings: AccountActorReferenceFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessAccountActorReference(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
    defineLocalTool({
      id: "cloudflare/campaign_ioc_investigation",
      name: TOOL_1,
      description: "Offline: review explicit dataset/event membership and literal typed references between supplied indicators and issue observations, retaining unresolved relationships and independent severity/resolution context. No exposure or campaign-attribution conclusion.",
      input: CampaignIndicatorIssueInput,
      findings: CampaignIndicatorIssueFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessCampaignIndicatorIssue(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
    defineLocalTool({
      id: "cloudflare/emergency_network_triage",
      name: TOOL_2,
      description: "Offline: review exact supplied route nexthop/tunnel endpoint references with account-scope checks, complete reciprocal witnesses and independent configuration context. No forwarding, availability or reachability conclusion.",
      input: RouteTunnelReferenceInput,
      findings: RouteTunnelReferenceFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessRouteTunnelReference(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
    defineLocalTool({
      id: "cloudflare/threat_triage",
      name: TOOL_3,
      description: "Offline: resolve supplied email URL findings against caller-selected existing scan observations, separating identity, verdict availability, raw flags and chronology. No scan execution or email risk classification.",
      input: EmailUrlVerdictInput,
      findings: EmailUrlVerdictFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessEmailUrlVerdict(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
    defineLocalTool({
      id: "cloudflare/waf_incident_triage",
      name: TOOL_4,
      description: "Offline: review supplied custom-rule enabled states after resolving ruleset references and checking zone, kind and phase, retaining reciprocal references and independent IP Access metadata. No enforcement or incident conclusion.",
      input: WafCustomRuleStateInput,
      findings: WafCustomRuleStateFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessWafCustomRuleState(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
    defineLocalTool({
      id: "cloudflare/weekly_threat_landscape",
      name: TOOL_5,
      description: "Offline: compare supplied normalized category percentages across explicit periods with series, filter and unit checks, preserving exact percentage-point deltas and independent BGP/outage chronology. No traffic-volume or causal claim.",
      input: RadarPeriodComparisonInput,
      findings: RadarPeriodComparisonFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessRadarPeriodComparison(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
  ];
}
