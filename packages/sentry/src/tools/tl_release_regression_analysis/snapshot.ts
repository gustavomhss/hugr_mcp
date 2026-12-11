// Descriptive arithmetic on supplied aggregate issue observations, not release attribution.
import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const TOOL="sentry_release_issue_delta_snapshot";
const n=z.number().int().min(0).max(1_000_000_000);
const total=z.number().int().min(0).max(24_000_000_000);
const signed=z.number().int().min(-1_000_000_000).max(1_000_000_000);
const row=z.strictObject({alias:observationId,state:z.enum(["complete","partial","unavailable"]),newIssues:n.nullable(),resolvedIssues:n.nullable()});
export const ReleaseIssueDeltaInput=z.strictObject({
 scopeAlias:observationId,windowStart:epochSeconds,windowEnd:epochSeconds,selectionState:z.enum(["complete","partial"]),basis:z.literal("supplied_comparable_distinct_issue_observation_counts"),rows:z.array(row).min(1).max(24),
}).superRefine((s,ctx)=>{
 if(s.windowEnd<=s.windowStart||new Set(s.rows.map(r=>r.alias)).size!==s.rows.length)ctx.addIssue({code:"custom",message:"Invalid window or duplicate alias"});
 for(const r of s.rows)if((r.state==="complete"&&(r.newIssues===null||r.resolvedIssues===null))||(r.state==="unavailable"&&(r.newIssues!==null||r.resolvedIssues!==null)))ctx.addIssue({code:"custom",message:"Inconsistent observation state"});
});
export const ReleaseIssueDeltaFindings=z.strictObject({
 basis:ReleaseIssueDeltaInput.shape.basis,selectionState:ReleaseIssueDeltaInput.shape.selectionState,
 rows:z.array(row.extend({delta:signed.nullable(),check:z.enum(["positive_delta","negative_delta","balanced","incomplete"])})).max(24),
 counts:z.strictObject({selected:n,comparable:n,incomplete:n,positive:n,negative:n,balanced:n}),
 totals:z.strictObject({newIssues:total,resolvedIssues:total,positiveDelta:total,negativeMagnitude:total,netDelta:z.number().int().min(-24_000_000_000).max(24_000_000_000)}),
 positiveSharePercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof ReleaseIssueDeltaFindings>;
export function assessReleaseIssueDelta(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
 const s=ReleaseIssueDeltaInput.parse(raw);
 const rows=s.rows.map(r=>{
  if(r.state!=="complete"||r.newIssues===null||r.resolvedIssues===null)return {...r,delta:null,check:"incomplete" as const};
  const delta=r.newIssues-r.resolvedIssues;
  return {...r,delta,check:delta===0?"balanced" as const:delta>0?"positive_delta" as const:"negative_delta" as const};
 }).sort((a,b)=>compare(a.alias,b.alias));
 const comparableRows=rows.filter(r=>r.delta!==null);
 const comparable=comparableRows.length,positive=rows.filter(r=>r.check==="positive_delta").length,negative=rows.filter(r=>r.check==="negative_delta").length;
 const counts={selected:rows.length,comparable,incomplete:rows.length-comparable,positive,negative,balanced:comparable-positive-negative};
 const totals={newIssues:comparableRows.reduce((v,r)=>v+r.newIssues!,0),resolvedIssues:comparableRows.reduce((v,r)=>v+r.resolvedIssues!,0),positiveDelta:comparableRows.reduce((v,r)=>v+Math.max(0,r.delta!),0),negativeMagnitude:comparableRows.reduce((v,r)=>v+Math.max(0,-r.delta!),0),netDelta:comparableRows.reduce((v,r)=>v+r.delta!,0)};
 const findings=ReleaseIssueDeltaFindings.parse({basis:s.basis,selectionState:s.selectionState,rows,counts,totals,positiveSharePercent:comparable?pct(positive,comparable):null});
 if(findings.positiveSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
 const coverage=comparable/counts.selected,partial=s.selectionState!=="complete"||counts.incomplete>0;
 return snapshotReport({
 tool:TOOL,scope:{scope:s.scopeAlias,window_start:s.windowStart,window_end:s.windowEnd,source:"supplied anonymous aggregate issue observation counts"},
 decision:{verdict:partial?"partial_issue_delta_observations":"observed_issue_count_delta",headline:positive+" / "+comparable+" comparable supplied cohorts have more observed new issues than resolved issues.",score:findings.positiveSharePercent,score_semantics:"Positive count-difference cohorts / comparable supplied cohorts (%); not regression probability, backlog movement or release approval.",confidence:coverage,counts,rationale:["Subtract supplied resolved counts from supplied new counts using comparable observation definitions. The two count populations may overlap; the difference is descriptive and does not reconstruct backlog transitions."]},
 sources:[{source:"supplied_issue_count_pairs",status:partial?"degraded":"ok",records:rows.length}],
 degraded:partial?[{source:"supplied_issue_count_pairs",code:"partial_data",reason:"Incomplete selection or count observations.",impact:"No extrapolation beyond comparable cohorts.",confidence_penalty:1-coverage}]:[],
 affected:[],impact:"Descriptive count difference only; no release attribution, severity, root cause, backlog reconciliation or go/no-go conclusion.",
 skillPath:"packages/sentry/src/tools/tl_release_regression_analysis/MIGRATION.md",rules:["Use disjoint cohorts, a common observation window and consistent distinct issue-count definitions.","Positive and negative deltas remain separate; incomplete observations are not zeros.","No actual project, release or issue identifiers, raw errors, logs, provider calls or changes."],findings,
 },now);
}
