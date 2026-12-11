// Staged offline candidates only; no live provider imports.
import { assessReleaseIssueDelta,ReleaseIssueDeltaInput,ReleaseIssueDeltaFindings,TOOL as TOOL_0 } from "@hugr/sentry/release-issue-delta-snapshot";
import { assessWorkflowRehearsalRepeatability,WorkflowRehearsalRepeatabilityInput,WorkflowRehearsalRepeatabilityFindings,TOOL as TOOL_1 } from "@hugr/pagerduty/workflow-rehearsal-repeatability-snapshot";
import { assessBuildRepeatSize,BuildRepeatSizeInput,BuildRepeatSizeFindings,TOOL as TOOL_2 } from "@hugr/supabase/build-repeat-size-snapshot";
import { defineLocalTool,UnscoredSnapshotFailure } from "../registry.js";
export function createIssueRehearsalBuildCandidates(now:()=>Date=()=>new Date()){
 return [
  defineLocalTool({
   id:"sentry/release_regression_analysis",name:TOOL_0,description:"Offline: compare supplied aggregate new and resolved issue counts, preserving signed differences. No release attribution, actual issue identifiers or approval.",
   input:ReleaseIssueDeltaInput,findings:ReleaseIssueDeltaFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const r=assessReleaseIssueDelta(input,now);if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);return r.envelope;},
  }),
  defineLocalTool({
   id:"pagerduty/workflow_finder",name:TOOL_1,description:"Offline: compare anonymous supplied ordinary rehearsal outcomes in matching pairs. No live workflow discovery, selection, readiness or execution.",
   input:WorkflowRehearsalRepeatabilityInput,findings:WorkflowRehearsalRepeatabilityFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const r=assessWorkflowRehearsalRepeatability(input,now);if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);return r.envelope;},
  }),
  defineLocalTool({
   id:"supabase/edge_deploy_readiness",name:TOOL_2,description:"Offline: compare supplied anonymous repeated-build artifact size observations against a supplied tolerance. No content identity, reproducibility or deployment-readiness claim.",
   input:BuildRepeatSizeInput,findings:BuildRepeatSizeFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const r=assessBuildRepeatSize(input,now);if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);return r.envelope;},
  }),
 ] as const;
}
