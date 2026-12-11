// Reviewed bounded offline analysis only; no live provider imports.
import { assessLatencySnapshot,LatencySnapshotInput,LatencySnapshotFindings,LATENCY_SNAPSHOT_TOOL } from "@hugr/sentry/latency-quantile-snapshot";
import { assessDeploymentOutcomeSnapshot,DeploymentOutcomeSnapshotInput,DeploymentOutcomeSnapshotFindings,DEPLOYMENT_OUTCOME_SNAPSHOT_TOOL } from "@hugr/vercel/deployment-outcome-snapshot";
import { assessStorageHeadroomSnapshot,StorageHeadroomSnapshotInput,StorageHeadroomSnapshotFindings,STORAGE_HEADROOM_SNAPSHOT_TOOL } from "@hugr/aws-rds/storage-headroom-snapshot";
import { defineLocalTool,UnscoredSnapshotFailure } from "../registry.js";
export function createLatencyDeploymentStorageCandidates(now:()=>Date=()=>new Date()){
  return [
    defineLocalTool({
      id:"sentry/latency_spike_investigation",name:LATENCY_SNAPSHOT_TOOL,
      description:"Offline: compare supplied comparable latency quantile pairs and sample counts. No query execution, statistical significance or cause inference.",
      input:LatencySnapshotInput,findings:LatencySnapshotFindings,openWorld:false,unscoredEvidence:true,
      async run(input){
        const r=assessLatencySnapshot(input,now);
        if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);
        return r.envelope;
      },
    }),
    defineLocalTool({
      id:"vercel/deployment_failure_triage",name:DEPLOYMENT_OUTCOME_SNAPSHOT_TOOL,
      description:"Offline: summarize supplied selected deployment attempt outcomes and target groups. No runtime-health, rollback or cause claim.",
      input:DeploymentOutcomeSnapshotInput,findings:DeploymentOutcomeSnapshotFindings,openWorld:false,unscoredEvidence:true,
      async run(input){
        const r=assessDeploymentOutcomeSnapshot(input,now);
        if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);
        return r.envelope;
      },
    }),
    defineLocalTool({
      id:"aws-rds/db_instance_health",name:STORAGE_HEADROOM_SNAPSHOT_TOOL,
      description:"Offline: compare supplied matching usable storage capacity and free-space observations. No resource lookup, growth forecast or sizing recommendation.",
      input:StorageHeadroomSnapshotInput,findings:StorageHeadroomSnapshotFindings,openWorld:false,unscoredEvidence:true,
      async run(input){
        const r=assessStorageHeadroomSnapshot(input,now);
        if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);
        return r.envelope;
      },
    }),
  ] as const;
}
