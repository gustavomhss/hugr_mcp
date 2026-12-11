// Staged offline candidates only; no live provider imports.
import { assessGroupingObservation,GroupingObservationInput,GroupingObservationFindings,TOOL as TOOL_0 } from "@hugr/pagerduty/grouping-observation-snapshot";
import { assessProjectedConnectionBudget,ProjectedConnectionBudgetInput,ProjectedConnectionBudgetFindings,TOOL as TOOL_1 } from "@hugr/supabase/projected-connection-budget-snapshot";
import { assessReleaseFlagComparison,ReleaseFlagComparisonInput,ReleaseFlagComparisonFindings,TOOL as TOOL_2 } from "@hugr/vercel/release-flag-comparison-snapshot";
import { defineLocalTool,UnscoredSnapshotFailure } from "../registry.js";
export function createGroupingPoolReleaseCandidates(now:()=>Date=()=>new Date()){
 return [
  defineLocalTool({
   id:"pagerduty/alert_grouping_diagnosis",name:TOOL_0,description:"Offline: compare supplied aggregate alert and nonempty group counts; no alert noise, grouping strategy or tuning claim.",
   input:GroupingObservationInput,findings:GroupingObservationFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const r=assessGroupingObservation(input,now);if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);return r.envelope;},
  }),
  defineLocalTool({
   id:"supabase/replica_scale_readiness",name:TOOL_1,description:"Offline: compare supplied counts and hypothetical additional connections against supplied matching budgets. No actual capacity or scaling readiness claim.",
   input:ProjectedConnectionBudgetInput,findings:ProjectedConnectionBudgetFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const r=assessProjectedConnectionBudget(input,now);if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);return r.envelope;},
  }),
  defineLocalTool({
   id:"vercel/feature_flag_deployment_state",name:TOOL_2,description:"Offline: compare supplied anonymous ordinary release flag pairs, preserving confirmed absence and unknown states. No security evaluation or rollout action.",
   input:ReleaseFlagComparisonInput,findings:ReleaseFlagComparisonFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const r=assessReleaseFlagComparison(input,now);if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);return r.envelope;},
  }),
 ] as const;
}
