// Pure interval arithmetic on supplied anonymous historical software observations.
import { z } from "zod";
import { observationId,epochSeconds,pct,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const TOOL="cf_interruption_interval_union_snapshot";
const seconds=z.number().int().min(0).max(2_678_400);
const interval=z.strictObject({startOffsetSeconds:seconds,endOffsetSeconds:seconds});
type Interval=z.infer<typeof interval>;
const ordered=(items:readonly Interval[])=>[...items].sort((a,b)=>a.startOffsetSeconds-b.startOffsetSeconds||a.endOffsetSeconds-b.endOffsetSeconds);
function union(items:readonly Interval[]):Interval[]{
 const result:Interval[]=[];
 for(const r of ordered(items)){
  const last=result[result.length-1];
  if(last&&r.startOffsetSeconds<=last.endOffsetSeconds)last.endOffsetSeconds=Math.max(last.endOffsetSeconds,r.endOffsetSeconds);
  else result.push({...r});
 }
 return result;
}
const length=(items:readonly Interval[])=>items.reduce((v,r)=>v+r.endOffsetSeconds-r.startOffsetSeconds,0);
export const InterruptionIntervalUnionInput=z.strictObject({
 scopeAlias:observationId,capturedAt:epochSeconds,windowSeconds:seconds.min(1),selectionState:z.enum(["complete","partial"]),basis:z.literal("supplied_same_software_observation_window"),
 coverageIntervals:z.array(interval).max(24),interruptionIntervals:z.array(interval).max(24),
}).superRefine((s,ctx)=>{
 const valid=[...s.coverageIntervals,...s.interruptionIntervals].every(r=>r.startOffsetSeconds<r.endOffsetSeconds&&r.endOffsetSeconds<=s.windowSeconds);
 if(!valid){ctx.addIssue({code:"custom",message:"Invalid half-open interval within supplied window"});return;}
 const coverage=union(s.coverageIntervals);
 if(s.interruptionIntervals.some(r=>!coverage.some(c=>c.startOffsetSeconds<=r.startOffsetSeconds&&c.endOffsetSeconds>=r.endOffsetSeconds)))ctx.addIssue({code:"custom",message:"Interruption observation must be contained in supplied observation coverage"});
});
export const InterruptionIntervalUnionFindings=z.strictObject({
 basis:InterruptionIntervalUnionInput.shape.basis,selectionState:InterruptionIntervalUnionInput.shape.selectionState,
 windowSeconds:seconds.min(1),coverageIntervals:z.array(interval).max(24),interruptionIntervals:z.array(interval).max(24),
 mergedCoverage:z.array(interval).max(24),mergedInterruptions:z.array(interval).max(24),
 counts:z.strictObject({coverageInputIntervals:z.number().int().min(0).max(24),interruptionInputIntervals:z.number().int().min(0).max(24),mergedCoverageIntervals:z.number().int().min(0).max(24),mergedInterruptionIntervals:z.number().int().min(0).max(24)}),
 durations:z.strictObject({coveredSeconds:seconds,uncoveredSeconds:seconds,observedInterruptionSeconds:seconds,coveredWithoutSuppliedInterruptionSeconds:seconds}),
 observedInterruptionSharePercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof InterruptionIntervalUnionFindings>;
export function assessInterruptionIntervalUnion(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
 const s=InterruptionIntervalUnionInput.parse(raw);
 const coverageIntervals=ordered(s.coverageIntervals),interruptionIntervals=ordered(s.interruptionIntervals);
 const mergedCoverage=union(coverageIntervals),mergedInterruptions=union(interruptionIntervals);
 const coveredSeconds=length(mergedCoverage),observedInterruptionSeconds=length(mergedInterruptions);
 const counts={coverageInputIntervals:coverageIntervals.length,interruptionInputIntervals:interruptionIntervals.length,mergedCoverageIntervals:mergedCoverage.length,mergedInterruptionIntervals:mergedInterruptions.length};
 const durations={coveredSeconds,uncoveredSeconds:s.windowSeconds-coveredSeconds,observedInterruptionSeconds,coveredWithoutSuppliedInterruptionSeconds:coveredSeconds-observedInterruptionSeconds};
 const findings=InterruptionIntervalUnionFindings.parse({basis:s.basis,selectionState:s.selectionState,windowSeconds:s.windowSeconds,coverageIntervals,interruptionIntervals,mergedCoverage,mergedInterruptions,counts,durations,observedInterruptionSharePercent:coveredSeconds?pct(observedInterruptionSeconds,coveredSeconds):null});
 if(findings.observedInterruptionSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
 const coverage=coveredSeconds/s.windowSeconds,partial=s.selectionState!=="complete"||durations.uncoveredSeconds>0;
 return snapshotReport({
 tool:TOOL,scope:{scope:s.scopeAlias,captured_at:s.capturedAt,source:"supplied anonymous relative software observation intervals"},
 decision:{verdict:partial?"partial_interruption_interval_observations":"observed_interruption_interval_union",headline:observedInterruptionSeconds+" / "+coveredSeconds+" supplied covered seconds belong to the union of supplied interruption intervals.",score:findings.observedInterruptionSharePercent,score_semantics:"Union length of supplied interruption intervals / union length of supplied coverage intervals (%); not actual availability, downtime certification or root cause.",confidence:coverage,counts,rationale:["Merge overlapping and adjacent half-open intervals before counting their lengths. Interruption observations must lie inside supplied coverage; uncovered time is not classified."]},
 sources:[{source:"supplied_observation_intervals",status:partial?"degraded":"ok",records:coverageIntervals.length+interruptionIntervals.length}],
 degraded:partial?[{source:"supplied_observation_intervals",code:"partial_data",reason:"Incomplete selection or uncovered supplied window.",impact:"No inference outside supplied observations.",confidence_penalty:1-coverage}]:[],
 affected:[],impact:"Descriptive interval arithmetic only; no actual resource, availability, incident attribution, traffic, topology or operational action.",
 skillPath:"packages/cloudflare/src/tools/tl_incident_triage/MIGRATION.md",rules:["Use anonymous relative second offsets within one operator-attested historical software observation window.","Half-open intervals avoid boundary double counting. Covered time without a supplied interruption is not proof of healthy service.","No actual incident timestamps, endpoints, zone or resource identifiers, topology, raw logs, provider access or changes."],findings,
 },now);
}
