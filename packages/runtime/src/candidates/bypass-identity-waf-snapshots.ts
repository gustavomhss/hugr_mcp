import { assessFirewallExceptionReference, FirewallExceptionReferenceInput, FirewallExceptionReferenceFindings, TOOL as TOOL_0 } from "@hugr/vercel/firewall-exception-reference-snapshot";
import { assessIdentityProviderApplication, IdentityProviderApplicationInput, IdentityProviderApplicationFindings, TOOL as TOOL_1 } from "@hugr/cloudflare/identity-provider-application-snapshot";
import { assessWafGroupConfiguration, WafGroupConfigurationInput, WafGroupConfigurationFindings, TOOL as TOOL_2 } from "@hugr/cloudflare/waf-group-configuration-snapshot";
import { defineLocalTool, UnscoredSnapshotFailure } from "../registry.js";

export function createBypassIdentityWafCandidates(now: () => Date = () => new Date()) {
  return [
    defineLocalTool({
      id: "vercel/firewall_bypass_audit",
      name: TOOL_0,
      description: "Offline: review exact supplied address-alias references between firewall exceptions and active blocking-rule configuration, retaining operators, negation, scope disagreements and unresolved pairs. No traffic matching, effective bypass or risk conclusion.",
      input: FirewallExceptionReferenceInput,
      findings: FirewallExceptionReferenceFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessFirewallExceptionReference(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
    defineLocalTool({
      id: "cloudflare/identity_incident_triage",
      name: TOOL_1,
      description: "Offline: resolve explicit application identity-provider references against scoped supplied point lookups, preserving confirmed absence, missing observations, reciprocal witnesses and independent SCIM metadata. No authentication, authorization or incident-cause conclusion.",
      input: IdentityProviderApplicationInput,
      findings: IdentityProviderApplicationFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessIdentityProviderApplication(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
    defineLocalTool({
      id: "cloudflare/waf_rule_investigation",
      name: TOOL_2,
      description: "Offline: review supplied WAF group modes after checking package, collection and row identities, retaining independent ruleset and override observations, unknown modes and signed timestamps. No expression evaluation, enforcement or protection-effectiveness conclusion.",
      input: WafGroupConfigurationInput,
      findings: WafGroupConfigurationFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessWafGroupConfiguration(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
  ];
}
