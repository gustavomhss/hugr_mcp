// Reviewed offline implementation. The unqualified live RDS adapter remains separate.
import { assessRdsReviewSnapshot,RdsSnapshotInput,RdsSnapshotFindings,RDS_SNAPSHOT_TOOL } from "@hugr/aws-rds/cost-review/snapshot";
import { defineLocalTool,UnscoredSnapshotFailure } from "../registry.js";
export function createRdsOfflineCandidate(now:()=>Date=()=>new Date()){
  return defineLocalTool({
    id:"aws-rds/db_cost_optimizer",name:RDS_SNAPSHOT_TOOL,
    description:"Offline: review supplied selected RDS configuration metadata and optional reservation observations. No billing, savings estimate, resource lookup or changes.",
    input:RdsSnapshotInput,findings:RdsSnapshotFindings,openWorld:false,unscoredEvidence:true,
    async run(input){
      const r=assessRdsReviewSnapshot(input,now);
      if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);
      return r.envelope;
    },
  });
}
