// Descriptive byte-size comparison of supplied repeated build observations.
import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const TOOL="supabase_build_repeat_size_snapshot";
const bytes=z.number().int().min(0).max(100_000_000_000_000);
const n=z.number().int().min(0).max(24);
const observation=z.strictObject({state:z.enum(["complete","partial","unavailable"]),bytes:bytes.nullable()}).superRefine((v,ctx)=>{
 if((v.state==="complete"&&v.bytes===null)||(v.state==="unavailable"&&v.bytes!==null))ctx.addIssue({code:"custom",message:"Inconsistent build output observation"});
});
const row=z.strictObject({alias:observationId,first:observation,repeat:observation});
export const BuildRepeatSizeInput=z.strictObject({
 scopeAlias:observationId,comparisonKey:observationId,capturedAt:epochSeconds,selectionState:z.enum(["complete","partial"]),
 basis:z.literal("supplied_matching_build_input_and_artifact_size_basis"),toleranceBytes:bytes,rows:z.array(row).min(1).max(24),
}).superRefine((s,ctx)=>{
 if(new Set(s.rows.map(r=>r.alias)).size!==s.rows.length)ctx.addIssue({code:"custom",message:"Duplicate observation alias"});
});
export const BuildRepeatSizeFindings=z.strictObject({
 comparisonKey:observationId,basis:BuildRepeatSizeInput.shape.basis,selectionState:BuildRepeatSizeInput.shape.selectionState,toleranceBytes:bytes,
 rows:z.array(row.extend({differenceBytes:z.number().int().min(-100_000_000_000_000).max(100_000_000_000_000).nullable(),absoluteDifferenceBytes:bytes.nullable(),check:z.enum(["equal_size","within_tolerance","above_tolerance","incomplete"])})).max(24),
 counts:z.strictObject({selected:n,comparable:n,equalSize:n,withinTolerance:n,aboveTolerance:n,incomplete:n,repeatLarger:n,repeatSmaller:n}),
 aboveToleranceSharePercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof BuildRepeatSizeFindings>;
export function assessBuildRepeatSize(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
 const s=BuildRepeatSizeInput.parse(raw);
 const rows=s.rows.map(r=>{
  if(r.first.state!=="complete"||r.repeat.state!=="complete"||r.first.bytes===null||r.repeat.bytes===null)return {...r,differenceBytes:null,absoluteDifferenceBytes:null,check:"incomplete" as const};
  const differenceBytes=r.repeat.bytes-r.first.bytes,absoluteDifferenceBytes=Math.abs(differenceBytes);
  return {...r,differenceBytes,absoluteDifferenceBytes,check:differenceBytes===0?"equal_size" as const:absoluteDifferenceBytes>s.toleranceBytes?"above_tolerance" as const:"within_tolerance" as const};
 }).sort((a,b)=>compare(a.alias,b.alias));
 const equalSize=rows.filter(r=>r.check==="equal_size").length,withinTolerance=rows.filter(r=>r.check==="within_tolerance").length,aboveTolerance=rows.filter(r=>r.check==="above_tolerance").length;
 const comparable=equalSize+withinTolerance+aboveTolerance;
 const counts={selected:rows.length,comparable,equalSize,withinTolerance,aboveTolerance,incomplete:rows.length-comparable,repeatLarger:rows.filter(r=>r.differenceBytes!==null&&r.differenceBytes>0).length,repeatSmaller:rows.filter(r=>r.differenceBytes!==null&&r.differenceBytes<0).length};
 const findings=BuildRepeatSizeFindings.parse({comparisonKey:s.comparisonKey,basis:s.basis,selectionState:s.selectionState,toleranceBytes:s.toleranceBytes,rows,counts,aboveToleranceSharePercent:comparable?pct(aboveTolerance,comparable):null});
 if(findings.aboveToleranceSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
 const coverage=comparable/counts.selected,partial=s.selectionState!=="complete"||counts.incomplete>0;
 return snapshotReport({
 tool:TOOL,scope:{scope:s.scopeAlias,captured_at:s.capturedAt,source:"supplied anonymous repeated-build byte-size observations"},
 decision:{verdict:partial?"partial_build_size_comparison":"observed_build_size_comparison",headline:aboveTolerance+" / "+comparable+" comparable supplied build pairs exceed the supplied absolute byte-size tolerance.",score:findings.aboveToleranceSharePercent,score_semantics:"Pairs exceeding supplied size tolerance / comparable supplied pairs (%); not a reproducibility, integrity or deployment-readiness score.",confidence:coverage,counts,rationale:["Compare complete size observations on the same operator-attested input and artifact basis. The boundary is inclusive for within-tolerance observations; identical lengths do not prove identical bytes."]},
 sources:[{source:"supplied_build_size_pairs",status:partial?"degraded":"ok",records:rows.length}],
 degraded:partial?[{source:"supplied_build_size_pairs",code:"partial_data",reason:"Incomplete selection or build size observations.",impact:"No size inference for incomplete pairs.",confidence_penalty:1-coverage}]:[],
 affected:[],impact:"Descriptive byte-size comparison only; no content identity, build correctness, reproducibility, security or deployment approval claim.",
 skillPath:"packages/supabase/src/tools/tl_edge_deploy_readiness/MIGRATION.md",rules:["Supply anonymous repeated observations using the same operator-attested build inputs and artifact-size definition.","Zero is a measured size; null is unknown. Equal size does not establish byte-level equality.","No actual project or function identifiers, source, artifact content, secrets, provider access, configuration or changes."],findings,
 },now);
}
