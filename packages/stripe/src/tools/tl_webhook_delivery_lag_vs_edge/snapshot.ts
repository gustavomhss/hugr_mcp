// Descriptive arithmetic on supplied aggregate message completion durations.
import { z } from "zod";
import { observationId,epochSeconds,pct,snapshotReport,type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
export const TOOL="stripe_delivery_duration_distribution_snapshot";
const n=z.number().int().min(0).max(1_000_000_000);
const sum=z.number().int().min(0).max(24_000_000_000);
const duration=z.number().int().min(1).max(2_678_400);
const row=z.strictObject({upperInclusiveSeconds:duration,count:n.nullable()});
export const DeliveryDurationDistributionInput=z.strictObject({
 scopeAlias:observationId,windowStart:epochSeconds,windowEnd:epochSeconds,selectionState:z.enum(["complete","partial"]),
 basis:z.literal("supplied_disjoint_completed_delivery_duration_bands"),reviewAboveSeconds:duration,
 bands:z.array(row).min(2).max(24),overflowCount:n.nullable(),
}).superRefine((s,ctx)=>{
 if(s.windowEnd<=s.windowStart)ctx.addIssue({code:"custom",message:"Invalid observation window"});
 const limits=s.bands.map(r=>r.upperInclusiveSeconds);
 if(limits.some((v,i)=>i>0&&v<=limits[i-1]!))ctx.addIssue({code:"custom",message:"Band bounds must be strictly increasing"});
 if(!limits.includes(s.reviewAboveSeconds))ctx.addIssue({code:"custom",message:"Review boundary must match a supplied band boundary"});
});
export const DeliveryDurationDistributionFindings=z.strictObject({
 basis:DeliveryDurationDistributionInput.shape.basis,selectionState:DeliveryDurationDistributionInput.shape.selectionState,reviewAboveSeconds:duration,
 bands:z.array(row.extend({lowerExclusiveSeconds:duration.nullable(),aboveReview:z.boolean()})).max(24),
 overflowCount:n.nullable(),
 counts:z.strictObject({knownBands:n,unknownBands:n,observedCompleted:sum.max(25_000_000_000),observedAboveReview:sum.max(25_000_000_000)}),
 observedAboveReviewPercent:z.number().min(0).max(100).nullable(),
});
type Findings=z.infer<typeof DeliveryDurationDistributionFindings>;
export function assessDeliveryDurationDistribution(raw:unknown,now:()=>Date=()=>new Date()):SnapshotReport<Findings>{
 const s=DeliveryDurationDistributionInput.parse(raw);
 const bands=s.bands.map((r,i)=>({...r,lowerExclusiveSeconds:i?s.bands[i-1]!.upperInclusiveSeconds:null,aboveReview:r.upperInclusiveSeconds>s.reviewAboveSeconds}));
 const knownBands=bands.filter(r=>r.count!==null).length+(s.overflowCount!==null?1:0);
 const unknownBands=bands.length+1-knownBands;
 const observedCompleted=bands.reduce((v,r)=>v+(r.count??0),s.overflowCount??0);
 const observedAboveReview=bands.reduce((v,r)=>v+(r.aboveReview?(r.count??0):0),s.overflowCount??0);
 const counts={knownBands,unknownBands,observedCompleted,observedAboveReview};
 const findings=DeliveryDurationDistributionFindings.parse({basis:s.basis,selectionState:s.selectionState,reviewAboveSeconds:s.reviewAboveSeconds,bands,overflowCount:s.overflowCount,counts,observedAboveReviewPercent:observedCompleted?pct(observedAboveReview,observedCompleted):null});
 if(findings.observedAboveReviewPercent===null)return {kind:"not_scored",reason:"insufficient_evidence",findings};
 const coverage=knownBands/(bands.length+1),partial=s.selectionState!=="complete"||unknownBands>0;
 return snapshotReport({
 tool:TOOL,scope:{scope:s.scopeAlias,window_start:s.windowStart,window_end:s.windowEnd,source:"supplied anonymous completed-delivery duration counts"},
 decision:{verdict:partial?"partial_duration_distribution":"observed_duration_distribution",headline:observedAboveReview+" / "+observedCompleted+" observed completed deliveries exceed the supplied duration boundary.",score:findings.observedAboveReviewPercent,score_semantics:"Observed completed deliveries above the supplied boundary / observed completed deliveries in known bands (%); not an all-delivery lateness or failure rate.",confidence:coverage,counts,rationale:["Bands are disjoint, ordered and upper-inclusive. Overflow is strictly above the largest bound. Missing bands contribute neither observed deliveries nor known-band coverage."]},
 sources:[{source:"supplied_duration_bands",status:partial?"degraded":"ok",records:bands.length+1}],
 degraded:partial?[{source:"supplied_duration_bands",code:"partial_data",reason:"Incomplete selection or missing duration bands.",impact:"No estimates for missing bands or unfinished deliveries.",confidence_penalty:1-coverage}]:[],
 affected:[],impact:"Descriptive completed-delivery distribution only; no delivery diagnosis, endpoint attribution, retry horizon, failure rate or operational recommendation.",
 skillPath:"packages/stripe/src/tools/tl_webhook_delivery_lag_vs_edge/MIGRATION.md",
 rules:["Use supplied mutually exclusive duration bands for distinct completed deliveries in the same window; durations are nonnegative.","First band includes zero and its upper bound. Overflow is explicit; null is unknown, not an observed zero.","No endpoint identifiers, paths, payloads, payments, network observations, provider calls or changes."],findings,
 },now);
}
