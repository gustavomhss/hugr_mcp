// Bounded supplemental offline analysis; no provider client.
import { z } from "zod";
import { observationId,epochSeconds,pct,compare,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const TOOL="pd_related_review_coverage_snapshot";
const n=z.number().int().min(0).max(1_000_000_000);
const total=z.number().int().min(0).max(24_000_000_000);
const row=z.strictObject({alias:observationId,selectedPairs:n,reviewedRelated:n,reviewedSeparate:n,unreviewed:n});
export const RelatedReviewCoverageInput=z.strictObject({
 scopeAlias:observationId,windowStart:epochSeconds,windowEnd:epochSeconds,basis:z.literal("disjoint_distinct_candidate_pairs"),selectionState:z.enum(["complete","partial"]),rows:z.array(row).min(1).max(24),
}).superRefine((s,ctx)=>{
 if(s.windowStart>=s.windowEnd||new Set(s.rows.map(r=>r.alias)).size!==s.rows.length)ctx.addIssue({code:"custom",message:"Invalid window or duplicate alias"});
 for(const r of s.rows)if(r.reviewedRelated+r.reviewedSeparate+r.unreviewed!==r.selectedPairs)ctx.addIssue({code:"custom",message:"Outcomes must partition selected pairs"});
});
export const RelatedReviewCoverageFindings=z.strictObject({
 basis:RelatedReviewCoverageInput.shape.basis,selectionState:RelatedReviewCoverageInput.shape.selectionState,
 rows:z.array(row.extend({reviewed:n,reviewedRelatedPercent:z.number().min(0).max(100).nullable()})).max(24),
 counts:z.strictObject({selectedCohorts:n,selectedPairs:total,reviewed:total,reviewedRelated:total,reviewedSeparate:total,unreviewed:total,emptyCohorts:n}),
 reviewedRelatedPercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof RelatedReviewCoverageFindings>;
export function assessRelatedReviewCoverage(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
 const s=RelatedReviewCoverageInput.parse(raw);
 const rows=s.rows.map(r=>{const reviewed=r.reviewedRelated+r.reviewedSeparate;return {...r,reviewed,reviewedRelatedPercent:reviewed?pct(r.reviewedRelated,reviewed):null};}).sort((a,b)=>compare(a.alias,b.alias));
 const counts={selectedCohorts:rows.length,selectedPairs:rows.reduce((v,r)=>v+r.selectedPairs,0),reviewed:rows.reduce((v,r)=>v+r.reviewed,0),reviewedRelated:rows.reduce((v,r)=>v+r.reviewedRelated,0),reviewedSeparate:rows.reduce((v,r)=>v+r.reviewedSeparate,0),unreviewed:rows.reduce((v,r)=>v+r.unreviewed,0),emptyCohorts:rows.filter(r=>r.selectedPairs===0).length};
 const findings=RelatedReviewCoverageFindings.parse({basis:s.basis,selectionState:s.selectionState,rows,counts,reviewedRelatedPercent:counts.reviewed?pct(counts.reviewedRelated,counts.reviewed):null});
 if(findings.reviewedRelatedPercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
 const coverage=counts.reviewed/counts.selectedPairs,partial=s.selectionState!=="complete"||counts.unreviewed>0;
 return snapshotReport({
 tool:TOOL,scope:{scope:s.scopeAlias,window_start:s.windowStart,window_end:s.windowEnd,source:"supplied aggregate candidate-pair review counts"},
 decision:{verdict:partial?"partial_pair_review_coverage":"observed_pair_review_coverage",headline:counts.reviewedRelated+" / "+counts.reviewed+" reviewed selected pairs were classified related by the supplied review.",score:findings.reviewedRelatedPercent,score_semantics:"Supplied reviewed-related pairs / reviewed selected pairs (%); not independently established relatedness or cause.",confidence:coverage,counts,rationale:["Weight by distinct reviewed pairs rather than averaging cohort percentages. Unreviewed pairs are not separate or related."]},
 sources:[{source:"supplied_pair_reviews",status:partial?"degraded":"ok",records:rows.length}],
 degraded:partial?[{source:"supplied_pair_reviews",code:"partial_data",reason:"Incomplete selection or unreviewed pairs.",impact:"No extrapolation beyond reviewed pairs.",confidence_penalty:1-coverage}]:[],
 affected:[],impact:"Descriptive aggregate review outcomes only; no individual incident relationships, common cause or merge decision.",
 skillPath:"packages/pagerduty/src/tools/tl_related_incident_audit/MIGRATION.md",rules:["Use disjoint cohorts of distinct unordered pairs, with mutually exclusive review outcomes.","Related and separate are operator-supplied review classifications, not inferred facts.","No incident identifiers, event chronology, logs, topology, provider access or changes."],findings,
 },now);
}
