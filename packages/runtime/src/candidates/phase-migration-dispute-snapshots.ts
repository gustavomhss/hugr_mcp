// Staged offline candidates only; no live provider imports.
import { assessIncidentPhaseDuration,IncidentPhaseDurationInput,IncidentPhaseDurationFindings,TOOL as TOOL_0 } from "@hugr/sentry/incident-phase-duration-snapshot";
import { assessMigrationSequenceEvidence,MigrationSequenceEvidenceInput,MigrationSequenceEvidenceFindings,TOOL as TOOL_1 } from "@hugr/supabase/migration-sequence-evidence-snapshot";
import { assessDisputeAmountReconciliation,DisputeAmountReconciliationInput,DisputeAmountReconciliationFindings,TOOL as TOOL_2 } from "@hugr/stripe/dispute-amount-reconciliation-snapshot";
import { defineLocalTool,UnscoredSnapshotFailure } from "../registry.js";
export function createPhaseMigrationDisputeCandidates(now:()=>Date=()=>new Date()){
 return [
  defineLocalTool({
   id:"sentry/postmortem_builder",name:TOOL_0,description:"Offline: compare supplied anonymous software incident milestone durations. No cause or responder-performance claim.",
   input:IncidentPhaseDurationInput,findings:IncidentPhaseDurationFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const r=assessIncidentPhaseDuration(input,now);if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);return r.envelope;},
  }),
  defineLocalTool({
   id:"supabase/schema_deploy_gate",name:TOOL_1,description:"Offline: compare supplied ordered anonymous migration observations and known prefix. No execution history, SQL or deployment approval.",
   input:MigrationSequenceEvidenceInput,findings:MigrationSequenceEvidenceFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const r=assessMigrationSequenceEvidence(input,now);if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);return r.envelope;},
  }),
  defineLocalTool({
   id:"stripe/dispute_portfolio_review",name:TOOL_2,description:"Offline: reconcile supplied historical dispute outcome amounts in one currency. No win prediction, loss estimate, recommendation or financial action.",
   input:DisputeAmountReconciliationInput,findings:DisputeAmountReconciliationFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const r=assessDisputeAmountReconciliation(input,now);if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);return r.envelope;},
  }),
 ] as const;
}
