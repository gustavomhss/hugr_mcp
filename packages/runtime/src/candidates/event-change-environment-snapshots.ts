// Bounded offline candidates; original live handlers remain separate.
import { assessLogEventSelection,LogEventSelectionInput,LogEventSelectionFindings,TOOL as TOOL_0 } from "@hugr/aws-cloudwatch/log-event-selection-snapshot";
import { assessChangeWindowAssociation,ChangeWindowAssociationInput,ChangeWindowAssociationFindings,TOOL as TOOL_1 } from "@hugr/pagerduty/change-window-association-snapshot";
import { assessEnvPresenceTransition,EnvPresenceTransitionInput,EnvPresenceTransitionFindings,TOOL as TOOL_2 } from "@hugr/vercel/env-presence-transition-snapshot";
import { defineLocalTool,UnscoredSnapshotFailure } from "../registry.js";

export function createEventChangeEnvironmentCandidates(now:()=>Date=()=>new Date()){
 return [
  defineLocalTool({
   id:"aws-cloudwatch/filter_log_events",name:TOOL_0,
   description:"Offline: select supplied normalized events using explicit time, category and severity filters while preserving matches, exclusions and unresolved observations.",
   input:LogEventSelectionInput,findings:LogEventSelectionFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const report=assessLogEventSelection(input,now);if(report.kind==="not_scored")throw new UnscoredSnapshotFailure(report.findings);return report.envelope;},
  }),
  defineLocalTool({
   id:"pagerduty/deployment_rca",name:TOOL_1,
   description:"Offline: associate supplied change offsets with an inclusive event review window, preserving signed deltas, nearest-time ties and unavailable observations.",
   input:ChangeWindowAssociationInput,findings:ChangeWindowAssociationFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const report=assessChangeWindowAssociation(input,now);if(report.kind==="not_scored")throw new UnscoredSnapshotFailure(report.findings);return report.envelope;},
  }),
  defineLocalTool({
   id:"vercel/broken_env_recovery_check",name:TOOL_2,
   description:"Offline: compare supplied environment-variable presence expectations across baseline and current observations for one target, preserving independent checks and incomplete transitions.",
   input:EnvPresenceTransitionInput,findings:EnvPresenceTransitionFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const report=assessEnvPresenceTransition(input,now);if(report.kind==="not_scored")throw new UnscoredSnapshotFailure(report.findings);return report.envelope;},
  }),
 ] as const;
}
