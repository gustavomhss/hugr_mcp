// Staged offline candidates only; no live provider imports.
import { assessCommunicationSchedule,CommunicationScheduleInput,CommunicationScheduleFindings,TOOL as TOOL_0 } from "@hugr/pagerduty/communication-schedule-snapshot";
import { assessTerminalInventoryCount,TerminalInventoryCountInput,TerminalInventoryCountFindings,TOOL as TOOL_1 } from "@hugr/stripe/terminal-inventory-count-snapshot";
import { assessWorkCountReconciliation,WorkCountReconciliationInput,WorkCountReconciliationFindings,TOOL as TOOL_2 } from "@hugr/aws-lambda/work-count-reconciliation-snapshot";
import { defineLocalTool,UnscoredSnapshotFailure } from "../registry.js";
export function createCommunicationInventoryProcessingCandidates(now:()=>Date=()=>new Date()){
 return [
  defineLocalTool({
   id:"pagerduty/status_post_ready",name:TOOL_0,description:"Offline: compare supplied anonymous software status update due and publication timestamps. No content analysis or publication action.",
   input:CommunicationScheduleInput,findings:CommunicationScheduleFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const r=assessCommunicationSchedule(input,now);if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);return r.envelope;},
  }),
  defineLocalTool({
   id:"stripe/terminal_fleet_audit",name:TOOL_1,description:"Offline: reconcile supplied anonymous aggregate inventory counts. No reader lookup, location, configuration or payment analysis.",
   input:TerminalInventoryCountInput,findings:TerminalInventoryCountFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const r=assessTerminalInventoryCount(input,now);if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);return r.envelope;},
  }),
  defineLocalTool({
   id:"aws-lambda/event_source_triage",name:TOOL_2,description:"Offline: reconcile supplied aggregate work-unit count partitions. No event sources, routing, provider access or processing health assessment.",
   input:WorkCountReconciliationInput,findings:WorkCountReconciliationFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const r=assessWorkCountReconciliation(input,now);if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);return r.envelope;},
  }),
 ] as const;
}
