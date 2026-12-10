// Arithmetic review of supplied normalized storage observations only.
import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const STORAGE_HEADROOM_SNAPSHOT_TOOL="aws_rds_storage_headroom_snapshot";
const mib=z.number().int().min(0).max(1_000_000_000);
const count=z.number().int().nonnegative();
const observation=z.strictObject({alias:observationId,capacityMiB:mib.nullable(),freeMiB:mib.nullable()});
export const StorageHeadroomSnapshotInput=z.strictObject({
  scopeAlias:observationId,capturedAt:epochSeconds,
  basis:z.literal("matching_usable_capacity_and_free_mib"),
  selectionState:z.enum(["complete","partial"]),
  reviewBelowOrAtPercent:z.number().int().min(1).max(100),
  observations:z.array(observation).min(1).max(32),
}).superRefine((s,ctx)=>{
  if(new Set(s.observations.map(r=>r.alias)).size!==s.observations.length)ctx.addIssue({code:"custom",message:"Duplicate observation alias"});
});
const check=z.enum(["unknown","inconsistent_observations","zero_capacity","at_or_below_review_threshold","above_review_threshold"]);
export const StorageHeadroomSnapshotFindings=z.strictObject({
  basis:StorageHeadroomSnapshotInput.shape.basis,selectionState:StorageHeadroomSnapshotInput.shape.selectionState,
  reviewBelowOrAtPercent:StorageHeadroomSnapshotInput.shape.reviewBelowOrAtPercent,
  observations:z.array(observation.extend({check,freePercent:z.number().min(0).max(100).nullable(),usedMiB:mib.nullable()})).max(32),
  counts:z.strictObject({selected:count,comparable:count,unknown:count,inconsistent:count,zeroCapacity:count,atOrBelowThreshold:count,aboveThreshold:count}),
  reviewSharePercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof StorageHeadroomSnapshotFindings>;
type Row=Findings["observations"][number];
export function assessStorageHeadroomSnapshot(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
  const s=StorageHeadroomSnapshotInput.parse(raw);
  const observations=s.observations.map<Row>(r=>{
    const capacity=r.capacityMiB,free=r.freeMiB,unscored={...r,freePercent:null,usedMiB:null};
    if(capacity===null||free===null)return {...unscored,check:"unknown"};
    if(free>capacity)return {...unscored,check:"inconsistent_observations"};
    if(capacity===0)return {...unscored,check:"zero_capacity"};
    return {...r,freePercent:pct(free,capacity),usedMiB:capacity-free,
      check:free*100<=capacity*s.reviewBelowOrAtPercent?"at_or_below_review_threshold":"above_review_threshold"};
  }).sort((a,b)=>compare(a.alias,b.alias));
  const selected=observations.length,comparable=observations.filter(r=>r.freePercent!==null).length;
  const atOrBelowThreshold=observations.filter(r=>r.check==="at_or_below_review_threshold").length;
  const counts={selected,comparable,atOrBelowThreshold,aboveThreshold:comparable-atOrBelowThreshold,
    unknown:observations.filter(r=>r.check==="unknown").length,inconsistent:observations.filter(r=>r.check==="inconsistent_observations").length,
    zeroCapacity:observations.filter(r=>r.check==="zero_capacity").length};
  const findings=StorageHeadroomSnapshotFindings.parse({
    basis:s.basis,selectionState:s.selectionState,reviewBelowOrAtPercent:s.reviewBelowOrAtPercent,observations,counts,
    reviewSharePercent:comparable?pct(atOrBelowThreshold,comparable):null,
  });
  if(findings.reviewSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
  const coverage=comparable/selected,partial=s.selectionState!=="complete"||comparable!==selected;
  const affected=observations.filter(r=>r.check==="at_or_below_review_threshold"||r.check==="inconsistent_observations").map(r=>r.alias);
  return snapshotReport({
    tool:STORAGE_HEADROOM_SNAPSHOT_TOOL,scope:{scope:s.scopeAlias,captured_at:s.capturedAt,source:"supplied normalized storage capacity and free space"},
    decision:{verdict:partial?"partial_storage_observations":affected.length?"observed_low_headroom":"observed_above_headroom_threshold",
      headline:atOrBelowThreshold+" / "+comparable+" comparable selected storage observations meet the supplied low-headroom review threshold.",
      score:findings.reviewSharePercent,score_semantics:"At or below supplied free-space threshold / comparable selected observations (%); not outage probability or growth forecast.",
      confidence:coverage,counts,rationale:["Use matching usable capacity and free space for one supplied observation basis. Unknown, inconsistent and zero-capacity pairs do not enter the denominator. Threshold comparison precedes display rounding."]},
    sources:[{source:"supplied_storage_observations",status:partial?"degraded":"ok",records:selected}],
    degraded:partial?[{source:"supplied_storage_observations",code:"partial_data",reason:"Incomplete selected sample or non-comparable capacity observations.",impact:"No extrapolation beyond comparable pairs.",confidence_penalty:1-coverage}]:[],
    affected,impact:"Descriptive supplied storage headroom only; actual storage health, growth, availability and capacity changes are not assessed.",
    skillPath:"packages/aws-rds/src/tools/tl_db_instance_health/MIGRATION.md",
    rules:["Supply matching normalized usable capacity and free space in integer MiB at the same capture time.","Do not infer free space from allocation metadata alone or aggregate possibly overlapping volumes.","No endpoints, network settings, resource discovery, AWS calls or changes."],
    findings,nextAction:partial||affected.length?{action:"Review the supplied capacity evidence and its measurement basis.",why:"A single headroom observation cannot justify a sizing or availability decision."}:undefined,
  },now);
}
