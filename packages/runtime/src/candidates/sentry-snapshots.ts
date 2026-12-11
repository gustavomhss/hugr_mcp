// Reviewed offline implementations; no live provider access.
import { assessPredeploySnapshot,PredeploySnapshotInput,PredeploySnapshotFindings,BASELINE_SNAPSHOT_TOOL } from "@hugr/sentry/predeploy-issue-snapshot";
import { assessBacklogSnapshot,BacklogSnapshotInput,BacklogSnapshotFindings,BACKLOG_SNAPSHOT_TOOL } from "@hugr/sentry/backlog-review-snapshot";
import { defineLocalTool,UnscoredSnapshotFailure } from "../registry.js";
export function createSentrySnapshotCandidates(now:()=>Date=()=>new Date()){
  return [
    defineLocalTool({
      id:"sentry/pre_deploy_baseline_snapshot",name:BASELINE_SNAPSHOT_TOOL,
      description:"Offline: summarize supplied distinct unresolved issue counts for selected project aliases and a review threshold. Not deployment approval.",
      input:PredeploySnapshotInput,findings:PredeploySnapshotFindings,openWorld:false,unscoredEvidence:true,
      async run(input){
        const r=assessPredeploySnapshot(input,now);
        if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);
        return r.envelope;
      },
    }),
    defineLocalTool({
      id:"sentry/error_backlog_overview",name:BACKLOG_SNAPSHOT_TOOL,
      description:"Offline: review supplied normalized unresolved high/medium issue aliases for staleness and missing ownership. No issue text or account lookup.",
      input:BacklogSnapshotInput,findings:BacklogSnapshotFindings,openWorld:false,unscoredEvidence:true,
      async run(input){
        const r=assessBacklogSnapshot(input,now);
        if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);
        return r.envelope;
      },
    }),
  ] as const;
}
