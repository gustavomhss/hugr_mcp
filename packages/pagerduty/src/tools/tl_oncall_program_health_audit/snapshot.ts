// Descriptive statistics over supplied anonymous aggregated assignment minutes.
import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const ASSIGNMENT_BURDEN_SNAPSHOT_TOOL="pd_assignment_burden_snapshot";
const minutes=z.number().int().min(0).max(527040);
const count=z.number().int().nonnegative();
const row=z.strictObject({alias:observationId,assignedMinutes:minutes.nullable()});
export const AssignmentBurdenSnapshotInput=z.strictObject({
  scopeAlias:observationId,windowStart:epochSeconds,windowEnd:epochSeconds,
  basis:z.literal("unique_assigned_minutes"),
  selectionState:z.enum(["complete","partial"]),
  reviewMultiplier:z.number().int().min(2).max(5),
  members:z.array(row).min(5).max(32),
}).superRefine((s,ctx)=>{
  const duration=(s.windowEnd-s.windowStart)/60;
  if(!Number.isInteger(duration)||duration<=0||duration>527040)ctx.addIssue({code:"custom",message:"Require a positive whole-minute observation window of at most 366 days"});
  if(new Set(s.members.map(r=>r.alias)).size!==s.members.length)ctx.addIssue({code:"custom",message:"Duplicate anonymous member alias"});
  if(s.members.some(r=>r.assignedMinutes!==null&&r.assignedMinutes>duration))ctx.addIssue({code:"custom",message:"Unique assigned minutes cannot exceed the observation window"});
});
const comparisonState=z.enum(["comparable","insufficient_coverage","zero_median"]);
const check=z.enum(["above_review_threshold","within_review_threshold","unknown","not_compared"]);
export const AssignmentBurdenSnapshotFindings=z.strictObject({
  basis:AssignmentBurdenSnapshotInput.shape.basis,selectionState:AssignmentBurdenSnapshotInput.shape.selectionState,
  reviewMultiplier:AssignmentBurdenSnapshotInput.shape.reviewMultiplier,comparisonState,
  members:z.array(row.extend({check})).max(32),
  counts:z.strictObject({selected:count,known:count,unknown:count,aboveThreshold:count.nullable()}),
  observedMeanMinutes:z.number().min(0).max(527040).nullable(),
  observedMedianMinutes:z.number().min(0).max(527040).nullable(),
  observedThresholdMinutes:z.number().min(0).max(2635200).nullable(),
  reviewSharePercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof AssignmentBurdenSnapshotFindings>;
type Row=Findings["members"][number];
export function assessAssignmentBurdenSnapshot(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
  const s=AssignmentBurdenSnapshotInput.parse(raw);
  const values=s.members.flatMap(r=>r.assignedMinutes===null?[]:[r.assignedMinutes]).sort((a,b)=>a-b);
  const selected=s.members.length,known=values.length;
  const mid=Math.floor(known/2);
  const medianTwice=known?(known%2?2*values[mid]!:values[mid-1]!+values[mid]!):null;
  const comparison:Findings["comparisonState"]=known<5||known*5<selected*4?"insufficient_coverage":medianTwice===0?"zero_median":"comparable";
  const comparable=comparison==="comparable";
  const members=s.members.map<Row>(r=>({...r,check:r.assignedMinutes===null?"unknown":!comparable?"not_compared":2*r.assignedMinutes>s.reviewMultiplier*medianTwice!?"above_review_threshold":"within_review_threshold"})).sort((a,b)=>compare(a.alias,b.alias));
  const affected=members.filter(r=>r.check==="above_review_threshold").map(r=>r.alias);
  const counts={selected,known,unknown:selected-known,aboveThreshold:comparable?affected.length:null};
  const findings=AssignmentBurdenSnapshotFindings.parse({
    basis:s.basis,selectionState:s.selectionState,reviewMultiplier:s.reviewMultiplier,comparisonState:comparison,
    members,counts,observedMeanMinutes:known?values.reduce((n,v)=>n+v,0)/known:null,
    observedMedianMinutes:medianTwice===null?null:medianTwice/2,
    observedThresholdMinutes:comparable?s.reviewMultiplier*medianTwice!/2:null,
    reviewSharePercent:comparable?pct(affected.length,known):null,
  });
  if(findings.reviewSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
  const coverage=known/selected;
  const partial=s.selectionState!=="complete"||known!==selected;
  return snapshotReport({
    tool:ASSIGNMENT_BURDEN_SNAPSHOT_TOOL,scope:{scope:s.scopeAlias,window_start:s.windowStart,window_end:s.windowEnd,source:"supplied anonymous aggregated assignment observations"},
    decision:{verdict:partial?"partial_assignment_comparison":affected.length?"observed_assignment_outliers":"observed_no_assignment_outliers",
      headline:affected.length+" / "+known+" comparable anonymous aggregate observations exceed the supplied median multiplier.",
      score:findings.reviewSharePercent,score_semantics:"Above selected known median multiplier / known selected observations (%); not actual work, fairness or personnel performance.",
      confidence:coverage,counts:{selected,known,unknown:selected-known,aboveThreshold:affected.length},
      rationale:["Use operator-normalized unique assigned minutes over the same window. Include observed zeros and exclude unknowns. Require at least five known observations, 80% selected coverage and a positive median."]},
    sources:[{source:"supplied_aggregate_assignment_minutes",status:partial?"degraded":"ok",records:selected}],
    degraded:partial?[{source:"supplied_aggregate_assignment_minutes",code:"partial_data",reason:"Selected membership or aggregate observations are incomplete.",impact:"Median and threshold describe only known selected observations.",confidence_penalty:1-coverage}]:[],
    affected,impact:"Descriptive assignment-minute distribution only; actual work, staffing adequacy, wellbeing and fairness are not assessed.",
    skillPath:"packages/pagerduty/src/tools/tl_oncall_program_health_audit/MIGRATION.md",
    rules:["Use synthetic or non-sensitive aliases and pre-aggregated unique assignment minutes with overlaps removed by the operator.","Do not supply identities, schedules, shift times, contact details or availability information.","No personnel or scheduling decision, provider access, or changes."],
    findings,nextAction:partial||affected.length?{action:"Review the supplied aggregate distribution and its completeness with the responsible team.",why:"An observed distribution difference does not establish actual work or a staffing decision."}:undefined,
  },now);
}
