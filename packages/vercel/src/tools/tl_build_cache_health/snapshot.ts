import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";

export const BUILD_SNAPSHOT_TOOL="vercel_build_duration_snapshot";
const MAX_DURATION_MS=7*24*60*60*1000;
const duration=z.number().int().min(1).max(MAX_DURATION_MS);
const build=z.strictObject({
  id:observationId,completedAt:epochSeconds,
  outcome:z.enum(["success","failed","cancelled","unknown"]),
  durationMs:duration.nullable(),
});
const cacheStatus=z.enum(["enabled","disabled","unknown"]);
export const BuildSnapshotInput=z.strictObject({
  projectAlias:observationId,
  comparisonKey:observationId,
  current:build,
  baseline:z.array(build).max(30),
  thresholdPercent:z.number().int().min(101).max(1000),
  cacheStatus,
}).superRefine((s,ctx)=>{
  const ids=[s.current.id,...s.baseline.map(r=>r.id)];
  if(new Set(ids).size!==ids.length)ctx.addIssue({code:"custom",message:"Duplicate build observation"});
  if(s.baseline.some(r=>r.completedAt>=s.current.completedAt))ctx.addIssue({code:"custom",message:"Baseline builds must precede the current completion"});
});
export const BuildSnapshotFindings=z.strictObject({
  comparisonKey:observationId,current:build,baseline:z.array(build).max(30),
  thresholdPercent:z.number().int().min(101).max(1000),cacheStatus,
  counts:z.strictObject({
    selectedBaseline:z.number().int().nonnegative(),
    assessableBaseline:z.number().int().nonnegative(),
    fasterBaseline:z.number().int().nonnegative().nullable(),
  }),
  medianMs:z.number().positive().nullable(),
  currentToMedianRatio:z.number().positive().nullable(),
  thresholdExceeded:z.boolean().nullable(),
  baselineFasterPercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof BuildSnapshotFindings>;
const comparable=(r:z.infer<typeof build>):r is z.infer<typeof build>&{durationMs:number}=>r.outcome==="success"&&r.durationMs!==null;
const median=(values:number[])=>{
  const v=[...values].sort((a,b)=>a-b),middle=Math.floor(v.length/2);
  return v.length%2?v[middle]!:(v[middle-1]!+v[middle]!)/2;
};
/** A bounded comparison of supplied comparable successful builds, not a
 * measurement of cache hit rate, cause, or historical regression onset.
 */
export function assessBuildSnapshot(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
  const s=BuildSnapshotInput.parse(raw);
  const baseline=[...s.baseline].sort((a,b)=>a.completedAt-b.completedAt||compare(a.id,b.id));
  const assessable=baseline.filter(comparable);
  const selectedBaseline=baseline.length,assessableBaseline=assessable.length;
  const ready=comparable(s.current)&&assessableBaseline>=3;
  const medianMs=assessableBaseline>=3?median(assessable.map(r=>r.durationMs)):null;
  const currentMs=comparable(s.current)?s.current.durationMs:null;
  const fasterBaseline=ready?assessable.filter(r=>r.durationMs<currentMs!).length:null;
  const thresholdExceeded=ready?currentMs!*100>medianMs!*s.thresholdPercent:null;
  const findings=BuildSnapshotFindings.parse({
    comparisonKey:s.comparisonKey,current:s.current,baseline,thresholdPercent:s.thresholdPercent,cacheStatus:s.cacheStatus,
    counts:{selectedBaseline,assessableBaseline,fasterBaseline},
    medianMs,currentToMedianRatio:ready?currentMs!/medianMs!:null,
    thresholdExceeded,baselineFasterPercent:fasterBaseline===null?null:pct(fasterBaseline,assessableBaseline),
  });
  if(findings.baselineFasterPercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
  const missing=selectedBaseline-assessableBaseline;
  const coverage=(assessableBaseline+1)/(selectedBaseline+1);
  return snapshotReport({
    tool:BUILD_SNAPSHOT_TOOL,scope:{project:s.projectAlias,source:"operator-supplied comparable build observations"},
    decision:{verdict:thresholdExceeded?"duration_threshold_exceeded":"duration_threshold_not_exceeded",
      headline:"Current successful build "+currentMs+" ms; baseline median "+medianMs+" ms ("+assessableBaseline+" eligible builds).",
      score:findings.baselineFasterPercent,score_semantics:"Percent of assessable baseline builds strictly faster than the current build; higher is slower.",
      confidence:coverage,counts:{selected:selectedBaseline+1,assessable:assessableBaseline+1,selectedBaseline,assessableBaseline,fasterBaseline:fasterBaseline!},
      rationale:["Threshold uses the median of supplied earlier successful builds. Coverage is assessable / selected, not probability. Cache status does not establish causation."]},
    sources:[{source:"supplied_builds",status:missing?"degraded":"ok",records:selectedBaseline+1}],
    degraded:missing?[{source:"supplied_builds",code:"partial_data",reason:"Some baseline observations are unsuccessful or lack positive durations.",impact:"Excluded from median and comparison denominator.",confidence_penalty:1-coverage}]:[],
    affected:thresholdExceeded?[s.current.id]:[],impact:"Observed duration comparison only; cache contribution and financial impact are unknown.",
    skillPath:"packages/vercel/src/tools/tl_build_cache_health/MIGRATION.md",
    rules:["Compare the same workload and measurement basis.","Do not infer cache hit rate, regression cause, or onset from durations.","No deployment or cache changes."],
    findings,nextAction:thresholdExceeded?{action:"Compare build stages and workload changes using the supplied build evidence.",why:"Duration alone does not identify the source of a slowdown."}:undefined,
  },now);
}
