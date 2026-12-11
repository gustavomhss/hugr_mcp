// Staged offline candidates only; no live provider imports.
import { assessEvaluationSequence,EvaluationSequenceInput,EvaluationSequenceFindings,TOOL as TOOL_0 } from "@hugr/aws-cloudwatch/evaluation-sequence-snapshot";
import { assessInterruptionIntervalUnion,InterruptionIntervalUnionInput,InterruptionIntervalUnionFindings,TOOL as TOOL_1 } from "@hugr/cloudflare/interruption-interval-union-snapshot";
import { assessSubscriptionManifestOverlap,SubscriptionManifestOverlapInput,SubscriptionManifestOverlapFindings,TOOL as TOOL_2 } from "@hugr/vercel/subscription-manifest-overlap-snapshot";
import { defineLocalTool,UnscoredSnapshotFailure } from "../registry.js";
export function createSequenceIntervalManifestCandidates(now:()=>Date=()=>new Date()){
 return [
  defineLocalTool({
   id:"aws-cloudwatch/alarm_triage",name:TOOL_0,description:"Offline: describe supplied anonymous ordinary evaluation slots, adjacent changes and consecutive observed runs. No alarm discovery, configuration or health inference.",
   input:EvaluationSequenceInput,findings:EvaluationSequenceFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const r=assessEvaluationSequence(input,now);if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);return r.envelope;},
  }),
  defineLocalTool({
   id:"cloudflare/incident_triage",name:TOOL_1,description:"Offline: merge supplied anonymous relative software observation intervals without double counting. No actual incident attribution, availability, topology or provider access.",
   input:InterruptionIntervalUnionInput,findings:InterruptionIntervalUnionFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const r=assessInterruptionIntervalUnion(input,now);if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);return r.envelope;},
  }),
  defineLocalTool({
   id:"vercel/webhook_registration_check",name:TOOL_2,description:"Offline: compare supplied anonymous aggregate manifest set cardinalities and intersections. No actual registrations, endpoints, subscriptions or delivery diagnosis.",
   input:SubscriptionManifestOverlapInput,findings:SubscriptionManifestOverlapFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const r=assessSubscriptionManifestOverlap(input,now);if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);return r.envelope;},
  }),
 ] as const;
}
