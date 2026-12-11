// Staged offline candidates only; no live provider imports.
import { assessWorkloadThroughput,WorkloadThroughputInput,WorkloadThroughputFindings,TOOL as TOOL_0 } from "@hugr/cloudflare/workload-throughput-snapshot";
import { assessPairedCountSeries,PairedCountSeriesInput,PairedCountSeriesFindings,TOOL as TOOL_1 } from "@hugr/aws-cloudwatch/paired-count-series-snapshot";
import { assessCheckDuration,CheckDurationInput,CheckDurationFindings,TOOL as TOOL_2 } from "@hugr/vercel/check-duration-snapshot";
import { defineLocalTool,UnscoredSnapshotFailure } from "../registry.js";
export function createThroughputSeriesDurationCandidates(now:()=>Date=()=>new Date()){
 return [
  defineLocalTool({
   id:"cloudflare/platform_incident_triage",name:TOOL_0,description:"Offline: compare supplied anonymous aggregate completed-work counts and elapsed durations against supplied reference targets. No capacity, incident or provider claim.",
   input:WorkloadThroughputInput,findings:WorkloadThroughputFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const r=assessWorkloadThroughput(input,now);if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);return r.envelope;},
  }),
  defineLocalTool({
   id:"aws-cloudwatch/get_metric_data",name:TOOL_1,description:"Offline: compare supplied aligned aggregate count series, preserving missing and signed differences. No queries, actual metrics or causal claims.",
   input:PairedCountSeriesInput,findings:PairedCountSeriesFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const r=assessPairedCountSeries(input,now);if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);return r.envelope;},
  }),
  defineLocalTool({
   id:"vercel/check_gated_promotion",name:TOOL_2,description:"Offline: compare supplied anonymous ordinary CI check execution intervals with supplied duration budgets. No check outcome, approval or action.",
   input:CheckDurationInput,findings:CheckDurationFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const r=assessCheckDuration(input,now);if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);return r.envelope;},
  }),
 ] as const;
}
