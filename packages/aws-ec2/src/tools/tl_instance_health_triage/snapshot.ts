// Pure analysis of operator-supplied normalized check states, not an EC2 probe.
import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const EC2_STATUS_SNAPSHOT_TOOL="aws_ec2_status_check_snapshot";
const status=z.enum(["ok","impaired","unknown"]);
const row=z.strictObject({
  alias:observationId,
  instanceState:z.enum(["running","not_running","unknown"]),
  systemCheck:status,guestCheck:status,storageCheck:status,
});
export const Ec2StatusSnapshotInput=z.strictObject({
  scopeAlias:observationId,capturedAt:epochSeconds,
  selectionState:z.enum(["complete","partial"]),
  observations:z.array(row).min(1).max(24),
}).superRefine((s,ctx)=>{
  if(new Set(s.observations.map(r=>r.alias)).size!==s.observations.length)ctx.addIssue({code:"custom",message:"Duplicate selected alias"});
});
const check=z.enum(["observed_impaired_check","observed_selected_checks_ok","checks_incomplete","not_running","instance_state_unknown"]);
const n=z.number().int().nonnegative();
export const Ec2StatusSnapshotFindings=z.strictObject({
  selectionState:Ec2StatusSnapshotInput.shape.selectionState,
  observations:z.array(row.extend({check})).max(24),
  counts:z.strictObject({selected:n,comparable:n,impaired:n,observedOk:n,incomplete:n,notRunning:n,unknownState:n}),
  impairedSharePercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof Ec2StatusSnapshotFindings>;
type Row=Findings["observations"][number];
export function assessEc2StatusSnapshot(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
  const s=Ec2StatusSnapshotInput.parse(raw);
  const observations=s.observations.map<Row>(r=>{
    const states=[r.systemCheck,r.guestCheck,r.storageCheck];
    const check:Row["check"]=r.instanceState==="not_running"?"not_running":
      r.instanceState==="unknown"?"instance_state_unknown":
      states.includes("impaired")?"observed_impaired_check":
      states.every(x=>x==="ok")?"observed_selected_checks_ok":"checks_incomplete";
    return {...r,check};
  }).sort((a,b)=>compare(a.alias,b.alias));
  const impaired=observations.filter(r=>r.check==="observed_impaired_check").length;
  const observedOk=observations.filter(r=>r.check==="observed_selected_checks_ok").length;
  const comparable=impaired+observedOk,selected=observations.length;
  const counts={selected,comparable,impaired,observedOk,
    incomplete:observations.filter(r=>r.check==="checks_incomplete").length,
    notRunning:observations.filter(r=>r.check==="not_running").length,
    unknownState:observations.filter(r=>r.check==="instance_state_unknown").length};
  const findings=Ec2StatusSnapshotFindings.parse({
    selectionState:s.selectionState,observations,counts,impairedSharePercent:comparable?pct(impaired,comparable):null,
  });
  if(findings.impairedSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
  const coverage=comparable/selected,partial=s.selectionState!=="complete"||comparable!==selected;
  const affected=observations.filter(r=>r.check==="observed_impaired_check").map(r=>r.alias);
  return snapshotReport({
    tool:EC2_STATUS_SNAPSHOT_TOOL,scope:{scope:s.scopeAlias,captured_at:s.capturedAt,source:"operator-supplied selected instance check states"},
    decision:{verdict:partial?"partial_check_observations":impaired?"observed_impaired_checks":"no_impaired_selected_checks_observed",
      headline:impaired+" / "+comparable+" comparable selected running-instance checks include an observed impairment.",
      score:findings.impairedSharePercent,score_semantics:"Impaired / comparable selected running-instance observations (%); not health probability or root cause.",
      confidence:coverage,counts,rationale:["A known impaired check is retained even when another check is unknown. All checks must be known ok for an observed-ok result. Not-running and unknown instance states are not assessed as impaired or healthy."]},
    sources:[{source:"supplied_instance_check_states",status:partial?"degraded":"ok",records:selected}],
    degraded:partial?[{source:"supplied_instance_check_states",code:"partial_data",reason:"Selected instance states or checks are incomplete.",impact:"No account-wide health, cause or availability inference.",confidence_penalty:1-coverage}]:[],
    affected,impact:"Selected check observations only; underlying cause, network impact, actual availability and remediation eligibility are unknown.",
    skillPath:"packages/aws-ec2/src/tools/tl_instance_health_triage/MIGRATION.md",
    rules:["Use only synthetic or normalized aliases, no instance IDs, addresses, hostnames or tags.","These check categories are operator supplied, not retrieved or attested from EC2.","No monitoring, network discovery, remediation commands or changes."],
    findings,nextAction:partial||impaired?{action:"Review the supplied check observations and missing evidence.",why:"A check state alone does not establish cause or the appropriate operational response."}:undefined,
  },now);
}
