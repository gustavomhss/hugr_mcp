import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";

export const RECOVERY_SNAPSHOT_TOOL="pd_service_recovery_snapshot";
const state=z.enum(["operational","impacted","unknown"]);
const service=z.strictObject({alias:observationId,kind:z.enum(["business","technical"]),before:state,after:state});
export const RecoverySnapshotInput=z.strictObject({
  cohortAlias:observationId,beforeAt:epochSeconds,afterAt:epochSeconds,
  services:z.array(service).min(1).max(40),
}).superRefine((s,ctx)=>{
  if(s.beforeAt>=s.afterAt)ctx.addIssue({code:"custom",message:"Before observation must precede after observation"});
  if(new Set(s.services.map(r=>r.alias)).size!==s.services.length)ctx.addIssue({code:"custom",message:"Duplicate service alias"});
});
const transition=z.enum(["recovered","still_impacted","newly_impacted","remained_operational","unknown"]);
const count=z.number().int().nonnegative();
export const RecoverySnapshotFindings=z.strictObject({
  services:z.array(service.extend({transition})).max(40),
  counts:z.strictObject({
    selected:count,knownPairs:count,priorImpacted:count,comparablePriorImpacted:count,
    recovered:count,stillImpacted:count,priorImpactedAfterUnknown:count,newlyImpacted:count,
    currentImpacted:count,currentUnknown:count,priorUnknown:count,
  }),
  recoveredSharePercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof RecoverySnapshotFindings>;
type Row=Findings["services"][number];

/** Two observations of the same explicitly supplied cohort. No service
 * topology, account inventory, incident causation or all-clear inference.
 */
export function assessRecoverySnapshot(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
  const s=RecoverySnapshotInput.parse(raw);
  const services=s.services.map<Row>(r=>({...r,transition:
    r.before==="unknown"||r.after==="unknown"?"unknown":
    r.before==="impacted"?(r.after==="operational"?"recovered":"still_impacted"):
    r.after==="impacted"?"newly_impacted":"remained_operational",
  })).sort((a,b)=>compare(a.alias,b.alias));
  const selected=services.length,knownPairs=services.filter(r=>r.transition!=="unknown").length;
  const priorImpacted=services.filter(r=>r.before==="impacted").length;
  const recovered=services.filter(r=>r.transition==="recovered").length,stillImpacted=services.filter(r=>r.transition==="still_impacted").length;
  const comparablePriorImpacted=recovered+stillImpacted;
  const affected=services.filter(r=>r.after==="impacted").map(r=>r.alias);
  const counts={selected,knownPairs,priorImpacted,comparablePriorImpacted,recovered,stillImpacted,
    priorImpactedAfterUnknown:priorImpacted-comparablePriorImpacted,newlyImpacted:services.filter(r=>r.transition==="newly_impacted").length,
    currentImpacted:affected.length,currentUnknown:services.filter(r=>r.after==="unknown").length,priorUnknown:services.filter(r=>r.before==="unknown").length};
  const findings=RecoverySnapshotFindings.parse({services,counts,recoveredSharePercent:comparablePriorImpacted?pct(recovered,comparablePriorImpacted):null});
  if(findings.recoveredSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
  const coverage=knownPairs/selected;
  return snapshotReport({
    tool:RECOVERY_SNAPSHOT_TOOL,scope:{cohort:s.cohortAlias,before_at:s.beforeAt,after_at:s.afterAt,source:"operator-supplied service status pairs"},
    decision:{verdict:knownPairs!==selected?"partial_recovery_observations":affected.length?"impact_remains_observed":"observed_recovery_in_selected_cohort",
      headline:recovered+" / "+comparablePriorImpacted+" comparable previously impacted services are now observed operational.",
      score:findings.recoveredSharePercent,score_semantics:"Recovered / comparable previously impacted selected services (%); not fleet recovery.",
      confidence:coverage,counts,
      rationale:["Only services observed impacted before can count as recovered. Unknown statuses are excluded from transitions. Coverage is known pairs / selected."]},
    sources:[{source:"supplied_status_pairs",status:knownPairs!==selected?"degraded":"ok",records:selected}],
    degraded:knownPairs!==selected?[{source:"supplied_status_pairs",code:"partial_data",reason:"Some selected services lack a before or after status.",impact:"Recovery cannot be established for unknown transitions.",confidence_penalty:1-coverage}]:[],
    affected,impact:"Supplied after-status observations only; no causal or fleet-wide impact claim.",
    skillPath:"packages/pagerduty/src/tools/tl_incident_health_snapshot/MIGRATION.md",
    rules:["Compare the same selected service aliases at two observation times.","No service topology or incident causation inference.","Do not issue an all-clear or mutate provider state."],
    findings,nextAction:affected.length||knownPairs!==selected?{action:"Review current impact and obtain missing service observations.",why:"A selected cohort cannot certify full service recovery."}:undefined,
  },now);
}
