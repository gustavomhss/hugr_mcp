// Staged offline candidates only; no live provider imports.
import { assessDeliveryDurationDistribution,DeliveryDurationDistributionInput,DeliveryDurationDistributionFindings,TOOL as TOOL_0 } from "@hugr/stripe/delivery-duration-distribution-snapshot";
import { assessHandoffRecordEvidence,HandoffRecordEvidenceInput,HandoffRecordEvidenceFindings,TOOL as TOOL_1 } from "@hugr/pagerduty/handoff-record-evidence-snapshot";
import { assessStorageVolumeReconciliation,StorageVolumeReconciliationInput,StorageVolumeReconciliationFindings,TOOL as TOOL_2 } from "@hugr/supabase/storage-volume-reconciliation-snapshot";
import { defineLocalTool,UnscoredSnapshotFailure } from "../registry.js";
export function createDeliveryHandoffStorageCandidates(now:()=>Date=()=>new Date()){
 return [
  defineLocalTool({
   id:"stripe/webhook_delivery_lag_vs_edge",name:TOOL_0,description:"Offline: compare supplied anonymous completed-delivery duration bands with a supplied review boundary. No endpoint, failure, network or retry assessment.",
   input:DeliveryDurationDistributionInput,findings:DeliveryDurationDistributionFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const r=assessDeliveryDurationDistribution(input,now);if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);return r.envelope;},
  }),
  defineLocalTool({
   id:"pagerduty/escalation_resolver",name:TOOL_1,description:"Offline: compare supplied anonymous request and acknowledgment record observations. No actual handoff outcomes, identities, escalation routes or actions.",
   input:HandoffRecordEvidenceInput,findings:HandoffRecordEvidenceFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const r=assessHandoffRecordEvidence(input,now);if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);return r.envelope;},
  }),
  defineLocalTool({
   id:"supabase/storage_compliance_snapshot",name:TOOL_2,description:"Offline: reconcile supplied anonymous aggregate object counts and logical bytes. No compliance, integrity, billing, permissions or actual resources.",
   input:StorageVolumeReconciliationInput,findings:StorageVolumeReconciliationFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const r=assessStorageVolumeReconciliation(input,now);if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);return r.envelope;},
  }),
 ] as const;
}
