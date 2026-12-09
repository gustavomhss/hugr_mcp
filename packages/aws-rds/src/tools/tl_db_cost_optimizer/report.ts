// Staged canonical publication of a selected RDS configuration assessment.
// No production registry entry is added here. An absent score is an explicit
// non-publication outcome, never a fabricated healthy or zero-risk result.
import { z } from "zod";
import { prepareQualifiedEnvelope, type HugrEnvelope } from "@hugr-datadog/shared/protocol";
import { assessCostSnapshot, CostAssessmentSchema, CostSnapshotSchema } from "./assessment.js";
import { collectCostSnapshot, type CostReader } from "./collection.js";

export const RDS_COST_TOOL = "aws_rds_db_cost_optimizer";
const sourceState=z.enum(["complete","partial","unavailable"]);
const gapSchema=z.strictObject({
  source:z.enum(["instances","reservations"]),
  code:z.enum(["access_denied","throttled","not_configured","not_found","timeout","upstream_error","partial_data","store_error"]),
  reason:z.string(),instanceId:z.string().optional(),
});
// The complete instance metadata lives in instances.records. Flag references
// carry the ID and rule only, so the same observed fields are not serialized
// twice. The analytical core still returns its richer internal assessment.
const FlagReferenceSchema=CostAssessmentSchema.shape.findings.element.pick({id:true,rule:true});
const PublishedAssessmentSchema=CostAssessmentSchema.extend({
  findings:z.array(FlagReferenceSchema).max(200),
});
export const RdsCostFindingsSchema=z.strictObject({
  assessment:PublishedAssessmentSchema,
  selectedInstances:z.array(z.string()).min(1).max(10),
  instances:CostSnapshotSchema.shape.instances,
  reservationContext:z.strictObject({
    enabled:z.boolean(),state:sourceState,
    observedRecords:z.number().int().nonnegative().max(100),
    observedActiveRecords:z.number().int().nonnegative().max(100),
  }),
  calls:z.strictObject({instance:z.number().int().nonnegative().max(10),reservation:z.number().int().nonnegative().max(4)}),
  gaps:z.array(gapSchema).max(32),
});
export type RdsCostFindings=z.infer<typeof RdsCostFindingsSchema>;
export type RdsCostReport=
  | {kind:"not_scored";reason:"no_assessable_observations";findings:RdsCostFindings}
  | {kind:"validated";envelope:HugrEnvelope<RdsCostFindings>;utf8Bytes:number};

/**
 * An explicit, host-selected region and instance set, not a fleet inventory.
 * Score = the observed flag share among assessable instances. Confidence =
 * assessable/selected fraction (coverage proxy, not statistical certainty).
 * Reservation context is ancillary and does not change that score.
 */
export async function buildRdsCostReport(
  scope:unknown, reader:CostReader, signal:AbortSignal, now:()=>Date=()=>new Date()
):Promise<RdsCostReport>{
  const collected=await collectCostSnapshot(scope,reader,signal);
  if(signal.aborted)throw new Error("cancelled");
  const {snapshot,gaps}=collected;
  const assessment=assessCostSnapshot(snapshot);
  const selectedInstances=[...collected.scope.instanceIds].sort();
  const findings=RdsCostFindingsSchema.parse({
    assessment:{...assessment,findings:assessment.findings.map(({id,rule})=>({id,rule}))},
    selectedInstances,instances:snapshot.instances,
    reservationContext:{enabled:collected.scope.includeReservations,state:snapshot.reservations.state,
      observedRecords:snapshot.reservations.records.length,
      observedActiveRecords:snapshot.reservations.records.filter(r=>r.active).length},
    calls:{instance:collected.instanceCalls,reservation:collected.reservationCalls},
    gaps,
  });
  if(assessment.reviewSharePercent===null)return {kind:"not_scored",reason:"no_assessable_observations",findings};
  const selected=selectedInstances.length;
  const coverage=Math.round(10000*assessment.fullyAssessableInstances/selected)/10000;
  const flaggedIds=[...new Set(assessment.findings.map(f=>f.id))].sort();
  const instanceGaps=gaps.some(g=>g.source==="instances");
  const reservationGaps=gaps.some(g=>g.source==="reservations");
  const envelope:HugrEnvelope<RdsCostFindings>={
    protocol:"hugr/1",tool:RDS_COST_TOOL,generated_at:now().toISOString(),
    scope:{region:collected.scope.region,selected_instances:selected,selection:"explicit host scope"},
    decision:{
      verdict:instanceGaps?"partial_observation":flaggedIds.length?"review_flags_observed":"no_review_flags_observed",
      headline:assessment.flaggedAssessableInstances+" of "+assessment.fullyAssessableInstances+" assessable selected instances have review flags",
      score:assessment.reviewSharePercent,
      score_semantics:"Flagged / assessable selected instances (%); not risk or savings.",
      confidence:coverage,
      counts:{selected,observed:assessment.observedInstances,assessable:assessment.fullyAssessableInstances,flagged_assessable:assessment.flaggedAssessableInstances,flagged_observed:flaggedIds.length},
      rationale:["Confidence is assessable / selected, not probability. See findings.assessment.limitations."],
    },
    onset:{detected:false,first_breach_at:null,last_breach_at:null,ongoing:false,duration_minutes:null,signal:null,source:null,method:"Configuration snapshot; no historical onset"},
    join:{keys:[],edges:[],correlations:[],sources:[
      {source:"rds_selected_instances",status:instanceGaps?"degraded":"ok",records:snapshot.instances.records.length},
      {source:"rds_reservation_context",status:!collected.scope.includeReservations?"skipped":reservationGaps?"degraded":"ok",records:snapshot.reservations.records.length},
    ]},
    memory:{key:"rds-cost-review",store:"disabled",previous_run_at:null,runs_seen:0,trend:"unknown",deltas:{},baseline:null,new_items:[],resolved_items:[],persisted:false},
    impact:{summary:flaggedIds.length+" flagged configurations; financial/operational impact unknown.",
      affected_count:flaggedIds.length,affected_resources:flaggedIds,blast_radius:{selected_instances:selected,operational_impact_known:false},estimated_cost_usd:null,cost_model:null},
    next_actions:flaggedIds.length?[{rank:1,priority:"info",action:"Review workload, compatibility and billing evidence.",why:"Flags alone cannot justify changes or savings.",command:"",api_call:"",mutating:false}]:[],
    degraded:gaps.map(g=>({source:g.source==="instances"?"rds_selected_instances":"rds_reservation_context",code:g.code,
      reason:g.reason+(g.instanceId?" Instance: "+g.instanceId:""),
      impact:g.source==="instances"?"Selection incomplete.":"Reservation context only; score unchanged.",
      confidence_penalty:g.source==="instances"?1/selected:0})),
    skill:{skill:"rds-cost-review",version:"1",path:"packages/aws-rds/src/tools/tl_db_cost_optimizer/MIGRATION.md",
      rules:["Review only; no fleet extrapolation or automatic changes."],
      interpret:["Join flags to instances.records by id. See assessment.limitations."]},
    findings,
  };
  const prepared=prepareQualifiedEnvelope(RDS_COST_TOOL,envelope,RdsCostFindingsSchema);
  if(!prepared.ok)throw new Error("rds_cost_publication_"+prepared.reason);
  return {kind:"validated",envelope:prepared.envelope,utf8Bytes:prepared.utf8Bytes};
}
