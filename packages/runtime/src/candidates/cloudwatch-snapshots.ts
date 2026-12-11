// Reviewed offline metric implementations. No provider clients or credential imports.
import { assessMetricStatisticsSnapshot,MetricStatisticsSnapshotInput,MetricStatisticsSnapshotFindings,STATISTICS_SNAPSHOT_TOOL } from "@hugr/aws-cloudwatch/metric-statistics-snapshot";
import { assessMetricDeviationSnapshot,MetricDeviationSnapshotInput,MetricDeviationSnapshotFindings,DEVIATION_SNAPSHOT_TOOL } from "@hugr/aws-cloudwatch/metric-deviation-snapshot";
import { defineLocalTool,UnscoredSnapshotFailure } from "../registry.js";
export function createCloudWatchSnapshotCandidates(now:()=>Date=()=>new Date()){
  return [
    defineLocalTool({
      id:"aws-cloudwatch/get_metric_statistics",name:STATISTICS_SNAPSHOT_TOOL,
      description:"Offline: recombine supplied equal-duration aggregate buckets with sample-weighted mean and observed extrema; explicit missing slots.",
      input:MetricStatisticsSnapshotInput,findings:MetricStatisticsSnapshotFindings,openWorld:false,unscoredEvidence:true,
      async run(input){
        const r=assessMetricStatisticsSnapshot(input,now);
        if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);
        return r.envelope;
      },
    }),
    defineLocalTool({
      id:"aws-cloudwatch/metric_anomaly_check",name:DEVIATION_SNAPSHOT_TOOL,
      description:"Offline: compare supplied comparable bucket statistics against a historical deviation band. No provider calls, prediction, or causal claim.",
      input:MetricDeviationSnapshotInput,findings:MetricDeviationSnapshotFindings,openWorld:false,unscoredEvidence:true,
      async run(input){
        const r=assessMetricDeviationSnapshot(input,now);
        if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);
        return r.envelope;
      },
    }),
  ] as const;
}
