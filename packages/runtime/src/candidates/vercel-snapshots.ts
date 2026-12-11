// Reviewed offline implementations: supplied build and artifact observations only.
import { assessBuildSnapshot,BuildSnapshotInput,BuildSnapshotFindings,BUILD_SNAPSHOT_TOOL } from "@hugr/vercel/build-duration-snapshot";
import { assessArtifactSnapshot,ArtifactSnapshotInput,ArtifactSnapshotFindings,ARTIFACT_SNAPSHOT_TOOL } from "@hugr/vercel/artifact-storage-snapshot";
import { defineLocalTool,UnscoredSnapshotFailure } from "../registry.js";
export function createVercelSnapshotCandidates(now:()=>Date=()=>new Date()){
  return [
    defineLocalTool({
      id:"vercel/build_cache_health",name:BUILD_SNAPSHOT_TOOL,
      description:"Offline: compare one supplied successful build with the median of comparable earlier builds. No cache-hit or causal claim.",
      input:BuildSnapshotInput,findings:BuildSnapshotFindings,openWorld:false,unscoredEvidence:true,
      async run(input){
        const result=assessBuildSnapshot(input,now);
        if(result.kind==="not_scored")throw new UnscoredSnapshotFailure(result.findings);
        return result.envelope;
      },
    }),
    defineLocalTool({
      id:"vercel/artifact_storage_audit",name:ARTIFACT_SNAPSHOT_TOOL,
      description:"Offline: summarize measured sizes of selected unique artifact aliases. No cache retrieval, billing estimate or mutation.",
      input:ArtifactSnapshotInput,findings:ArtifactSnapshotFindings,openWorld:false,unscoredEvidence:true,
      async run(input){
        const result=assessArtifactSnapshot(input,now);
        if(result.kind==="not_scored")throw new UnscoredSnapshotFailure(result.findings);
        return result.envelope;
      },
    }),
  ] as const;
}
