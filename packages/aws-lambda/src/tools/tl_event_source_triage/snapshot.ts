// Descriptive offline reconciliation of supplied aggregate work-unit counts.
import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const TOOL="aws_lambda_work_count_reconciliation_snapshot";
const n=z.number().int().min(0).max(1_000_000_000);
const delta=z.number().int().min(-3_000_000_000).max(2_000_000_000);
const row=z.strictObject({alias:observationId,opening:n.nullable(),admitted:n.nullable(),completed:n.nullable(),otherTerminal:n.nullable(),closing:n.nullable(),observationState:z.enum(["complete","partial","unavailable"])});
export const WorkCountReconciliationInput=z.strictObject({
 scopeAlias:observationId,windowStart:epochSeconds,windowEnd:epochSeconds,selectionState:z.enum(["complete","partial"]),basis:z.literal("supplied_disjoint_normalized_work_unit_counts"),rows:z.array(row).min(1).max(24),
}).superRefine((s,ctx)=>{
 if(s.windowStart>=s.windowEnd||new Set(s.rows.map(r=>r.alias)).size!==s.rows.length)ctx.addIssue({code:"custom",message:"Invalid window or duplicate alias"});
 for(const r of s.rows){
  const values=[r.opening,r.admitted,r.completed,r.otherTerminal,r.closing];
  if(r.observationState==="complete"&&values.some(v=>v===null)||r.observationState==="unavailable"&&values.some(v=>v!==null))ctx.addIssue({code:"custom",message:"Observation state/count mismatch"});
 }
});
export const WorkCountReconciliationFindings=z.strictObject({
 basis:WorkCountReconciliationInput.shape.basis,selectionState:WorkCountReconciliationInput.shape.selectionState,
 rows:z.array(row.extend({difference:delta.nullable(),check:z.enum(["incomplete","reconciled","unexplained_positive","unexplained_negative"])})).max(24),
 counts:z.strictObject({selected:n,comparable:n,incomplete:n,reconciled:n,positive:n,negative:n}),mismatchSharePercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof WorkCountReconciliationFindings>;
export function assessWorkCountReconciliation(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
 const s=WorkCountReconciliationInput.parse(raw);
 const rows=s.rows.map(r=>{
  if(r.observationState!=="complete"||r.opening===null||r.admitted===null||r.completed===null||r.otherTerminal===null||r.closing===null)return {...r,difference:null,check:"incomplete" as const};
  const difference=r.opening+r.admitted-r.completed-r.otherTerminal-r.closing;
  return {...r,difference,check:difference===0?"reconciled" as const:difference>0?"unexplained_positive" as const:"unexplained_negative" as const};
 }).sort((a,b)=>compare(a.alias,b.alias));
 const comparable=rows.filter(r=>r.difference!==null).length,positive=rows.filter(r=>r.check==="unexplained_positive").length,negative=rows.filter(r=>r.check==="unexplained_negative").length;
 const counts={selected:rows.length,comparable,incomplete:rows.length-comparable,reconciled:comparable-positive-negative,positive,negative};
 const findings=WorkCountReconciliationFindings.parse({basis:s.basis,selectionState:s.selectionState,rows,counts,mismatchSharePercent:comparable?pct(positive+negative,comparable):null});
 if(findings.mismatchSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
 const coverage=comparable/counts.selected,partial=s.selectionState!=="complete"||counts.incomplete>0;
 return snapshotReport({
 tool:TOOL,scope:{scope:s.scopeAlias,window_start:s.windowStart,window_end:s.windowEnd,source:"supplied anonymous aggregate work-unit counts"},
 decision:{verdict:partial?"partial_work_count_reconciliation":"observed_work_count_reconciliation",headline:(positive+negative)+" / "+comparable+" comparable supplied count partitions do not reconcile.",score:findings.mismatchSharePercent,score_semantics:"Nonreconciling rows / comparable supplied rows (%); not a processing failure or loss rate.",confidence:coverage,counts,rationale:["Compare opening plus admitted counts against mutually exclusive completed, other terminal and closing counts. Do not combine partial observations or infer missing units. Opposite signed differences remain separate."]},
 sources:[{source:"supplied_work_counts",status:partial?"degraded":"ok",records:rows.length}],
 degraded:partial?[{source:"supplied_work_counts",code:"partial_data",reason:"Incomplete selection or count observations.",impact:"No extrapolation beyond comparable cohorts.",confidence_penalty:1-coverage}]:[],
 affected:[],impact:"Descriptive aggregate count arithmetic only; no event source identity, delivery guarantees, lost work, processing health or operational action conclusion.",
 skillPath:"packages/aws-lambda/src/tools/tl_event_source_triage/MIGRATION.md",rules:["Supply disjoint cohorts with consistent work-unit identity and window boundaries. Count distinct work units, not retry attempts.","Completed and other terminal outcomes must be disjoint and exclude closing units; an arithmetic difference does not establish loss or duplication.","No resource identifiers, event contents, routing or configuration details, provider access or changes."],findings,
 },now);
}
