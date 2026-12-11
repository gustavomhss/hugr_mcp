// Reviewed offline implementations; no live provider access.
import { assessFieldSnapshot,FieldSnapshotInput,FieldSnapshotFindings,FIELD_SNAPSHOT_TOOL } from "@hugr/pagerduty/required-field-presence-snapshot";
import { assessRecoverySnapshot,RecoverySnapshotInput,RecoverySnapshotFindings,RECOVERY_SNAPSHOT_TOOL } from "@hugr/pagerduty/service-recovery-snapshot";
import { defineLocalTool,UnscoredSnapshotFailure } from "../registry.js";
export function createPagerDutySnapshotCandidates(now:()=>Date=()=>new Date()){
  return [
    defineLocalTool({
      id:"pagerduty/required_field_audit",name:FIELD_SNAPSHOT_TOOL,
      description:"Offline: review supplied service-field presence states. No field values, live account access, or compliance claim.",
      input:FieldSnapshotInput,findings:FieldSnapshotFindings,openWorld:false,unscoredEvidence:true,
      async run(input){
        const r=assessFieldSnapshot(input,now);
        if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);
        return r.envelope;
      },
    }),
    defineLocalTool({
      id:"pagerduty/incident_health_snapshot",name:RECOVERY_SNAPSHOT_TOOL,
      description:"Offline: compare supplied before and after service status observations. No topology, incident cause, or all-clear claim.",
      input:RecoverySnapshotInput,findings:RecoverySnapshotFindings,openWorld:false,unscoredEvidence:true,
      async run(input){
        const r=assessRecoverySnapshot(input,now);
        if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);
        return r.envelope;
      },
    }),
  ] as const;
}
