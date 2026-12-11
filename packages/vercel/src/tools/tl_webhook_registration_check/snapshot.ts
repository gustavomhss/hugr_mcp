// Pure arithmetic on supplied aggregate manifest set cardinalities.
import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const TOOL="vercel_subscription_manifest_overlap_snapshot";
const n=z.number().int().min(0).max(1_000_000_000);
const unionCount=z.number().int().min(0).max(2_000_000_000);
const total=z.number().int().min(0).max(48_000_000_000);
const row=z.strictObject({alias:observationId,state:z.enum(["complete","partial","unavailable"]),expectedCount:n.nullable(),observedCount:n.nullable(),commonCount:n.nullable()});
export const SubscriptionManifestOverlapInput=z.strictObject({
 scopeAlias:observationId,capturedAt:epochSeconds,selectionState:z.enum(["complete","partial"]),basis:z.literal("supplied_disjoint_ordinary_manifest_set_cardinalities"),rows:z.array(row).min(1).max(24),
}).superRefine((s,ctx)=>{
 if(new Set(s.rows.map(r=>r.alias)).size!==s.rows.length)ctx.addIssue({code:"custom",message:"Duplicate observation alias"});
 for(const r of s.rows){
  const values=[r.expectedCount,r.observedCount,r.commonCount];
  if((r.state==="complete"&&values.some(v=>v===null))||(r.state==="unavailable"&&values.some(v=>v!==null)))ctx.addIssue({code:"custom",message:"Inconsistent observation state"});
  if(r.commonCount!==null&&((r.expectedCount!==null&&r.commonCount>r.expectedCount)||(r.observedCount!==null&&r.commonCount>r.observedCount)))ctx.addIssue({code:"custom",message:"Intersection count exceeds a supplied set count"});
 }
});
export const SubscriptionManifestOverlapFindings=z.strictObject({
 basis:SubscriptionManifestOverlapInput.shape.basis,selectionState:SubscriptionManifestOverlapInput.shape.selectionState,
 rows:z.array(row.extend({unionCount:unionCount.nullable(),missingCount:n.nullable(),unexpectedCount:n.nullable(),mismatchCount:unionCount.nullable(),check:z.enum(["matched","different","empty_match","incomplete"])})).max(24),
 counts:z.strictObject({selected:n,comparable:n,incomplete:n,matched:n,different:n,emptyMatch:n}),
 totals:z.strictObject({expectedCount:total,observedCount:total,commonCount:total,unionCount:total,missingCount:total,unexpectedCount:total,mismatchCount:total}),
 observedMismatchSharePercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof SubscriptionManifestOverlapFindings>;
export function assessSubscriptionManifestOverlap(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
 const s=SubscriptionManifestOverlapInput.parse(raw);
 const rows=s.rows.map(r=>{
  if(r.state!=="complete"||r.expectedCount===null||r.observedCount===null||r.commonCount===null)return {...r,unionCount:null,missingCount:null,unexpectedCount:null,mismatchCount:null,check:"incomplete" as const};
  const missingCount=r.expectedCount-r.commonCount,unexpectedCount=r.observedCount-r.commonCount,unionCount=r.expectedCount+r.observedCount-r.commonCount,mismatchCount=missingCount+unexpectedCount;
  return {...r,unionCount,missingCount,unexpectedCount,mismatchCount,check:unionCount===0?"empty_match" as const:mismatchCount===0?"matched" as const:"different" as const};
 }).sort((a,b)=>compare(a.alias,b.alias));
 const comparableRows=rows.filter(r=>r.check!=="incomplete");
 const counts={selected:rows.length,comparable:comparableRows.length,incomplete:rows.length-comparableRows.length,matched:rows.filter(r=>r.check==="matched").length,different:rows.filter(r=>r.check==="different").length,emptyMatch:rows.filter(r=>r.check==="empty_match").length};
 const totals={expectedCount:comparableRows.reduce((v,r)=>v+r.expectedCount!,0),observedCount:comparableRows.reduce((v,r)=>v+r.observedCount!,0),commonCount:comparableRows.reduce((v,r)=>v+r.commonCount!,0),unionCount:comparableRows.reduce((v,r)=>v+r.unionCount!,0),missingCount:comparableRows.reduce((v,r)=>v+r.missingCount!,0),unexpectedCount:comparableRows.reduce((v,r)=>v+r.unexpectedCount!,0),mismatchCount:comparableRows.reduce((v,r)=>v+r.mismatchCount!,0)};
 const findings=SubscriptionManifestOverlapFindings.parse({basis:s.basis,selectionState:s.selectionState,rows,counts,totals,observedMismatchSharePercent:totals.unionCount?pct(totals.mismatchCount,totals.unionCount):null});
 if(findings.observedMismatchSharePercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
 const coverage=counts.comparable/counts.selected,partial=s.selectionState!=="complete"||counts.incomplete>0;
 return snapshotReport({
 tool:TOOL,scope:{scope:s.scopeAlias,captured_at:s.capturedAt,source:"supplied anonymous aggregate manifest set cardinalities"},
 decision:{verdict:partial?"partial_manifest_overlap_observations":"observed_manifest_overlap",headline:totals.mismatchCount+" / "+totals.unionCount+" supplied comparable union members belong to only one of their paired manifests.",score:findings.observedMismatchSharePercent,score_semantics:"Sum of symmetric-difference counts / sum of union counts for comparable disjoint supplied cohorts (%); not a registration, routing or delivery diagnosis.",confidence:coverage,counts,rationale:["Use independently supplied intersection cardinalities. Equal total set sizes alone do not establish overlap; missing and unexpected counts remain separate. Empty pairs provide no union members."]},
 sources:[{source:"supplied_manifest_cardinalities",status:partial?"degraded":"ok",records:rows.length}],
 degraded:partial?[{source:"supplied_manifest_cardinalities",code:"partial_data",reason:"Incomplete selection or set cardinalities.",impact:"No overlap inference for incomplete observations.",confidence_penalty:1-coverage}]:[],
 affected:[],impact:"Descriptive aggregate set comparison only; no actual registration, endpoint, event subscription, delivery, compliance or operational conclusion.",
 skillPath:"packages/vercel/src/tools/tl_webhook_registration_check/MIGRATION.md",rules:["Supply anonymous disjoint cohorts of ordinary manifest entries with comparable distinct-set definitions and an independently observed intersection count.","Known empty sets differ from unavailable sets. A zero union is unscorable rather than an assumed perfect overlap.","No endpoint URLs, actual event types, project or team identifiers, configuration, provider access or changes."],findings,
 },now);
}
