import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
import { units,count,totalUnits } from "../../offline/capacity.js";
export const PROVISION_SNAPSHOT_TOOL="aws_lambda_provisioned_allocation_snapshot";
const row=z.strictObject({
  alias:observationId,
  requested:units.nullable(),allocated:units.nullable(),
});
const functionState=z.enum(["active","pending","inactive","failed","unknown"]);
const updateState=z.enum(["successful","in_progress","failed","unknown"]);
export const ProvisionSnapshotInput=z.strictObject({
  functionAlias:observationId,capturedAt:epochSeconds,
  functionState,updateState,
  sampleState:z.enum(["complete","partial"]),
  allocations:z.array(row).min(1).max(32),
}).superRefine((s,ctx)=>{
  if(new Set(s.allocations.map(r=>r.alias)).size!==s.allocations.length)ctx.addIssue({code:"custom",message:"Duplicate allocation alias"});
});
const check=z.enum(["fulfilled","below_requested","above_requested","zero_request","unknown"]);
export const ProvisionSnapshotFindings=z.strictObject({
  functionState,updateState,sampleState:ProvisionSnapshotInput.shape.sampleState,
  allocations:z.array(row.extend({check,difference:z.number().int().min(-1_000_000_000).max(1_000_000_000).nullable()})).max(32),
  counts:z.strictObject({selected:count,knownPairs:count,unknownPairs:count,positiveRequests:count,fulfilled:count,belowRequested:count,aboveRequested:count,zeroRequests:count}),
  observedRequestedUnits:totalUnits.nullable(),observedAllocatedUnits:totalUnits.nullable(),
  fulfilledPercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof ProvisionSnapshotFindings>;
type Row=Findings["allocations"][number];
export function assessProvisionSnapshot(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
  const s=ProvisionSnapshotInput.parse(raw);
  const allocations=s.allocations.map<Row>(r=>{
    const difference=r.requested===null||r.allocated===null?null:r.allocated-r.requested;
    const check:Row["check"]=difference===null?"unknown":difference>0?"above_requested":difference<0?"below_requested":r.requested===0?"zero_request":"fulfilled";
    return {...r,check,difference};
  }).sort((a,b)=>compare(a.alias,b.alias));
  const selected=allocations.length,known=allocations.filter(r=>r.difference!==null),knownPairs=known.length;
  const positive=known.filter(r=>r.requested!>0),positiveRequests=positive.length;
  const fulfilled=positive.filter(r=>r.check==="fulfilled").length;
  const belowRequested=known.filter(r=>r.check==="below_requested").length,aboveRequested=known.filter(r=>r.check==="above_requested").length;
  const counts={selected,knownPairs,unknownPairs:selected-knownPairs,positiveRequests,fulfilled,belowRequested,aboveRequested,zeroRequests:known.filter(r=>r.requested===0).length};
  const findings=ProvisionSnapshotFindings.parse({
    functionState:s.functionState,updateState:s.updateState,sampleState:s.sampleState,allocations,counts,
    observedRequestedUnits:knownPairs?known.reduce((n,r)=>n+r.requested!,0):null,
    observedAllocatedUnits:knownPairs?known.reduce((n,r)=>n+r.allocated!,0):null,
    fulfilledPercent:positiveRequests?pct(fulfilled,positiveRequests):null,
  });
  if(findings.fulfilledPercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
  const coverage=knownPairs/selected;
  const partial=s.sampleState!=="complete"||knownPairs!==selected||s.functionState==="unknown"||s.updateState==="unknown";
  const review=allocations.filter(r=>r.check==="below_requested"||r.check==="above_requested").map(r=>r.alias);
  const lifecycleReview=s.functionState!=="active"||s.updateState!=="successful";
  return snapshotReport({
    tool:PROVISION_SNAPSHOT_TOOL,scope:{function:s.functionAlias,captured_at:s.capturedAt,source:"operator-supplied provisioned allocation observations"},
    decision:{verdict:partial?"partial_allocation_observations":review.length||lifecycleReview?"allocation_or_lifecycle_review":"observed_allocations_match",
      headline:fulfilled+" / "+positiveRequests+" comparable positive requests have matching allocations.",
      score:findings.fulfilledPercent,score_semantics:"Exactly fulfilled / comparable positive requested allocations (%); not health or latency.",
      confidence:coverage,counts,rationale:["Compare requested and allocated values for the same supplied aliases. Zero requests do not enter the score. Counts are descriptive; no cold-start or availability inference."]},
    sources:[{source:"supplied_allocation_pairs",status:partial?"degraded":"ok",records:selected}],
    degraded:partial?[{source:"supplied_allocation_pairs",code:"partial_data",reason:"Incomplete selected sample, allocation pair or lifecycle observation.",impact:"No extrapolation beyond comparable pairs.",confidence_penalty:1-coverage}]:[],
    affected:review,impact:"Supplied allocation differences only; actual runtime readiness, latency and cost are unknown.",
    skillPath:"packages/aws-lambda/src/tools/tl_function_health_snapshot/MIGRATION.md",
    rules:["Use a single function alias and comparable non-overlapping allocation entries.","Do not interpret allocated concurrency as live available capacity.","No endpoints, logs, account discovery, predictions or provider changes."],
    findings,nextAction:review.length||partial||lifecycleReview?{action:"Review the supplied allocation and lifecycle evidence.",why:"Configuration observations alone cannot certify runtime health."}:undefined,
  },now);
}
