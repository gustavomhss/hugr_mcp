// Staged offline candidate; not in the production registry.
import { assessEntitlementCohortSnapshot,EntitlementCohortSnapshotInput,EntitlementCohortSnapshotFindings,ENTITLEMENT_COHORT_SNAPSHOT_TOOL } from "@hugr/stripe/entitlement-cohort-snapshot";
import { defineLocalTool,UnscoredSnapshotFailure } from "../registry.js";
export function createEntitlementCohortCandidate(now:()=>Date=()=>new Date()){
  return defineLocalTool({
    id:"stripe/entitlement_rollout_verifier",name:ENTITLEMENT_COHORT_SNAPSHOT_TOOL,
    description:"Offline: compare supplied disjoint aggregate counts of present, confirmed absent and unknown entitlement observations among expected recipients. No identity lookup, eligibility, access changes or provider access.",
    input:EntitlementCohortSnapshotInput,findings:EntitlementCohortSnapshotFindings,openWorld:false,unscoredEvidence:true,
    async run(input){
      const r=assessEntitlementCohortSnapshot(input,now);
      if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);
      return r.envelope;
    },
  });
}
