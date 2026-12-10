// Evidence of supplied drain configuration and probes; no endpoint access.
import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const LOG_DRAIN_SNAPSHOT_TOOL="vercel_log_drain_evidence_snapshot";
const entry=z.strictObject({
  alias:observationId,configState:z.enum(["complete","partial","unavailable"]),
  enabledState:z.enum(["enabled","disabled","unknown"]),
  sourceState:z.enum(["present","none","unknown"]),
  probeState:z.enum(["observed_success","observed_failure","not_tested","unknown"]),
});
export const LogDrainEvidenceInput=z.strictObject({
  scopeAlias:observationId,capturedAt:epochSeconds,selectionState:z.enum(["complete","partial"]),
  drains:z.array(entry).min(1).max(24),
}).superRefine((s,ctx)=>{
  if(new Set(s.drains.map(r=>r.alias)).size!==s.drains.length)ctx.addIssue({code:"custom",message:"Duplicate selected drain alias"});
  if(s.drains.some(r=>r.configState==="unavailable"&&(r.enabledState!=="unknown"||r.sourceState!=="unknown"||r.probeState!=="unknown")))
    ctx.addIssue({code:"custom",message:"Unavailable evidence must not contain asserted configuration or delivery probe states"});
});
const review=z.enum(["observed_probe_failure","observed_disabled","observed_no_sources","observed_positive_probe","incomplete_evidence"]);
const n=z.number().int().nonnegative();
export const LogDrainEvidenceFindings=z.strictObject({
  selectionState:LogDrainEvidenceInput.shape.selectionState,
  drains:z.array(entry.extend({review})).max(24),
  counts:z.strictObject({selected:n,comparable:n,reviewFlags:n,positiveProbes:n,unresolved:n,probeFailures:n,disabled:n,noSources:n}),
  reviewSharePercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof LogDrainEvidenceFindings>;
type Row=Findings["drains"][number];
export function assessLogDrainEvidenceSnapshot(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
  const s=LogDrainEvidenceInput.parse(raw);
  const drains=s.drains.map<Row>(r=>{
    const review:Row["review"]=r.probeState==="observed_failure"?"observed_probe_failure":
      r.enabledState==="disabled"?"observed_disabled":
      r.sourceState==="none"?"observed_no_sources":
      r.configState==="complete"&&r.enabledState==="enabled"&&r.sourceState==="present"&&r.probeState==="observed_success"?
        "observed_positive_probe":"incomplete_evidence";
    return {...r,review};
  }).sort((a,b)=>compare(a.alias,b.alias));
  const selected=drains.length,positiveProbes=drains.filter(r=>r.review==="observed_positive_probe").length;
  const probeFailures=drains.filter(r=>r.review==="observed_probe_failure").length;
  const disabled=drains.filter(r=>r.review==="observed_disabled").length;
  const noSources=drains.filter(r=>r.review==="observed_no_sources").length;
  const reviewFlags=probeFailures+disabled+noSources,comparable=reviewFlags+positiveProbes;
  const counts={selected,comparable,reviewFlags,positiveProbes,
    unresolved:selected-comparable,probeFailures,disabled,noSources};
  const findings=LogDrainEvidenceFindings.parse({
    selectionState:s.selectionState,drains,counts,reviewSharePercent:comparable?pct(reviewFlags,comparable):null,
  });
  if(findings.reviewSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
  const coverage=comparable/selected,partial=s.selectionState!=="complete"||comparable!==selected;
  const affected=drains.filter(r=>r.review==="observed_probe_failure"||r.review==="observed_disabled"||r.review==="observed_no_sources").map(r=>r.alias);
  return snapshotReport({
    tool:LOG_DRAIN_SNAPSHOT_TOOL,scope:{scope:s.scopeAlias,captured_at:s.capturedAt,source:"operator-supplied normalized drain configuration and probe states"},
    decision:{verdict:partial?"partial_drain_evidence":reviewFlags?"observed_drain_review_flags":"observed_positive_probe_evidence",
      headline:reviewFlags+" / "+comparable+" comparable selected drain observations have explicit review flags.",
      score:findings.reviewSharePercent,score_semantics:"Observed review flags / comparable selected drain observations (%); not delivery reliability or health.",
      confidence:coverage,counts,rationale:["Config disabled, no sources or an observed probe failure are review evidence. A positive probe is not proof of ongoing delivery. Not-tested and unknown are not successful probes."]},
    sources:[{source:"supplied_drain_states",status:partial?"degraded":"ok",records:selected}],
    degraded:partial?[{source:"supplied_drain_states",code:"partial_data",reason:"Selected drain configuration or observed probe evidence incomplete.",impact:"No fleet or ongoing-delivery inference.",confidence_penalty:1-coverage}]:[],
    affected,impact:"Selected normalized evidence only; continuous delivery, destination health, authentication and log completeness unknown.",
    skillPath:"packages/vercel/src/tools/tl_log_drain_health_check/MIGRATION.md",
    rules:["No endpoint URLs, hostnames, tokens, authentication headers or actual drain identifiers.","Probe labels are supplied observations, not checks executed by this tool.","No configuration updates, provider calls, log inspection or changes."],
    findings,nextAction:partial||reviewFlags?{action:"Review supplied configuration and observed probe evidence.",why:"A point-in-time observation does not establish continuous log delivery or its failure cause."}:undefined,
  },now);
}
