// Experimental OPS-10 host adapter; fixed read-only collectors, no public registration.
import { z } from "zod";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { collectors as pd } from "../../providers/tasks/pagerduty.mjs";
import { collectors as cf } from "../../providers/cloudflare.mjs";
import { prepareConnection, CollectionFailure } from "../../providers/transport.mjs";
import { bindDecisions } from "../../src/candidates/operational-decisions.ts";
import * as receipt from "@hugr/cloudflare/decision/sre_alert_investigation";
import { analyzeHandoff, validCore, transfer, publications, delivery, normalized } from "./analyze.mjs";

const alias=z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$/);
const ref=z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/);
const providerId=z.string().regex(/^[A-Za-z0-9_-]{1,40}$/);
const cfId=z.union([z.string().regex(/^[a-f0-9]{32}$/),z.string().regex(/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/)]);
const time=z.int().min(0).max(4102444799);
const coverage=z.enum(["complete","partial"]);
const unique=a=>new Set(a).size===a.length;
const digest=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
const event=z.strictObject({id:ref,transfer:alias,type:z.enum(["request","ack"]),at:time});
const pub=z.strictObject({id:ref,commitment:alias,channel:alias,incidentId:alias,at:time});
const required=z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,23}(?:\/[A-Za-z0-9][A-Za-z0-9_-]{0,23})?$/);
const configuration=z.strictObject({
 version:z.literal(1),
 scope:z.strictObject({tenant:alias,environment:alias,service:alias,policyId:alias,start:time,end:time,
  authorizedAccounts:z.array(alias).min(1).max(8).refine(unique)}),
 incidentId:alias,openedAt:time,shiftId:alias,nextShiftAt:time,scheduleComplete:z.boolean(),
 pagerduty:z.strictObject({account:alias,region:z.enum(["us","eu"]),incident:providerId,technicalServiceId:providerId}),
 transferBinding:z.strictObject({transfer:alias,incidentId:alias,shiftId:alias}),
 handoff:z.strictObject({coverage,deadlineMinutes:z.int().min(1).max(1440),
  events:z.array(event).max(48),shift:z.strictObject({id:alias,start:time,end:time,cutoff:time,account:alias})}),
 communications:z.strictObject({incidentId:alias,cutoff:time,
  schedule:z.array(z.strictObject({id:alias,channel:alias,due:time})).max(40),
  records:z.array(pub).max(120),coverage:z.record(alias,coverage)}),
 deliveryRequired:z.array(required).max(32).refine(unique).optional(),
 deliveryBindings:z.array(z.strictObject({commitment:alias,channel:alias,trigger:alias,destination:alias,policy:alias,incidentId:alias})).max(32).optional(),
 cloudflare:z.strictObject({
   account:alias,accountId:z.string().regex(/^[a-f0-9]{32}$/),policy:alias,policyId:cfId,
   start:time,end:time,through:time,
   triggers:z.strictObject({coverage,rows:z.array(z.strictObject({id:alias,at:time,destinations:z.array(alias).min(1).max(4).refine(unique)})).max(8)}),
   destinations:z.array(z.strictObject({alias,type:z.string().regex(/^[a-z_]{1,32}$/),mechanism:z.string().min(1).max(512)})).min(1).max(32),
   links:z.array(z.strictObject({historyId:cfId,trigger:alias,attempt:alias})).max(32),
   receipts:z.strictObject({coverage,rows:z.array(z.strictObject({id:alias,attempt:alias,destination:alias,at:time})).max(48)})
 }).optional(),
});
const shiftId="pagerduty/escalation_resolver",pubId="pagerduty/status_post_ready",receiptId="cloudflare/sre_alert_investigation";
const codes=new Set(["access_denied","rate_limited","timeout","scope_mismatch","invalid_observation","invalid_response","upstream_failed","read_limit","response_too_large","not_configured","not_found","evidence_stale","invalid_config","partial","unavailable"]);
const codeOf=e=>codes.has(e?.code)?e.code:"invalid_observation";
const scopeFailure=()=>new CollectionFailure("scope_mismatch");
const invalid=()=>({version:1,candidate:"OPS-10",state:"invalid",reason:"invalid_config",action:null,metrics:{},obligations:[],
 confirmedDeliveries:[],gaps:[],evidence:[],causality:"not_established",limitations:["Invalid host configuration; no provider reads started."]});

function prepare(raw,now){
 const p=configuration.safeParse(raw);
 if(!p.success)return null;
 const h=p.data,asOf=h.scope.end;
 const base={scope:h.scope,asOf,openedAt:h.openedAt,incidentId:h.incidentId,shiftId:h.shiftId,nextShiftAt:h.nextShiftAt,
   scheduleComplete:h.scheduleComplete,transferBinding:h.transferBinding,handoff:h.handoff,communications:h.communications,
   deliveryRequired:h.deliveryRequired??[],deliveryBindings:h.deliveryBindings??[],
   sourceStatus:{handoff:"unavailable",publications:"unavailable",...((h.deliveryRequired??[]).length?{delivery:"unavailable"}:{})}};
 if(!validCore(base)||asOf>now||!h.scope.authorizedAccounts.includes(h.pagerduty.account)||
    h.handoff.shift.account!==h.pagerduty.account||h.transferBinding.incidentId!==h.incidentId||
    h.transferBinding.shiftId!==h.shiftId||h.handoff.shift.id!==h.shiftId||h.handoff.shift.cutoff!==asOf||
    h.handoff.shift.end!==h.nextShiftAt||h.communications.incidentId!==h.incidentId||h.communications.cutoff!==asOf)return null;
 const tr=transfer(base),pu=publications(base);
 // Domain gaps/orphans are valid inputs; malformed or ambiguous data are
 // withheld before reads, with a reason returned by the normalized analyzer.
 if(tr.error&&!["handoff_request_unobserved","handoff_coverage_partial"].includes(tr.error)||pu.error)
   return {h,base,domainError:true};
 const events=normalized(h.handoff.events,["transfer","type","at"]);
 const records=normalized(h.communications.records,["commitment","channel","incidentId","at"]);
 if(!events||!records)return {h,base,domainError:true};
 const handoffOpts=pd[shiftId].config.safeParse({shift:h.shiftId,start:h.handoff.shift.start,end:h.handoff.shift.end,
   deadlineMinutes:h.handoff.deadlineMinutes,log:{shift:h.shiftId,cutoff:asOf,coverage:h.handoff.coverage,
   events:events.filter(e=>e.transfer===h.transferBinding.transfer).map(({transfer,type,at})=>({transfer,type,at}))}});
 const pubOpts=pd[pubId].config.safeParse({incident:h.pagerduty.incident,
   schedule:{incident:h.pagerduty.incident,commitments:h.communications.schedule.map(({id,channel,due})=>({commitment:id,channel,due}))},
   publications:{incident:h.pagerduty.incident,cutoff:asOf,channels:Object.entries(h.communications.coverage).map(([channel,coverage])=>({channel,coverage})),
     records:records.filter(r=>r.incidentId===h.incidentId).map(({commitment,channel,at})=>({commitment,channel,at,incident:h.pagerduty.incident}))}});
 if(!handoffOpts.success||!pubOpts.success)return null;
 let cfOpts=null;
 if(h.cloudflare){
   const c=h.cloudflare;
   if(!base.deliveryRequired.length||!h.scope.authorizedAccounts.includes(c.account)||
    c.through!==asOf||c.start<h.openedAt||c.start>c.end||c.end>asOf||
    !unique(c.destinations.map(d=>d.alias))||!unique(c.destinations.map(d=>d.type+"/"+d.mechanism))||
    !unique(c.triggers.rows.map(t=>t.id))||!unique(c.receipts.rows.map(r=>r.id))||
    c.triggers.rows.some(t=>t.at<c.start||t.at>c.end)||
    c.receipts.rows.some(r=>r.at>asOf)||
    !base.deliveryBindings.every(b=>b.policy===c.policy&&b.incidentId===h.incidentId))return null;
   const {account,accountId,policy,policyId,start,end,through,triggers,destinations,links,receipts}=c;
   const v=cf[receiptId].config.safeParse({account,accountId,policy,policyId,start,end,through,triggers,destinations,links,receipts});
   if(!v.success)return null;cfOpts=v.data;
 }
 // The collector's real receipt adapter is deliberately limited to one
 // explicitly bound policy/account per invocation; no synthetic attempts.
 if(!base.deliveryRequired.length&&(h.cloudflare||base.deliveryBindings.length))return null;
 return {h,base,handoffOpts:handoffOpts.data,pubOpts:pubOpts.data,cfOpts};
}
function verifyHandoff(base,answer){
 const p=transfer(base);
 if(answer.shift!==base.shiftId||answer.cutoff!==base.asOf)throw scopeFailure();
 const t=answer.transfers.find(t=>t.transfer===base.transferBinding.transfer);
 if(!p.row){
   if(p.error==="handoff_request_unobserved"&&(!t||t.state==="unpaired_ack"))return;
   throw Error("unverified handoff");
 }
 const expected=p.row.state==="on_time"||p.row.state==="late_completed"?"acknowledged":p.row.state;
 if(!t||t.state!==expected||t.requestedAt!==p.row.requestedAt||t.acknowledgedAt!==p.row.acknowledgedAt)throw Error("handoff mismatch");
}
function verifyPublications(h,base,answer){
 if(answer.incident!==h.pagerduty.incident||answer.service!==h.pagerduty.technicalServiceId||
    answer.openedAt!==h.openedAt||answer.cutoff!==base.asOf)throw scopeFailure();
 const p=publications(base);
 if(p.error||answer.updates.length!==p.rows.length)throw Error("publication mismatch");
 for(const row of p.rows){
   const hit=answer.updates.find(u=>u.commitment===row.commitment&&u.channel===row.channel);
   const expected=row.state==="late_completed"?"late":row.state==="pending"?"upcoming":row.state;
   if(!hit||hit.due!==row.due||hit.state!==expected||hit.firstPublished!==row.firstObservedPublicationAt)throw Error("publication mismatch");
 }
}
async function readDelivery(h,base,opts,deps,clock,signal){
 const open=prepareConnection(receiptId,{},deps),startedAt=clock(),io=await open(startedAt,signal);
 const raw=await cf[receiptId].collect(opts,io),finishedAt=clock();
 signal.throwIfAborted();
 const data=receipt.source.parse(raw);
 if(!isDeepStrictEqual(data,raw)||data.account!==opts.account||data.through!==base.asOf)throw scopeFailure();
 // Real attempt IDs and timestamps originate only in the existing API collector.
 // Destination receipts and trigger links remain separate host ledger evidence.
 const tool=bindDecisions({version:1,sources:[{id:receiptId,data}]}).values().next().value;
 const result=await tool.invoke({policy:opts.policy,start:opts.start,end:opts.end},signal);
 if(result.isError)throw Error("receipt analysis failed");
 const f=result.structuredContent?.findings;
 if(!f||!receipt.answer.safeParse(f.answer).success||!/^[a-f0-9]{64}$/.test(f.sourceSha256))throw Error("invalid receipt answer");
 base.delivery={account:data.account,through:data.through,triggers:data.triggers.rows,attempts:data.attempts.rows,receipts:data.receipts.rows,
   triggerCoverage:data.triggers.coverage,attemptCoverage:data.attempts.coverage,receiptCoverage:data.receipts.coverage};
 const d=delivery(base,publications(base).rows??[]);
 // A positive receipt in the composite must also be present in the reviewed
 // diagnostic, even if its global coverage remains inconclusive.
 for(const hit of d.confirmed){
   const trace=f.answer.traces.find(t=>t.trigger===hit.trigger&&t.destination===hit.destination);
   if(!trace||trace.stage!=="received"||!trace.confirmations.some(r=>r.attempt===hit.attempt&&r.receipt===hit.receipt))throw Error("receipt mismatch");
 }
 return {diagnosticId:receiptId,account:opts.account,sourceSha256:f.sourceSha256,startedAt,finishedAt,
   kind:"provider_attempts_and_independent_receipts"};
}

export async function collectHandoff(raw,dependencies={}){
 const clock=()=>Math.floor((dependencies.clock??Date.now)()/1000),p=prepare(raw,clock());
 if(!p)return invalid();
 const {h,base,handoffOpts,pubOpts,cfOpts}=p;
 const signal=dependencies.signal?AbortSignal.any([dependencies.signal,AbortSignal.timeout(180000)]):AbortSignal.timeout(180000);
 const evidence=[];
 function report(){
   const answer=analyzeHandoff(base),full={...answer,scope:{tenant:h.scope.tenant,service:h.scope.service,environment:h.scope.environment,
     policyId:h.scope.policyId,incidentId:h.incidentId,shiftId:h.shiftId},asOf:base.asOf,evaluatedAt:clock(),
     nextShiftAt:base.nextShiftAt,evidence,accountIdentity:"host_attested"};
   return Buffer.byteLength(JSON.stringify(full))<=20000?full:
     {...invalid(),state:"inconclusive",reason:"report_size_limit",action:"verify_required_source",limitations:["Report exceeds the fixed evidence budget; no ranking released."]};
 }
 if(p.domainError){
   // Do not claim that either source was collected. A malformed ledger is
   // an input-domain blocker, with no verified obligations attached.
   const t=transfer(base),v=publications(base),error=t.error??v.error;
   return {...invalid(),state:"inconclusive",reason:error??"invalid_evidence",action:t.error?t.action:v.action};
 }
 try{
   signal.throwIfAborted();
   const entry=pd[shiftId],answer=entry.answer.parse(await entry.collect(handoffOpts,{now:clock()}));
   verifyHandoff(base,answer);
   base.sourceStatus.handoff="complete";
   evidence.push({diagnosticId:shiftId,sourceSha256:digest({handoffOpts,answer}),kind:"local_shift_ledger"});
 }catch(e){base.sourceStatus.handoff=signal.aborted?"timeout":codeOf(e);return report();}
 try{
   signal.throwIfAborted();
   const open=prepareConnection(pubId,{region:h.pagerduty.region},dependencies),startedAt=clock();
   const entry=pd[pubId],io=await open(startedAt,signal);
   const answer=entry.answer.parse(await entry.collect(pubOpts,io)),finishedAt=clock();
   signal.throwIfAborted();verifyPublications(h,base,answer);
   base.sourceStatus.publications="complete";
   evidence.push({diagnosticId:pubId,sourceSha256:digest({pubOpts,answer}),account:h.pagerduty.account,startedAt,finishedAt,
     kind:"incident_identity_and_local_publication_ledger"});
 }catch(e){base.sourceStatus.publications=signal.aborted?"timeout":codeOf(e);return report();}
 if(base.deliveryRequired.length&&cfOpts){
   try{evidence.push(await readDelivery(h,base,cfOpts,dependencies,clock,signal));base.sourceStatus.delivery="complete";}
   catch(e){base.sourceStatus.delivery=signal.aborted?"timeout":codeOf(e);delete base.delivery;}
 }
 if(signal.aborted){
   base.sourceStatus.publications="timeout";
 }
 return report();
}

// Host-only opt-in launcher: expose the exact configuration schema and a
// credential-free semantic preview. Never return the private source plan.
export const hostConfigSchema=configuration;
export function inspectHostConfig(raw,now){
 const p=prepare(raw,now);
 if(!p)throw Error("invalid_config");
 const reason=p.domainError?.reason??(p.domainError===true?"invalid_evidence":p.historyFailure?"required_source_"+p.historyFailure:null)??(!p.h.scheduleComplete?"schedule_coverage_incomplete":(p.h.deliveryRequired??[]).length&&!p.cfOpts?"required_delivery_unavailable":null);
 return {status:reason?"evidence_incomplete":"configuration_valid",reason:reason??null};
}
