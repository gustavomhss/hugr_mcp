// Offline-only publication of the existing deterministic FinOps assessment.
// Intentionally does not import the collection, live report or SDK modules.
import { z } from "zod";
import { observationId,epochSeconds,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
import { assessCostSnapshot,CostAssessmentSchema,CostSnapshotSchema } from "./assessment.js";

export const RDS_SNAPSHOT_TOOL="aws_rds_cost_review_snapshot";
const instance=CostSnapshotSchema.shape.instances.shape.records.element.extend({id:observationId});
const reservation=CostSnapshotSchema.shape.reservations.shape.records.element.extend({id:observationId});
const instances=CostSnapshotSchema.shape.instances.extend({records:z.array(instance).max(24)});
const reservations=CostSnapshotSchema.shape.reservations.extend({records:z.array(reservation).max(24)});
export const RdsSnapshotInput=z.strictObject({
  scopeAlias:observationId,capturedAt:epochSeconds,
  selectedInstanceIds:z.array(observationId).min(1).max(24),
  instances,reservations:reservations.nullable(),
}).superRefine((s,ctx)=>{
  const selected=new Set(s.selectedInstanceIds);
  if(selected.size!==s.selectedInstanceIds.length)ctx.addIssue({code:"custom",message:"Duplicate selected alias"});
  const observed=new Set(s.instances.records.map(r=>r.id));
  if(observed.size!==s.instances.records.length||s.instances.records.some(r=>!selected.has(r.id)))
    ctx.addIssue({code:"custom",message:"Duplicate or unselected instance observation"});
  if(s.instances.state==="complete"&&observed.size!==selected.size)
    ctx.addIssue({code:"custom",message:"Complete observations must match the selected aliases"});
  if(s.instances.state==="unavailable"&&observed.size)
    ctx.addIssue({code:"custom",message:"Unavailable instance source contains records"});
  if(s.reservations){
    const ids=new Set(s.reservations.records.map(r=>r.id));
    if(ids.size!==s.reservations.records.length||(s.reservations.state==="unavailable"&&ids.size))
      ctx.addIssue({code:"custom",message:"Duplicate or unavailable reservation observations"});
  }
});
// Group each instance's rules by its position in the sorted records.
const rule=CostAssessmentSchema.shape.findings.element.shape.rule;
const flagReference=z.strictObject({recordIndex:z.number().int().min(0).max(23),rules:z.array(rule).min(1).max(2)});
const count=z.number().int().nonnegative();
export const RdsSnapshotFindings=z.strictObject({
  selectedInstanceIds:RdsSnapshotInput.shape.selectedInstanceIds,
  instances,
  reservations:reservations.nullable(),
  missingInstanceIds:z.array(observationId).max(24),
  assessment:CostAssessmentSchema.extend({
    findings:z.array(flagReference).max(24),
    classCounts:CostAssessmentSchema.shape.classCounts.max(24),
  }),
  counts:z.strictObject({selected:count,observed:count,assessable:count,flaggedAssessable:count,flaggedObserved:count}),
});
type Findings=z.infer<typeof RdsSnapshotFindings>;

/** Explicitly selected supplied configurations and optional reservation
 * context. Reuses the existing assessment without reimplementing its rules.
 */
export function assessRdsReviewSnapshot(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
  const s=RdsSnapshotInput.parse(raw);
  const selectedInstanceIds=[...s.selectedInstanceIds].sort(compare);
  const instances={...s.instances,records:[...s.instances.records].sort((a,b)=>compare(a.id,b.id))};
  const reservations=s.reservations===null?null:{...s.reservations,records:[...s.reservations.records].sort((a,b)=>compare(a.id,b.id))};
  const assessment=assessCostSnapshot({instances,reservations:reservations??{state:"unavailable",records:[]}});
  const observedIds=new Set(instances.records.map(r=>r.id));
  const missingInstanceIds=selectedInstanceIds.filter(id=>!observedIds.has(id));
  const affected=[...new Set(assessment.findings.map(r=>r.id))].sort(compare);
  const counts={selected:selectedInstanceIds.length,observed:assessment.observedInstances,assessable:assessment.fullyAssessableInstances,
    flaggedAssessable:assessment.flaggedAssessableInstances,flaggedObserved:affected.length};
  const grouped=instances.records.flatMap((r,recordIndex)=>{
    const rules=assessment.findings.filter(f=>f.id===r.id).map(f=>f.rule);
    return rules.length?[{recordIndex,rules}]:[];
  });
  const findings=RdsSnapshotFindings.parse({selectedInstanceIds,instances,reservations,missingInstanceIds,
    assessment:{...assessment,findings:grouped},counts});
  if(assessment.reviewSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
  const coverage=counts.assessable/counts.selected;
  const incomplete=instances.state!=="complete"||counts.assessable!==counts.selected;
  const reserveIncomplete=reservations!==null&&(reservations.state!=="complete"||reservations.records.some(r=>r.active&&(r.count===null||r.instanceClass===null)));
  const degraded:import("@hugr-datadog/shared/protocol").DegradedEntry[]=[];
  if(incomplete)degraded.push({source:"supplied_instances",code:"partial_data",reason:"Selected instance observations or metadata are incomplete.",impact:"No extrapolation beyond assessable configurations.",confidence_penalty:1-coverage});
  if(reserveIncomplete)degraded.push({source:"supplied_reservations",code:"partial_data",reason:"Optional reservation observations are incomplete.",impact:"Actual reservation coverage is unknown; review score unchanged.",confidence_penalty:0});
  return snapshotReport({
    tool:RDS_SNAPSHOT_TOOL,scope:{scope:s.scopeAlias,captured_at:s.capturedAt,source:"operator-supplied selected RDS configuration metadata"},
    decision:{verdict:incomplete?"partial_configuration_observations":affected.length?"review_flags_observed":"no_review_flags_observed",
      headline:counts.flaggedAssessable+" / "+counts.assessable+" assessable selected configurations have review flags.",
      score:assessment.reviewSharePercent,score_semantics:"Flagged / assessable selected configurations (%); not savings or risk.",
      confidence:coverage,counts,
      rationale:["Coverage is assessable / selected. Flags are review prompts, not change recommendations. See assessment limitations."]},
    sources:[{source:"supplied_instances",status:incomplete?"degraded":"ok",records:counts.observed},
      {source:"supplied_reservations",status:reservations===null?"skipped":reserveIncomplete?"degraded":"ok",records:reservations?.records.length??0}],
    degraded,affected,impact:"Configuration review flags only; financial and operational impact unknown.",
    skillPath:"packages/aws-rds/src/tools/tl_db_cost_optimizer/OFFLINE-SNAPSHOT.md",
    rules:["Resolve flag groups by zero-based index into findings.instances.records.","Supply normalized non-sensitive observations only.","Exact-class reservation units are descriptive, not billing coverage.","No resource lookup, inferred utilization, or changes."],
    findings,nextAction:affected.length||incomplete||reserveIncomplete?{action:"Review the supplied flags and missing metadata against workload, compatibility and billing evidence.",why:"Configuration observations alone cannot justify a migration or savings estimate."}:undefined,
  },now);
}
