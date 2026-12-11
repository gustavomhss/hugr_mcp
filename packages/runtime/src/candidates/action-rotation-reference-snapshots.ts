// Bounded offline candidates; original live handlers remain separate.
import { assessActionPattern,ActionPatternInput,ActionPatternFindings,TOOL as TOOL_0 } from "@hugr/aws-iam/action-pattern-snapshot";
import { assessRotationTiming,RotationTimingInput,RotationTimingFindings,TOOL as TOOL_1 } from "@hugr/aws-security/rotation-timing-snapshot";
import { assessRelatedReferenceOverlap,RelatedReferenceOverlapInput,RelatedReferenceOverlapFindings,TOOL as TOOL_2 } from "@hugr/aws-security-ext/related-reference-overlap-snapshot";
import { defineLocalTool,UnscoredSnapshotFailure } from "../registry.js";

export function createActionRotationReferenceCandidates(now:()=>Date=()=>new Date()){
 return [
  defineLocalTool({
   id:"aws-iam/policy_overprivilege_scan",name:TOOL_0,
   description:"Offline: match supplied candidate actions against selected Allow and Deny patterns, retaining every witness and unknown separately; no effective permission verdict.",
   input:ActionPatternInput,findings:ActionPatternFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const report=assessActionPattern(input,now);if(report.kind==="not_scored")throw new UnscoredSnapshotFailure(report.findings);return report.envelope;},
  }),
  defineLocalTool({
   id:"aws-security/secrets_rotation_compliance",name:TOOL_1,
   description:"Offline: compare supplied rotation completion ages and deadlines with explicit assessment boundaries, retaining independent configuration and missing-record states.",
   input:RotationTimingInput,findings:RotationTimingFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const report=assessRotationTiming(input,now);if(report.kind==="not_scored")throw new UnscoredSnapshotFailure(report.findings);return report.envelope;},
  }),
  defineLocalTool({
   id:"aws-security-ext/detective_finding_groups",name:TOOL_2,
   description:"Offline: compare supplied typed finding and finding-group references across selected investigations, preserving observed overlap and incomplete lists without inferring group membership.",
   input:RelatedReferenceOverlapInput,findings:RelatedReferenceOverlapFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const report=assessRelatedReferenceOverlap(input,now);if(report.kind==="not_scored")throw new UnscoredSnapshotFailure(report.findings);return report.envelope;},
  }),
 ] as const;
}
