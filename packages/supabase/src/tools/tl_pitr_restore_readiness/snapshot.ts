// Interval-membership evidence only; no provider lookup or restore operation.
import { z } from "zod";
import { observationId,epochSeconds,sourceState,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const RECOVERY_WINDOW_SNAPSHOT_TOOL="supabase_recovery_window_evidence_snapshot";
const interval=z.strictObject({start:epochSeconds,end:epochSeconds});
const target=z.strictObject({alias:observationId,at:epochSeconds});
const count=z.number().int().nonnegative();
export const RecoveryWindowSnapshotInput=z.strictObject({
  scopeAlias:observationId,capturedAt:epochSeconds,
  basis:z.literal("reported_recoverable_intervals"),intervalState:sourceState,
  intervals:z.array(interval).max(24),targets:z.array(target).min(1).max(24),
}).superRefine((s,ctx)=>{
  if(s.intervalState==="unavailable"&&s.intervals.length)ctx.addIssue({code:"custom",message:"Unavailable interval evidence cannot contain intervals"});
  if(s.intervals.some(r=>r.start>r.end||r.end>s.capturedAt))ctx.addIssue({code:"custom",message:"Invalid or future reported interval"});
  if(new Set(s.intervals.map(r=>r.start+":"+r.end)).size!==s.intervals.length)ctx.addIssue({code:"custom",message:"Duplicate interval"});
  if(new Set(s.targets.map(r=>r.alias)).size!==s.targets.length||new Set(s.targets.map(r=>r.at)).size!==s.targets.length||s.targets.some(r=>r.at>s.capturedAt))ctx.addIssue({code:"custom",message:"Duplicate or future selected target"});
});
const check=z.enum(["inside_reported_interval","outside_complete_reported_intervals","unknown_coverage"]);
export const RecoveryWindowSnapshotFindings=z.strictObject({
  basis:RecoveryWindowSnapshotInput.shape.basis,intervalState:sourceState,
  intervals:RecoveryWindowSnapshotInput.shape.intervals,
  targets:z.array(target.extend({check,matchingIntervalIndexes:z.array(z.number().int().min(0).max(23)).max(24)})).max(24),
  counts:z.strictObject({selected:count,comparable:count,inside:count,outsideComplete:count,unknown:count}),
  observedInsidePercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof RecoveryWindowSnapshotFindings>;
type Row=Findings["targets"][number];
export function assessRecoveryWindowSnapshot(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
  const s=RecoveryWindowSnapshotInput.parse(raw);
  const intervals=[...s.intervals].sort((a,b)=>a.start-b.start||a.end-b.end);
  const targets=s.targets.map<Row>(r=>{
    const matchingIntervalIndexes=intervals.flatMap((x,i)=>r.at>=x.start&&r.at<=x.end?[i]:[]);
    const state:Row["check"]=matchingIntervalIndexes.length?"inside_reported_interval":s.intervalState==="complete"?"outside_complete_reported_intervals":"unknown_coverage";
    return {...r,check:state,matchingIntervalIndexes};
  }).sort((a,b)=>compare(a.alias,b.alias));
  const inside=targets.filter(r=>r.check==="inside_reported_interval").length;
  const outsideComplete=targets.filter(r=>r.check==="outside_complete_reported_intervals").length;
  const comparable=inside+outsideComplete,selected=targets.length;
  const counts={selected,comparable,inside,outsideComplete,unknown:selected-comparable};
  const findings=RecoveryWindowSnapshotFindings.parse({
    basis:s.basis,intervalState:s.intervalState,intervals,targets,counts,
    observedInsidePercent:comparable?pct(inside,comparable):null,
  });
  if(findings.observedInsidePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
  const coverage=comparable/selected;
  const partial=s.intervalState!=="complete"||comparable!==selected;
  const affected=targets.filter(r=>r.check==="outside_complete_reported_intervals").map(r=>r.alias);
  return snapshotReport({
    tool:RECOVERY_WINDOW_SNAPSHOT_TOOL,scope:{scope:s.scopeAlias,captured_at:s.capturedAt,source:"supplied reported recovery intervals"},
    decision:{verdict:partial?"partial_interval_evidence":outsideComplete?"targets_outside_reported_intervals":"targets_inside_reported_intervals",
      headline:inside+" / "+comparable+" comparable selected target times fall inside a supplied reported interval.",
      score:findings.observedInsidePercent,score_semantics:"Inside reported interval / comparable selected target times (%); not restore feasibility or data recoverability.",
      confidence:coverage,counts,rationale:["Compare timestamps against explicitly supplied inclusive intervals. Gaps remain gaps; no inference from discrete backup times. A target outside incomplete interval evidence is unknown, not unavailable."]},
    sources:[{source:"supplied_recovery_intervals",status:partial?"degraded":"ok",records:intervals.length}],
    degraded:partial?[{source:"supplied_recovery_intervals",code:"partial_data",reason:"Reported interval inventory is incomplete.",impact:"No absence conclusion outside supplied intervals.",confidence_penalty:1-coverage}]:[],
    affected,impact:"Reported interval membership only; actual recoverability, restoration success, data integrity and operational readiness are unknown.",
    skillPath:"packages/supabase/src/tools/tl_pitr_restore_readiness/MIGRATION.md",
    rules:["Supply normalized reported recovery intervals, not inferred ranges between backup creation times.","Interval indexes refer to the returned sorted interval list; inclusive endpoints.","No provider access, backup contents, database queries, recovery commands, or restoration authorization."],
    findings,nextAction:partial||outsideComplete?{action:"Review the supplied interval evidence with the responsible recovery owner.",why:"Reported intervals are not proof that data can be recovered."}:undefined,
  },now);
}
