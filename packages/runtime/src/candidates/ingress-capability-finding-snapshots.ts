// Bounded offline candidates; original live handlers remain separate.
import { assessIngressRuleMatch,IngressRuleMatchInput,IngressRuleMatchFindings,TOOL as TOOL_0 } from "@hugr/aws-ec2/ingress-rule-match-snapshot";
import { assessCapabilityRequirementTransition,CapabilityRequirementTransitionInput,CapabilityRequirementTransitionFindings,TOOL as TOOL_1 } from "@hugr/stripe/capability-requirement-transition-snapshot";
import { assessFindingSelection,FindingSelectionInput,FindingSelectionFindings,TOOL as TOOL_2 } from "@hugr/aws-security/finding-selection-snapshot";
import { defineLocalTool,UnscoredSnapshotFailure } from "../registry.js";

export function createIngressCapabilityFindingCandidates(now:()=>Date=()=>new Date()){
 return [
  defineLocalTool({
   id:"aws-ec2/security_group_audit",name:TOOL_0,
   description:"Offline: match supplied IPv4 TCP/UDP probes against selected ingress rules, retaining matching and unresolved rule witnesses without inferring reachability.",
   input:IngressRuleMatchInput,findings:IngressRuleMatchFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const report=assessIngressRuleMatch(input,now);if(report.kind==="not_scored")throw new UnscoredSnapshotFailure(report.findings);return report.envelope;},
  }),
  defineLocalTool({
   id:"stripe/account_capability_inspector",name:TOOL_1,
   description:"Offline: compare supplied capability statuses, request flags, requirement memberships and deadlines across two observations of one account; preserve unknowns and each capability link.",
   input:CapabilityRequirementTransitionInput,findings:CapabilityRequirementTransitionFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const report=assessCapabilityRequirementTransition(input,now);if(report.kind==="not_scored")throw new UnscoredSnapshotFailure(report.findings);return report.envelope;},
  }),
  defineLocalTool({
   id:"aws-security/vulnerability_triage",name:TOOL_2,
   description:"Offline: classify supplied Inspector finding observations against explicit status, severity, exploit and fix criteria, preserving field-level unknowns without assigning priority or risk.",
   input:FindingSelectionInput,findings:FindingSelectionFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const report=assessFindingSelection(input,now);if(report.kind==="not_scored")throw new UnscoredSnapshotFailure(report.findings);return report.envelope;},
  }),
 ] as const;
}
