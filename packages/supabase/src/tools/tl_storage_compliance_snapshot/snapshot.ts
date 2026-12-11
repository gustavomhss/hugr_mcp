// Reconcile supplied anonymous aggregate object counts and logical byte totals.
import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const TOOL="supabase_storage_volume_reconciliation_snapshot";
const count=z.number().int().min(0).max(1_000_000_000);
const bytes=z.number().int().min(0).max(100_000_000_000_000);
const countTotal=z.number().int().min(0).max(24_000_000_000);
const byteTotal=z.number().int().min(0).max(2_400_000_000_000_000);
const observation=z.strictObject({state:z.enum(["complete","partial","unavailable"]),objects:count.nullable(),logicalBytes:bytes.nullable()}).superRefine((v,ctx)=>{
 if((v.state==="complete"&&(v.objects===null||v.logicalBytes===null))||(v.state==="unavailable"&&(v.objects!==null||v.logicalBytes!==null))||(v.objects===0&&v.logicalBytes!==null&&v.logicalBytes!==0))ctx.addIssue({code:"custom",message:"Inconsistent aggregate inventory observation"});
});
const row=z.strictObject({alias:observationId,declared:observation,observed:observation});
export const StorageVolumeReconciliationInput=z.strictObject({
 scopeAlias:observationId,capturedAt:epochSeconds,selectionState:z.enum(["complete","partial"]),basis:z.literal("supplied_disjoint_comparable_object_count_and_logical_bytes"),rows:z.array(row).min(1).max(24),
}).superRefine((s,ctx)=>{
 if(new Set(s.rows.map(r=>r.alias)).size!==s.rows.length)ctx.addIssue({code:"custom",message:"Duplicate observation alias"});
});
export const StorageVolumeReconciliationFindings=z.strictObject({
 basis:StorageVolumeReconciliationInput.shape.basis,selectionState:StorageVolumeReconciliationInput.shape.selectionState,
 rows:z.array(row.extend({objectDifference:z.number().int().min(-1_000_000_000).max(1_000_000_000).nullable(),byteDifference:z.number().int().min(-100_000_000_000_000).max(100_000_000_000_000).nullable(),check:z.enum(["matched","count_only_difference","bytes_only_difference","both_differ","incomplete"])})).max(24),
 counts:z.strictObject({selected:count,comparable:count,incomplete:count,matched:count,countOnlyDifference:count,bytesOnlyDifference:count,bothDiffer:count}),
 comparableTotals:z.strictObject({declaredObjects:countTotal,observedObjects:countTotal,declaredBytes:byteTotal,observedBytes:byteTotal,objectShortfall:countTotal,objectExcess:countTotal,byteShortfall:byteTotal,byteExcess:byteTotal}),
 mismatchSharePercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof StorageVolumeReconciliationFindings>;
export function assessStorageVolumeReconciliation(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
 const s=StorageVolumeReconciliationInput.parse(raw);
 const rows=s.rows.map(r=>{
  const a=r.declared,b=r.observed;
  if(a.state!=="complete"||b.state!=="complete"||a.objects===null||b.objects===null||a.logicalBytes===null||b.logicalBytes===null)return {...r,objectDifference:null,byteDifference:null,check:"incomplete" as const};
  const objectDifference=b.objects-a.objects,byteDifference=b.logicalBytes-a.logicalBytes;
  return {...r,objectDifference,byteDifference,check:objectDifference===0?(byteDifference===0?"matched" as const:"bytes_only_difference" as const):(byteDifference===0?"count_only_difference" as const:"both_differ" as const)};
 }).sort((a,b)=>compare(a.alias,b.alias));
 const comparableRows=rows.filter(r=>r.check!=="incomplete");
 const comparable=comparableRows.length,matched=rows.filter(r=>r.check==="matched").length,countOnlyDifference=rows.filter(r=>r.check==="count_only_difference").length,bytesOnlyDifference=rows.filter(r=>r.check==="bytes_only_difference").length,bothDiffer=rows.filter(r=>r.check==="both_differ").length;
 const counts={selected:rows.length,comparable,incomplete:rows.length-comparable,matched,countOnlyDifference,bytesOnlyDifference,bothDiffer};
 const comparableTotals={
 declaredObjects:comparableRows.reduce((v,r)=>v+r.declared.objects!,0),observedObjects:comparableRows.reduce((v,r)=>v+r.observed.objects!,0),
 declaredBytes:comparableRows.reduce((v,r)=>v+r.declared.logicalBytes!,0),observedBytes:comparableRows.reduce((v,r)=>v+r.observed.logicalBytes!,0),
 objectShortfall:comparableRows.reduce((v,r)=>v+Math.max(0,-r.objectDifference!),0),objectExcess:comparableRows.reduce((v,r)=>v+Math.max(0,r.objectDifference!),0),
 byteShortfall:comparableRows.reduce((v,r)=>v+Math.max(0,-r.byteDifference!),0),byteExcess:comparableRows.reduce((v,r)=>v+Math.max(0,r.byteDifference!),0)};
 const findings=StorageVolumeReconciliationFindings.parse({basis:s.basis,selectionState:s.selectionState,rows,counts,comparableTotals,mismatchSharePercent:comparable?pct(comparable-matched,comparable):null});
 if(findings.mismatchSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
 const coverage=comparable/counts.selected,partial=s.selectionState!=="complete"||counts.incomplete>0;
 return snapshotReport({
 tool:TOOL,scope:{scope:s.scopeAlias,captured_at:s.capturedAt,source:"supplied anonymous aggregate object counts and logical byte totals"},
 decision:{verdict:partial?"partial_storage_volume_observations":"observed_storage_volume_reconciliation",headline:(comparable-matched)+" / "+comparable+" comparable supplied aggregate inventory pairs differ in count, bytes or both.",score:findings.mismatchSharePercent,score_semantics:"Rows differing in object count or logical bytes / comparable supplied rows (%); not a compliance, integrity or loss rate.",confidence:coverage,counts,rationale:["Compare both dimensions independently using complete matching observations. Keep count and byte discrepancies separate, and do not allow opposite signed differences to cancel." ]},
 sources:[{source:"supplied_storage_volume_counts",status:partial?"degraded":"ok",records:rows.length}],
 degraded:partial?[{source:"supplied_storage_volume_counts",code:"partial_data",reason:"Incomplete selection or aggregate inventory observations.",impact:"No estimates beyond comparable supplied pairs.",confidence_penalty:1-coverage}]:[],
 affected:[],impact:"Descriptive aggregate volume reconciliation only; no object-level verification, storage compliance, data integrity, loss, billing or operational conclusion.",
 skillPath:"packages/supabase/src/tools/tl_storage_compliance_snapshot/MIGRATION.md",rules:["Supply disjoint aggregate pairs with consistent object-count and logical-byte definitions and capture basis.","Measured empty is not unavailable. Logical bytes are not billed or physical storage bytes.","No object, bucket or project identifiers, content, permissions, configuration, provider access or changes."],findings,
 },now);
}
