import {z} from "zod";
import {analyze,portable,validateSelection,check,analytics,relationships,payments} from "./core.mjs";
import {collectRows,directProviders} from "./reads.mjs";
const label=z.string().regex(/^[A-Za-z0-9_.:-]{1,96}$/);
const id=z.union([label,z.string().regex(/^gid:\/\/shopify\/Order\/\d{1,20}$/)]);
const n=z.int().min(0).max(Number.MAX_SAFE_INTEGER);
const time=z.int().min(0).max(4102444799);
const cov=z.enum(["complete","partial","absent"]);
const reference=z.enum(["paid","unpaid","unknown"]);
const states=z.enum(["paid","failed","mixed","pending","other","unknown","missing","won","lost","open","closed","expired"]);
const unit=z.strictObject({alias:label,segment:label,created:time,ids:z.array(id).min(1).max(8),reference,
 expectedMinor:n.nullable(),referenceAt:time.optional(),timeline:z.strictObject({failedId:id,paidId:id,failedAt:time,paidAt:time}).optional()});
const common={scope:label,start:time,split:time,end:time,asOf:time,units:z.array(unit).max(64),
 source:z.enum(["local","api"]),live:z.boolean(),coverageAttested:z.boolean(),project:label.optional(),
 stageMap:z.record(label,z.enum(["won","lost","open"])).optional(),utcAttested:z.boolean().optional(),followupSeconds:time.min(1).max(31*86400).optional(),
 amplitudeProjectWideAttested:z.boolean().optional(),amplitudeLateArrivalAttested:z.boolean().optional(),
 amplitudeUploadWindow:z.strictObject({start:time,end:time}).optional(),
 intercomExport:z.strictObject({job:label,snapshotAt:time,metadataOnlyAttested:z.boolean()}).optional(),
 zendeskIndexAttested:z.boolean().optional()};
export const config=z.strictObject(common);
export const portabilityConfig=z.strictObject({...common,brlAttested:z.boolean(),oneTimeAttested:z.boolean(),noAdjustmentsAttested:z.boolean()});
const cell=z.strictObject({units:n,starts:n,completed:n,paid:n});
const decisionConversion=z.enum(["inconclusive","check_instrumentation","inspect_within_segment","inspect_mix","no_observed_change"]);
const conversion=z.strictObject({kind:z.literal("conversion"),coverage:cov,duplicates:n,ignored:n,missingStarts:n,missingCompletion:n,
 completionWithoutPaid:n,unknownPayments:n,chronology:n,segments:z.array(z.strictObject({segment:label,before:cell,after:cell})).max(64),
 paidDelta:z.number().nullable(),withinMix:z.number().nullable(),mixDelta:z.number().nullable(),decision:decisionConversion});
const stateAnswer=z.strictObject({kind:z.enum(["relationship","payment_states"]),coverage:cov,duplicates:n,missing:n,paid:n,
 failedOnly:n,mixed:n,pending:n,other:n,wonWithoutPaid:n,paidOpen:n,stateUnknown:n,recovered:n,expiredWithPaid:n,
 evidence:z.array(z.strictObject({alias:label,states:z.array(states).max(8),reference,recovery:z.enum(["unproved","observed_sequence","conflicting_evidence"])})).max(64),
 decision:z.enum(["inconclusive","review_state_disagreement","no_observed_disagreement","inspect_mixed_attempts","inspect_failed_only","no_observed_failed_only","inspect_observed_recovery","inspect_checkout_restarts"])});
const aggregate=z.strictObject({kind:z.literal("event_volume"),coverage:cov,periods:z.tuple([
 z.strictObject({eventsStarted:n.nullable(),eventsCompleted:n.nullable(),referencePaid:n,unknown:n}),
 z.strictObject({eventsStarted:n.nullable(),eventsCompleted:n.nullable(),referencePaid:n,unknown:n})]),
 decision:z.enum(["inconclusive","review_event_volume_not_conversion","counts_match_not_identity"])});
const portableAnswer=z.strictObject({kind:z.literal("portable"),coverage:cov,value:n.nullable(),
 evidence:z.array(label).max(64),decision:z.enum(["comparable","unproved_order_contract","missing_record","incompatible_cohort",
 "incompatible_payment_semantics","unproved_empty_universe","incomplete_evidence"]),window:z.tuple([time,time]),asOf:time,scope:label});
function entry(provider,port=false){
 const answer=port?portableAnswer:analytics.includes(provider)?conversion:provider==="google_analytics"?aggregate:stateAnswer;
 const cfg=port?portabilityConfig:config;
 const suffix=port?"fully_paid_face_value":analytics.includes(provider)?"cohort_conversion":provider==="google_analytics"?"event_volume_review":
 relationships.includes(provider)?"relationship_review":"payment_attempt_review";
 const kind=directProviders.includes(provider)?"hybrid":"local";
 return {name:"commerce_"+provider+"_"+suffix,description:port?"Compare independently linked fully paid one-time BRL order face value; not revenue, capture-date or settlement.":
   analytics.includes(provider)?"Separate observed checkout instrumentation gaps from payment outcome mix in selected creation cohorts.":
   provider==="google_analytics"?"Compare event volumes with independent paid counts without inferring unique conversion.":
   relationships.includes(provider)?"Review explicitly linked CRM/support state versus independent payment state, without person scoring or ticket content.":
   "Review selected orders with mixed payment outcomes and terminal-only failures; recovery sequence needs independent timed history.",
   kind,kinds:kind==="hybrid"?["hybrid","local"]:["local"],kindFor:o=>o.source==="local"?"local":kind,
   config:cfg,answer,reportSizeFailure:true,
   async collect(raw,io){
     const o=cfg.parse(raw);validateSelection(o,io.now);
     if(analytics.includes(provider)) check(o.followupSeconds!==undefined&&o.units.every(u=>u.referenceAt===u.created+o.followupSeconds&&u.referenceAt<=o.asOf),"invalid_config");
     check(o.source==="local"||directProviders.includes(provider),"invalid_config");
     const {rows,coverage}=await collectRows(provider,o,io);
     const result=answer.parse(port?portable(provider,o,rows,coverage):analyze(provider,o,rows,coverage));
     check(Buffer.byteLength(JSON.stringify(result))<=18000,"response_too_large");
     return result;
   }};
}
export const collectors=Object.fromEntries([
 ...[...analytics,"google_analytics",...relationships,...payments].map(p=>["03-commerce/"+p,entry(p)]),
 ...["stripe","abacatepay"].map(p=>["03-commerce/"+p+"_fully_paid",entry(p,true)])
]);
