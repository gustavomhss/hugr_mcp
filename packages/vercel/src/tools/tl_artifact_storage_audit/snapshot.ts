import { z } from "zod";
import { observationId,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";

export const ARTIFACT_SNAPSHOT_TOOL="vercel_artifact_storage_snapshot";
const bytes=z.number().int().nonnegative().max(1_000_000_000_000);
const sample=z.strictObject({
  id:observationId,
  state:z.enum(["measured","not_found","unavailable","size_unknown"]),
  sizeBytes:bytes.nullable(),
  tag:observationId.nullable(),
});
export const ArtifactSnapshotInput=z.strictObject({
  scopeAlias:observationId,
  cacheStatus:z.enum(["enabled","disabled","unknown"]),
  largeThresholdBytes:bytes.min(1),
  samples:z.array(sample).min(1).max(50),
}).superRefine((s,ctx)=>{
  if(new Set(s.samples.map(r=>r.id)).size!==s.samples.length)ctx.addIssue({code:"custom",message:"Duplicate artifact alias"});
  for(const r of s.samples)if((r.state==="measured")!==(r.sizeBytes!==null))
    ctx.addIssue({code:"custom",message:"Only measured samples have a known size"});
});
const sumBytes=z.number().int().nonnegative().max(50_000_000_000_000);
export const ArtifactSnapshotFindings=z.strictObject({
  cacheStatus:ArtifactSnapshotInput.shape.cacheStatus,
  largeThresholdBytes:bytes.min(1),
  samples:z.array(sample.extend({overThreshold:z.boolean().nullable()})).max(50),
  counts:z.strictObject({selected:z.number().int().nonnegative(),measured:z.number().int().nonnegative(),large:z.number().int().nonnegative()}),
  observedTotalBytes:sumBytes.nullable(),observedMeanBytes:z.number().nonnegative().nullable(),
  largeSharePercent:z.number().min(0).max(100).nullable(),
  tagBreakdown:z.array(z.strictObject({
    tag:observationId.nullable(),measured:z.number().int().nonnegative(),observedBytes:sumBytes,
  })).max(50),
});
type Findings=z.infer<typeof ArtifactSnapshotFindings>;

/** Descriptive statistics of a bounded selected artifact sample. Not a cache
 * enumeration, billing estimate, or assertion about deduplicated physical storage.
 */
export function assessArtifactSnapshot(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
  const s=ArtifactSnapshotInput.parse(raw);
  const samples=s.samples.map(r=>({...r,overThreshold:r.sizeBytes===null?null:r.sizeBytes>s.largeThresholdBytes})).sort((a,b)=>compare(a.id,b.id));
  const selected=samples.length,measured=samples.filter(r=>r.state==="measured").length;
  const large=samples.filter(r=>r.overThreshold===true).length;
  const total=samples.reduce((sum,r)=>sum+(r.sizeBytes??0),0);
  const tags=new Map<string|null,{tag:string|null,measured:number,observedBytes:number}>();
  for(const r of samples){
    if(r.sizeBytes===null)continue;
    const group=tags.get(r.tag)??{tag:r.tag,measured:0,observedBytes:0};
    group.measured++;group.observedBytes+=r.sizeBytes;tags.set(r.tag,group);
  }
  const findings=ArtifactSnapshotFindings.parse({
    cacheStatus:s.cacheStatus,largeThresholdBytes:s.largeThresholdBytes,samples,counts:{selected,measured,large},
    observedTotalBytes:measured?total:null,observedMeanBytes:measured?Math.round(total/measured*100)/100:null,
    largeSharePercent:measured?pct(large,measured):null,
    tagBreakdown:[...tags.values()].sort((a,b)=>compare(a.tag??"",b.tag??"")),
  });
  if(findings.largeSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
  const missing=selected-measured;
  const affected=samples.filter(r=>r.overThreshold===true).map(r=>r.id);
  return snapshotReport({
    tool:ARTIFACT_SNAPSHOT_TOOL,scope:{scope:s.scopeAlias,source:"operator-supplied artifact sample"},
    decision:{verdict:missing?"partial_sample":large?"large_artifacts_observed":"no_large_artifacts_observed",
      headline:large+" / "+measured+" measured artifacts exceed the supplied byte threshold.",
      score:findings.largeSharePercent,score_semantics:"Large / measured selected artifacts (%); not total storage or cost.",
      confidence:measured/selected,counts:findings.counts,
      rationale:["Only measured sizes are summed. Coverage is measured / selected, not probability. Cache status does not establish billed storage."]},
    sources:[{source:"supplied_artifact_sample",status:missing?"degraded":"ok",records:selected}],
    degraded:missing?[{source:"supplied_artifact_sample",code:"partial_data",reason:"Some selected artifact sizes were not measured.",impact:"Totals describe only measured observations.",confidence_penalty:missing/selected}]:[],
    affected,impact:"Selected measured bytes only; physical storage, retention and charges are unknown.",
    skillPath:"packages/vercel/src/tools/tl_artifact_storage_audit/MIGRATION.md",
    rules:["No cache access or artifact content retrieval.","Do not extrapolate sample totals or infer charges.","Use unique non-sensitive aliases and integer bytes."],
    findings,nextAction:large?{action:"Review the measured large-artifact sample with the build owner.",why:"Observed size alone does not determine the cost or benefit of retention."}:undefined,
  },now);
}
