// Offline-only allocation analysis. No AWS SDK or live provider imports.
import { assessCapacitySnapshot,CapacitySnapshotInput,CapacitySnapshotFindings,CAPACITY_SNAPSHOT_TOOL } from "@hugr/aws-lambda/reserved-capacity-snapshot";
import { assessProvisionSnapshot,ProvisionSnapshotInput,ProvisionSnapshotFindings,PROVISION_SNAPSHOT_TOOL } from "@hugr/aws-lambda/provisioned-allocation-snapshot";
import { defineLocalTool,UnscoredSnapshotFailure } from "../registry.js";
export function createLambdaSnapshotCandidates(now:()=>Date=()=>new Date()){
  return [
    defineLocalTool({
      id:"aws-lambda/concurrency_capacity_planner",name:CAPACITY_SNAPSHOT_TOOL,
      description:"Offline: reconcile an explicitly attested reserved-only allocation partition and distinguish unknown, unconfigured, and zero states. Not live available capacity.",
      input:CapacitySnapshotInput,findings:CapacitySnapshotFindings,openWorld:false,unscoredEvidence:true,
      async run(input){
        const r=assessCapacitySnapshot(input,now);
        if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);
        return r.envelope;
      },
    }),
    defineLocalTool({
      id:"aws-lambda/function_health_snapshot",name:PROVISION_SNAPSHOT_TOOL,
      description:"Offline: compare supplied requested and allocated provisioned units and lifecycle observations. No runtime-health or latency prediction.",
      input:ProvisionSnapshotInput,findings:ProvisionSnapshotFindings,openWorld:false,unscoredEvidence:true,
      async run(input){
        const r=assessProvisionSnapshot(input,now);
        if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);
        return r.envelope;
      },
    }),
  ] as const;
}
