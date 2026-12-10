import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
import { units,count,totalUnits } from "../../offline/capacity.js";
export const CAPACITY_SNAPSHOT_TOOL="aws_lambda_reserved_capacity_snapshot";
const observation=z.strictObject({
  alias:observationId,
  state:z.enum(["reserved","not_configured","unknown"]),
  reservedUnits:units.nullable(),
});
export const CapacitySnapshotInput=z.strictObject({
  scopeAlias:observationId,capturedAt:epochSeconds,
  inventoryState:z.enum(["complete","partial"]),
  allocationBasis:z.literal("reserved_only_partition").describe("Operator-attested partition: quota equals reserved function allocations plus the unreserved allocation; excludes unrelated deductions and live available capacity."),
  quota:units.nullable(),reportedUnreserved:units.nullable(),
  functions:z.array(observation).min(1).max(32),
}).superRefine((s,ctx)=>{
  if(new Set(s.functions.map(r=>r.alias)).size!==s.functions.length)ctx.addIssue({code:"custom",message:"Duplicate selected alias"});
  if(s.functions.some(r=>(r.state==="reserved")!==(r.reservedUnits!==null)))ctx.addIssue({code:"custom",message:"Only known reserved configurations have numeric reserved units"});
});
export const CapacitySnapshotFindings=z.strictObject({
  inventoryState:CapacitySnapshotInput.shape.inventoryState,
  allocationBasis:CapacitySnapshotInput.shape.allocationBasis,
  quota:units.nullable(),reportedUnreserved:units.nullable(),
  functions:CapacitySnapshotInput.shape.functions,
  counts:z.strictObject({selected:count,known:count,reserved:count,notConfigured:count,unknown:count,zeroReserved:count}),
  observedReservedUnits:totalUnits.nullable(),
  exactSelectedReservedUnits:totalUnits.nullable(),
  reportedReservedBudget:units.nullable(),
  reconciliationResidual:z.number().int().min(-40_000_000_000).max(40_000_000_000).nullable(),
  reconciliationState:z.enum(["not_comparable","invalid_reported_budget","matches","difference"]),
  coveragePercent:z.number().min(0).max(100),
});
type Findings=z.infer<typeof CapacitySnapshotFindings>;
export function assessCapacitySnapshot(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
  const s=CapacitySnapshotInput.parse(raw);
  const functions=[...s.functions].sort((a,b)=>compare(a.alias,b.alias));
  const selected=functions.length,unknown=functions.filter(r=>r.state==="unknown").length,known=selected-unknown;
  const reserved=functions.filter(r=>r.state==="reserved").length;
  const counts={selected,known,reserved,notConfigured:known-reserved,unknown,zeroReserved:functions.filter(r=>r.state==="reserved"&&r.reservedUnits===0).length};
  const observedReservedUnits=known?functions.reduce((n,r)=>n+(r.reservedUnits??0),0):null;
  const exactSelectedReservedUnits=unknown?null:observedReservedUnits;
  const budgetKnown=s.quota!==null&&s.reportedUnreserved!==null;
  const invalidBudget=budgetKnown&&s.reportedUnreserved!>s.quota!;
  const reportedReservedBudget=budgetKnown&&!invalidBudget?s.quota!-s.reportedUnreserved!:null;
  const reconciliationResidual=s.inventoryState==="complete"&&exactSelectedReservedUnits!==null&&reportedReservedBudget!==null?reportedReservedBudget-exactSelectedReservedUnits:null;
  const reconciliationState:Findings["reconciliationState"]=invalidBudget?"invalid_reported_budget":reconciliationResidual===null?"not_comparable":reconciliationResidual===0?"matches":"difference";
  const findings=CapacitySnapshotFindings.parse({
    inventoryState:s.inventoryState,allocationBasis:s.allocationBasis,quota:s.quota,reportedUnreserved:s.reportedUnreserved,
    functions,counts,observedReservedUnits,exactSelectedReservedUnits,reportedReservedBudget,reconciliationResidual,reconciliationState,coveragePercent:pct(known,selected),
  });
  if(!known)return {kind:"not_scored",reason:"insufficient_evidence",findings};
  const coverage=known/selected;
  const partial=s.inventoryState!=="complete"||unknown>0||!budgetKnown;
  const review=invalidBudget||reconciliationState==="difference";
  return snapshotReport({
    tool:CAPACITY_SNAPSHOT_TOOL,scope:{scope:s.scopeAlias,captured_at:s.capturedAt,source:"operator-supplied normalized reserved capacity"},
    decision:{verdict:review?"reported_budget_review":partial?"partial_capacity_observations":"observed_budget_reconciles",
      headline:known+" / "+selected+" selected reservation states known; observed reserved units "+observedReservedUnits+".",
      score:findings.coveragePercent,score_semantics:"Known reservation states / selected functions (%), not utilization or free execution capacity.",
      confidence:coverage,counts,rationale:["Within the attested reserved-only partition, reported reserved budget is quota minus reported unreserved allocation when both are known and consistent. Reconcile only with a complete declared inventory and all states known. Provisioned allocations are not added to this sum."]},
    sources:[{source:"supplied_reservation_states",status:partial||review?"degraded":"ok",records:selected}],
    degraded:partial||review?[{source:"supplied_reservation_states",code:"partial_data",reason:review?"Supplied budget and inventory require consistency review.":"Some scope or allocation observations are incomplete.",impact:"No account-wide capacity or utilization inference.",confidence_penalty:1-coverage}]:[],
    affected:[],impact:"Declared allocation accounting only; no runtime utilization, throttling, or cost estimate.",
    skillPath:"packages/aws-lambda/src/tools/tl_concurrency_capacity_planner/MIGRATION.md",
    rules:["Use one operator-attested reserved-only allocation partition and capture time; do not substitute live available capacity or raw provider fields of another basis.","Unknown is not unconfigured; reserved zero is an explicit configuration.","No provider discovery, quota changes or live capacity claims."],
    findings,nextAction:partial||review?{action:"Review the supplied allocation accounting and complete missing observations.",why:"Allocation metadata does not establish actual available execution capacity."}:undefined,
  },now);
}
