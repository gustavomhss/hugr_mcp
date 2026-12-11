// Offline descriptive arithmetic on supplied ordinary metric evaluation observations.
import { z } from "zod";
import { observationId,epochSeconds,pct,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const TOOL="aws_cloudwatch_evaluation_sequence_snapshot";
const n=z.number().int().min(0).max(24);
const state=z.enum(["within_reference","outside_reference","unknown"]);
const row=z.strictObject({start:epochSeconds,state});
export const EvaluationSequenceInput=z.strictObject({
 scopeAlias:observationId,windowStart:epochSeconds,windowEnd:epochSeconds,periodSeconds:z.number().int().min(1).max(86400),selectionState:z.enum(["complete","partial"]),basis:z.literal("supplied_matching_ordinary_evaluation_slots"),rows:z.array(row).min(1).max(24),
}).superRefine((s,ctx)=>{
 if(s.windowEnd-s.windowStart!==s.periodSeconds*s.rows.length)ctx.addIssue({code:"custom",message:"Window must contain exactly the declared slots"});
 const starts=s.rows.map(r=>r.start).sort((a,b)=>a-b);
 if(starts.some((t,i)=>t!==s.windowStart+i*s.periodSeconds))ctx.addIssue({code:"custom",message:"Duplicate, missing or misaligned slot"});
});
export const EvaluationSequenceFindings=z.strictObject({
 basis:EvaluationSequenceInput.shape.basis,selectionState:EvaluationSequenceInput.shape.selectionState,periodSeconds:EvaluationSequenceInput.shape.periodSeconds,
 rows:z.array(row.extend({outsideRunSlots:n,changedFromPrevious:z.boolean().nullable()})).max(24),
 counts:z.strictObject({selected:n,known:n,unknown:n,withinReference:n,outsideReference:n,comparableAdjacentPairs:n,changedAdjacentPairs:n,longestObservedOutsideRunSlots:n}),
 observedOutsideSharePercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof EvaluationSequenceFindings>;
export function assessEvaluationSequence(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
 const s=EvaluationSequenceInput.parse(raw);
 const ordered=[...s.rows].sort((a,b)=>a.start-b.start);
 let run=0;
 const rows=ordered.map((r,i)=>{
  run=r.state==="outside_reference"?run+1:0;
  const previous=ordered[i-1];
  return {...r,outsideRunSlots:run,changedFromPrevious:!previous||previous.state==="unknown"||r.state==="unknown"?null:previous.state!==r.state};
 });
 const withinReference=rows.filter(r=>r.state==="within_reference").length,outsideReference=rows.filter(r=>r.state==="outside_reference").length,known=withinReference+outsideReference;
 const counts={selected:rows.length,known,unknown:rows.length-known,withinReference,outsideReference,comparableAdjacentPairs:rows.filter(r=>r.changedFromPrevious!==null).length,changedAdjacentPairs:rows.filter(r=>r.changedFromPrevious===true).length,longestObservedOutsideRunSlots:Math.max(...rows.map(r=>r.outsideRunSlots))};
 const findings=EvaluationSequenceFindings.parse({basis:s.basis,selectionState:s.selectionState,periodSeconds:s.periodSeconds,rows,counts,observedOutsideSharePercent:known?pct(outsideReference,known):null});
 if(findings.observedOutsideSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
 const coverage=known/counts.selected,partial=s.selectionState!=="complete"||counts.unknown>0;
 return snapshotReport({
 tool:TOOL,scope:{scope:s.scopeAlias,window_start:s.windowStart,window_end:s.windowEnd,source:"supplied anonymous ordinary evaluation slots"},
 decision:{verdict:partial?"partial_evaluation_sequence":"observed_evaluation_sequence",headline:outsideReference+" / "+known+" known supplied slots are outside the supplied reference classification.",score:findings.observedOutsideSharePercent,score_semantics:"Observed outside-reference slots / known supplied slots (%); not a failure rate, alarm configuration or service health conclusion.",confidence:coverage,counts,rationale:["Require one explicit evaluation state per nonoverlapping slot. Unknown breaks an observed run and prevents adjacency comparison; never bridge missing observations or infer continuous behavior."]},
 sources:[{source:"supplied_evaluation_sequence",status:partial?"degraded":"ok",records:rows.length}],
 degraded:partial?[{source:"supplied_evaluation_sequence",code:"partial_data",reason:"Incomplete selection or unknown slot observations.",impact:"No extrapolation through missing slots.",confidence_penalty:1-coverage}]:[],
 affected:[],impact:"Descriptive ordinary evaluation state sequence only; no alarm discovery, threshold configuration, incident onset, causality, actual monitoring coverage or operational action.",
 skillPath:"packages/aws-cloudwatch/src/tools/tl_alarm_triage/MIGRATION.md",rules:["Use matching supplied ordinary reference classifications in explicitly aligned half-open observation slots.","Runs count observed consecutive slots, not continuous elapsed outside-reference behavior. Unknown is not an observed normal state.","No resource identifiers, actual alarm names, thresholds, query expressions, provider access or changes."],findings,
 },now);
}
