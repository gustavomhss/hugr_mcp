// Descriptive utilization ratios for normalized selected observations.
import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const CONNECTION_UTILIZATION_SNAPSHOT_TOOL="supabase_connection_utilization_snapshot";
const units=z.number().int().min(0).max(1_000_000_000);
const threshold=z.number().int().min(1).max(100);
const row=z.strictObject({
  alias:observationId,observedConnections:units.nullable(),capacity:units.nullable(),
});
export const ConnectionUtilizationSnapshotInput=z.strictObject({
  scopeAlias:observationId,capturedAt:epochSeconds,
  measurementBasis:z.enum(["client_connections","server_connections"]).describe("One comparable measurement basis across all supplied rows; do not mix client and server counts."),
  selectionState:z.enum(["complete","partial"]),reviewAtPercent:threshold,
  observations:z.array(row).min(1).max(32),
}).superRefine((s,ctx)=>{
  if(new Set(s.observations.map(r=>r.alias)).size!==s.observations.length)ctx.addIssue({code:"custom",message:"Duplicate selected observation alias"});
});
const check=z.enum(["unknown","zero_capacity","zero_capacity_with_observed_connections","above_capacity","at_or_above_review_threshold","below_review_threshold"]);
const n=z.number().int().nonnegative();
export const ConnectionUtilizationSnapshotFindings=z.strictObject({
  measurementBasis:ConnectionUtilizationSnapshotInput.shape.measurementBasis,
  selectionState:ConnectionUtilizationSnapshotInput.shape.selectionState,reviewAtPercent:threshold,
  observations:z.array(row.extend({check,utilizationPercent:z.number().min(0).max(100_000_000_000).nullable()})).max(32),
  counts:z.strictObject({selected:n,comparable:n,unknown:n,zeroCapacity:n,zeroCapacityWithConnections:n,aboveCapacity:n,atOrAboveReviewThreshold:n,belowThreshold:n}),
  reviewSharePercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof ConnectionUtilizationSnapshotFindings>;
type Row=Findings["observations"][number];
export function assessConnectionUtilizationSnapshot(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
  const s=ConnectionUtilizationSnapshotInput.parse(raw);
  const observations=s.observations.map<Row>(r=>{
    const measured=r.observedConnections,capacity=r.capacity;
    if(measured===null||capacity===null)return {...r,check:"unknown",utilizationPercent:null};
    if(capacity===0)return {...r,check:measured>0?"zero_capacity_with_observed_connections":"zero_capacity",utilizationPercent:null};
    // Integer comparison avoids using rounded display percentages as decision thresholds.
    const check:Row["check"]=measured>capacity?"above_capacity":measured*100>=capacity*s.reviewAtPercent?"at_or_above_review_threshold":"below_review_threshold";
    return {...r,check,utilizationPercent:pct(measured,capacity)};
  }).sort((a,b)=>compare(a.alias,b.alias));
  const selected=observations.length;
  const comparable=observations.filter(r=>r.utilizationPercent!==null).length;
  const aboveCapacity=observations.filter(r=>r.check==="above_capacity").length;
  const atThreshold=observations.filter(r=>r.check==="at_or_above_review_threshold").length;
  const zeroCapacityWithConnections=observations.filter(r=>r.check==="zero_capacity_with_observed_connections").length;
  const zeroCapacity=observations.filter(r=>r.check==="zero_capacity").length+zeroCapacityWithConnections;
  const counts={selected,comparable,unknown:observations.filter(r=>r.check==="unknown").length,zeroCapacity,zeroCapacityWithConnections,
    aboveCapacity,atOrAboveReviewThreshold:aboveCapacity+atThreshold,belowThreshold:observations.filter(r=>r.check==="below_review_threshold").length};
  const findings=ConnectionUtilizationSnapshotFindings.parse({
    measurementBasis:s.measurementBasis,selectionState:s.selectionState,reviewAtPercent:s.reviewAtPercent,observations,counts,
    reviewSharePercent:comparable?pct(aboveCapacity+atThreshold,comparable):null,
  });
  if(findings.reviewSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
  const coverage=comparable/selected;
  const partial=s.selectionState!=="complete"||comparable!==selected;
  const affected=observations.filter(r=>r.check==="above_capacity"||r.check==="at_or_above_review_threshold"||r.check==="zero_capacity_with_observed_connections").map(r=>r.alias);
  return snapshotReport({
    tool:CONNECTION_UTILIZATION_SNAPSHOT_TOOL,scope:{scope:s.scopeAlias,captured_at:s.capturedAt,source:"operator-supplied normalized connection counts and capacities"},
    decision:{verdict:partial?"partial_utilization_observations":affected.length?"observed_capacity_review":"observed_below_review_threshold",
      headline:counts.atOrAboveReviewThreshold+" / "+comparable+" comparable observations meet or exceed the supplied utilization review threshold.",
      score:findings.reviewSharePercent,score_semantics:"At or above threshold / comparable positive-capacity observations (%); not root cause or availability.",
      confidence:coverage,counts,rationale:["Each ratio uses a matching supplied count and positive capacity. Zero capacity is not a denominator. Threshold decisions use integer comparisons before rounding. No summation across pools or causal classification."]},
    sources:[{source:"supplied_connection_observations",status:partial?"degraded":"ok",records:selected}],
    degraded:partial?[{source:"supplied_connection_observations",code:"partial_data",reason:"Incomplete selection, missing values or zero-capacity denominators.",impact:"Comparison describes only comparable supplied rows.",confidence_penalty:1-coverage}]:[],
    affected,impact:"Descriptive connection utilization only; no connection leak, outage, latency or sizing recommendation.",
    skillPath:"packages/supabase/src/tools/tl_connection_pool_diagnostics/MIGRATION.md",
    rules:["Use comparable observations for the declared single client or server basis and capture time.","Never combine unlike capacities or interpret missing observations as zero.","No network endpoints, queries, resource lookup or configuration changes."],
    findings,nextAction:partial||affected.length?{action:"Review the normalized measurement basis and complete the missing observations.",why:"Utilization alone does not establish the cause or the appropriate configuration change."}:undefined,
  },now);
}
