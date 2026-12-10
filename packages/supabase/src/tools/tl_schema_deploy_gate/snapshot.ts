// Compare supplied ordered migration observations, not SQL or live schema.
import { z } from "zod";
import { observationId,epochSeconds,pct,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const TOOL="supabase_migration_sequence_evidence_snapshot";
const n=z.number().int().min(0).max(24);
const row=z.strictObject({alias:observationId,state:z.enum(["applied","confirmed_not_applied","unknown"])});
export const MigrationSequenceEvidenceInput=z.strictObject({
 scopeAlias:observationId,capturedAt:epochSeconds,selectionState:z.enum(["complete","partial"]),basis:z.literal("operator_supplied_ordered_migration_plan"),
 rows:z.array(row).min(1).max(24),
}).superRefine((s,ctx)=>{
 if(new Set(s.rows.map(r=>r.alias)).size!==s.rows.length)ctx.addIssue({code:"custom",message:"Duplicate migration alias"});
});
export const MigrationSequenceEvidenceFindings=z.strictObject({
 basis:MigrationSequenceEvidenceInput.shape.basis,selectionState:MigrationSequenceEvidenceInput.shape.selectionState,
 rows:z.array(row.extend({ordinal:n.min(1),afterConfirmedGap:z.boolean(),afterUnknown:z.boolean()})).max(24),
 counts:z.strictObject({selected:n,known:n,applied:n,confirmedNotApplied:n,unknown:n,knownAppliedPrefix:n,appliedAfterConfirmedGap:n,appliedAfterUnknown:n}),
 confirmedNotAppliedPercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof MigrationSequenceEvidenceFindings>;
export function assessMigrationSequenceEvidence(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
 const s=MigrationSequenceEvidenceInput.parse(raw);
 let gap=false,unknown=false,prefix=0,prefixOpen=true;
 const rows=s.rows.map((r,i)=>{
  const result={...r,ordinal:i+1,afterConfirmedGap:r.state==="applied"&&gap,afterUnknown:r.state==="applied"&&unknown};
  if(prefixOpen&&r.state==="applied")prefix++;else prefixOpen=false;
  if(r.state==="confirmed_not_applied")gap=true;
  if(r.state==="unknown")unknown=true;
  return result;
 });
 const applied=rows.filter(r=>r.state==="applied").length,confirmedNotApplied=rows.filter(r=>r.state==="confirmed_not_applied").length,known=applied+confirmedNotApplied;
 const counts={selected:rows.length,known,applied,confirmedNotApplied,unknown:rows.length-known,knownAppliedPrefix:prefix,appliedAfterConfirmedGap:rows.filter(r=>r.afterConfirmedGap).length,appliedAfterUnknown:rows.filter(r=>r.afterUnknown).length};
 const findings=MigrationSequenceEvidenceFindings.parse({basis:s.basis,selectionState:s.selectionState,rows,counts,confirmedNotAppliedPercent:known?pct(confirmedNotApplied,known):null});
 if(findings.confirmedNotAppliedPercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
 const coverage=known/counts.selected,partial=s.selectionState!=="complete"||counts.unknown>0;
 return snapshotReport({
 tool:TOOL,scope:{scope:s.scopeAlias,captured_at:s.capturedAt,source:"supplied ordered anonymous migration observations"},
 decision:{verdict:partial?"partial_migration_sequence_observations":"observed_migration_sequence",headline:confirmedNotApplied+" / "+known+" known selected migration entries are confirmed not applied; known applied prefix: "+prefix+".",score:findings.confirmedNotAppliedPercent,score_semantics:"Confirmed not applied / known selected entries (%); not deployment readiness, migration success or safety.",confidence:coverage,counts,rationale:["Preserve the supplied order. Unknown stops the known applied prefix but is not a confirmed gap. Later applied observations do not establish execution order."]},
 sources:[{source:"supplied_migration_sequence",status:partial?"degraded":"ok",records:rows.length}],
 degraded:partial?[{source:"supplied_migration_sequence",code:"partial_data",reason:"Incomplete plan selection or unknown observations.",impact:"No extrapolation beyond the supplied ordered selection.",confidence_penalty:1-coverage}]:[],
 affected:rows.filter(r=>r.state==="confirmed_not_applied"||r.afterConfirmedGap).map(r=>r.alias),impact:"Descriptive inventory evidence only; no execution history, dependency validity, data integrity or go/no-go claim.",
 skillPath:"packages/supabase/src/tools/tl_schema_deploy_gate/MIGRATION.md",rules:["The operator supplies an anonymous ordered plan and comparable capture. Order is not inferred from aliases.","Confirmed not applied requires affirmative evidence; incomplete retrieval is unknown.","No SQL, actual project identifiers, schema introspection, provider access or changes."],findings,
 },now);
}
