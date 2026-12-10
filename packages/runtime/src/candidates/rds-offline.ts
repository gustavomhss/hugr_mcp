// Reviewed offline implementation. The unqualified live RDS adapter remains separate.
import { assessRdsReviewSnapshot,RdsSnapshotInput,RdsSnapshotFindings,RDS_SNAPSHOT_TOOL } from "@hugr/aws-rds/cost-review/snapshot";
import { defineLocalTool,LocalToolFailure } from "../registry.js";
export function createRdsOfflineCandidate(now:()=>Date=()=>new Date()){
  return defineLocalTool({
    id:"aws-rds/db_cost_optimizer",name:RDS_SNAPSHOT_TOOL,
    description:"Offline: review supplied selected RDS configuration metadata and optional reservation observations. No billing, savings estimate, resource lookup or changes.",
    input:RdsSnapshotInput,findings:RdsSnapshotFindings,openWorld:false,
    async run(input){
      const r=assessRdsReviewSnapshot(input,now);
      if(r.kind==="not_scored")throw new LocalToolFailure("insufficient_evidence");
      return r.envelope;
    },
  });
}
