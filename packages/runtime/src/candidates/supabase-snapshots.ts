// Explicit offline analysis only. No live provider clients or discovery.
import { assessProjectChargeSnapshot,ProjectChargeSnapshotInput,ProjectChargeSnapshotFindings,PROJECT_CHARGE_SNAPSHOT_TOOL } from "@hugr/supabase/project-charge-snapshot";
import { assessConnectionUtilizationSnapshot,ConnectionUtilizationSnapshotInput,ConnectionUtilizationSnapshotFindings,CONNECTION_UTILIZATION_SNAPSHOT_TOOL } from "@hugr/supabase/connection-utilization-snapshot";
import { defineLocalTool,LocalToolFailure } from "../registry.js";
export function createSupabaseSnapshotCandidates(now:()=>Date=()=>new Date()){
  return [
    defineLocalTool({
      id:"supabase/fleet_cost_audit",name:PROJECT_CHARGE_SNAPSHOT_TOOL,
      description:"Offline: compare supplied normalized nonnegative gross charges against matching budgets. No billing lookup, savings or resource changes.",
      input:ProjectChargeSnapshotInput,findings:ProjectChargeSnapshotFindings,openWorld:false,
      async run(input){
        const r=assessProjectChargeSnapshot(input,now);
        if(r.kind==="not_scored")throw new LocalToolFailure("insufficient_evidence");
        return r.envelope;
      },
    }),
    defineLocalTool({
      id:"supabase/connection_pool_diagnostics",name:CONNECTION_UTILIZATION_SNAPSHOT_TOOL,
      description:"Offline: calculate utilization from supplied normalized count/capacity pairs and an explicit review threshold. No network access or causal diagnosis.",
      input:ConnectionUtilizationSnapshotInput,findings:ConnectionUtilizationSnapshotFindings,openWorld:false,
      async run(input){
        const r=assessConnectionUtilizationSnapshot(input,now);
        if(r.kind==="not_scored")throw new LocalToolFailure("insufficient_evidence");
        return r.envelope;
      },
    }),
  ] as const;
}
