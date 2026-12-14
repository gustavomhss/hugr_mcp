// OPS-04 isolated host adapter. Reuses existing Sentry/PagerDuty collectors.
// No public registration, new transport, write operation or policy change.
import { z } from "zod";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { collectors as sentry } from "../../providers/sentry.mjs";
import { collectors as pd } from "../../providers/pagerduty.mjs";
import { prepareConnection, CollectionFailure } from "../../providers/transport.mjs";
import { bindDecisions } from "../../src/candidates/operational-decisions.ts";
import * as noise from "@hugr/sentry/decision/alert_noise_audit";
import * as grouping from "@hugr/pagerduty/decision/alert_grouping_diagnosis";
import { analyzeCadence, validCore, validatePolicy } from "./analyze.mjs";

const alias=z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$/);
const ref=z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/);
const providerId=z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const time=z.int().min(0).max(4102444799);
const unique=a=>new Set(a).size===a.length;
const digest=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
const hashIncident=v=>"i"+createHash("sha256").update(v).digest("hex").slice(0,22);
const isDigest=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const key={rule:alias,channel:alias,stage:z.int().min(0).max(99),version:alias};
const schema=z.strictObject({
 version:z.literal(1),
 scope:z.strictObject({tenant:alias,environment:alias,service:alias,policyId:alias,start:time,end:time,
   authorizedAccounts:z.array(alias).min(2).max(8).refine(unique),
   authorizedTechnicalServices:z.array(alias).length(1)}),
 ruleKey:z.strictObject(key),cadenceSeconds:z.int().min(1).max(4102444799),
 minimumHomogeneousGroups:z.int().min(1).max(26),versionsComplete:z.boolean(),
 policyLedger:z.array(z.strictObject({id:ref,...key,start:time,end:time,cadenceSeconds:z.int().min(1).max(4102444799)})).max(48),
 crosswalkComplete:z.boolean(),
 incidentBindings:z.array(z.strictObject({incident:alias,senderIncidentId:z.string().min(1).max(200).refine(v=>!!v.trim()),
    pdIncidentId:providerId,senderAccount:alias,groupingAccount:alias})).max(26),
 sender:z.strictObject({account:alias,region:z.enum(["global","us","de"]),options:sentry["sentry/alert_noise_audit"].config}),
 grouping:z.strictObject({account:alias,region:z.enum(["us","eu"]),serviceId:providerId,since:time,
    revision:alias,cohortComplete:z.boolean(),reviewsComplete:z.boolean(),
    reviews:z.array(z.strictObject({alertId:providerId,problem:alias,groupingRevision:alias,reviewedAt:time})).max(64)}),
});
const senderId="sentry/alert_noise_audit",groupingId="pagerduty/alert_grouping_diagnosis";
const errors=new Set(["access_denied","rate_limited","timeout","scope_mismatch","invalid_observation","invalid_response","upstream_failed",
 "read_limit","response_too_large","not_configured","not_found","evidence_stale","invalid_config","partial","unavailable"]);
const codeOf=e=>errors.has(e?.code)?e.code:"invalid_observation";
const scopeFailure=()=>new CollectionFailure("scope_mismatch");
const invalid=()=>({version:1,candidate:"OPS-04",state:"invalid",reason:"invalid_config",action:null,metrics:{},witnesses:[],groups:[],gaps:[],
 evidence:[],causality:"not_established",limitations:["Invalid host configuration; no provider reads started."]});
const sameKey=(a,b)=>a.rule===b.rule&&a.channel===b.channel&&a.stage===b.stage;
const sorted=(a,b)=>a<b?-1:a>b?1:0;
function domain(reason,action,gaps=[]){return {reason,action,gaps};}
function prepare(raw,now){
 const p=schema.safeParse(raw);
 if(!p.success)return null;
 const h=p.data,s=h.scope;
 const so=sentry[senderId].config.safeParse(h.sender.options);
 if(!so.success)return null;
 const opts=so.data,g=h.grouping;
 const base={scope:s,asOf:s.end,ruleKey:h.ruleKey,cadenceSeconds:h.cadenceSeconds,minimumHomogeneousGroups:h.minimumHomogeneousGroups,
   versionsComplete:h.versionsComplete,policyLedger:h.policyLedger,crosswalkComplete:h.crosswalkComplete,
   groupingRevision:g.revision,groupingCohortComplete:g.cohortComplete,coverage:opts.coverage,senderAccount:h.sender.account,
   groupingAccount:g.account,pairBasis:"both_sends_inside_selected_window_and_revision",
   groupingBasis:"current_observed_parentage_reviewed_for_selected_cohort",incidentBindings:[],sends:[],groups:[],
   sourceStatus:{sender:"unavailable",grouping:"unavailable"}};
 if(!validCore(base)||s.end>now||!s.authorizedAccounts.includes(h.sender.account)||!s.authorizedAccounts.includes(g.account)||
   h.sender.account===g.account||opts.start!==s.start||opts.end!==s.end||opts.environment!==s.environment||opts.project!==s.service||
   !Array.isArray(opts.rules)||!Array.isArray(opts.channels)||opts.cadences!==undefined||
   !opts.rules.some(r=>r.alias===h.ruleKey.rule)||!opts.channels.some(c=>c.alias===h.ruleKey.channel)||
   h.policyLedger.some(r=>!opts.rules.some(q=>q.alias===r.rule)||!opts.channels.some(q=>q.alias===r.channel))||
   h.incidentBindings.some(b=>b.senderAccount!==h.sender.account||b.groupingAccount!==g.account)||
   g.since>s.start||s.end-g.since>90*86400||g.reviews.some(r=>r.reviewedAt>now))return null;
 if(opts.coverage!=="complete")return {h,base,domainError:domain("sender_coverage_incomplete","verify_sender_evidence")};
 if(!h.crosswalkComplete)return {h,base,domainError:domain("incident_binding_missing","verify_identity")};
 if(!unique(h.incidentBindings.map(b=>b.incident))||!unique(h.incidentBindings.map(b=>b.pdIncidentId))||
   !unique(h.incidentBindings.map(b=>b.senderIncidentId))||!unique(h.incidentBindings.map(b=>hashIncident(b.senderIncidentId))))
   return {h,base,domainError:domain("incident_binding_conflict","verify_identity")};
 const policies=validatePolicy(base);
 if(!policies)return {h,base,domainError:domain("policy_version_unverified","verify_policy_version")};
 if(!g.cohortComplete||!g.reviewsComplete)return {h,base,domainError:domain("review_coverage_incomplete","verify_review_labels")};
 const go=pd[groupingId].config.safeParse({mode:"observed_groups",service:s.service,serviceId:g.serviceId,
   since:g.since,start:s.start,end:s.end});
 if(!go.success)return null;
 return {h,base,opts,groupOpts:go.data,policies};
}
async function readSender(p,open,clock,signal){
 const {h,base,opts,policies}=p,startedAt=clock(),io=await open(startedAt,signal);
 const raw=await sentry[senderId].collect(opts,io),finishedAt=clock();
 signal.throwIfAborted();
 const data=noise.source.parse(raw);
 if(!isDeepStrictEqual(data,raw)||data.project!==opts.project||data.start!==base.scope.start||data.end!==base.asOf||finishedAt<startedAt)
   throw scopeFailure();
 const tool=bindDecisions({version:1,sources:[{id:senderId,data}]}).values().next().value;
 const query={project:opts.project,start:opts.start,end:opts.end};
 const result=await tool.invoke(query,signal);
 if(result.isError)throw Error("sender analysis failed");
 const f=result.structuredContent?.findings;
 if(!f||!isDigest(f.sourceSha256)||!noise.answer.safeParse(f.answer).success)throw Error("invalid sender answer");
 const evidence={diagnosticId:senderId,account:h.sender.account,sourceSha256:f.sourceSha256,startedAt,finishedAt,kind:"observed_sender_records"};
 if(f.answer.state==="conflict")return {evidence,domainError:domain("conflicting_send_identity","verify_sender_evidence")};
 if(!["observed","no_sends"].includes(f.answer.state)||f.answer.unmatchedSendIds.length)
   return {evidence,domainError:domain("sender_coverage_incomplete","verify_sender_evidence")};
 const incidentByHash=new Map(data.incidents.rows.map(i=>[i.id,i]));
 const bindings=new Map(h.incidentBindings.map(b=>[hashIncident(b.senderIncidentId),b]));
 const selectedIds=new Set(),needed=new Set();
 for(const row of data.sends.rows){
   const i=incidentByHash.get(row.incident);
   if(!i)throw Error("missing sender incident");
   const key={rule:i.rule,channel:row.channel,stage:row.stage};
   if(!sameKey(key,base.ruleKey))continue;
   const matches=policies.filter(r=>r.start<=row.at&&row.at<r.end);
   if(matches.length!==1)return {evidence,domainError:domain("policy_version_unverified","verify_policy_version",[row.id])};
   const version=matches[0].version;
   if(version!==base.ruleKey.version)continue;
   const b=bindings.get(row.incident);
   if(!b)return {evidence,domainError:domain("incident_binding_missing","verify_identity",[row.id])};
   base.sends.push({id:row.id,incident:b.incident,at:row.at,subsecondNanos:row.subsecondNanos??0,...key,version});
   selectedIds.add(row.id);needed.add(b.incident);
 }
 // Reuse the reviewed sender analyzer on just the selected revision. Its
 // whole-second cadence comparator must agree with the composite comparator.
 const selected=data.sends.rows.filter(s=>selectedIds.has(s.id)),ids=new Set(selected.map(s=>s.incident));
 const narrowed=noise.source.parse({...data,
   cadences:[{rule:base.ruleKey.rule,channel:base.ruleKey.channel,stage:base.ruleKey.stage,minimumSeconds:base.cadenceSeconds}],
   incidents:{coverage:data.incidents.coverage,rows:data.incidents.rows.filter(i=>ids.has(i.id))},
   sends:{coverage:data.sends.coverage,rows:selected}});
 const answer=noise.answer.parse(noise.analyze(query,narrowed));
 if(!["observed","no_sends"].includes(answer.state))throw Error("revision projection mismatch");
 return {evidence,needed,earlyIds:new Set(answer.repetitions.flatMap(r=>(r.cadence?.earlySends??[]).map(e=>e.send)))};
}
async function readGrouping(p,open,needed,clock,signal){
 const {h,base,groupOpts}=p,g=h.grouping,startedAt=clock(),io=await open(startedAt,signal);
 // Retain only identity/timestamp metadata from the EXISTING collector's
 // responses, never a second provider read. This proves the mapping of its
 // snapshot-local groupN/alertN aliases instead of matching by names/time.
 const captured=[];
 const wrapped={...io,get:async(path,query)=>{
   const response=await io.get(path,query);
   const match=/^\/incidents\/([A-Za-z0-9_-]{1,64})\/alerts$/.exec(path);
   if(match){
     if(!Array.isArray(response.body?.alerts))throw Error("invalid alert records");
     for(const row of response.body.alerts){
       const at=Date.parse(row.created_at)/1000;
       if(!Number.isSafeInteger(at))throw Error("invalid alert timestamp");
       if(at<base.scope.start||at>=base.asOf)continue;
       if(captured.length>=48||row.incident?.id!==match[1]||row.service?.id!==g.serviceId||
          typeof row.id!=="string"||!providerId.safeParse(row.id).success)throw Error("invalid alert identity");
       captured.push({incident:match[1],alertId:row.id,at});
     }
   }
   return response;
 }};
 const raw=await pd[groupingId].collect(groupOpts,wrapped),finishedAt=clock();
 signal.throwIfAborted();
 const data=grouping.source.parse(raw);
 if(!isDeepStrictEqual(data,raw)||data.mode!=="observed_groups"||data.service!==base.scope.service||
    data.start!==base.scope.start||data.end!==base.asOf||data.since!==g.since||finishedAt<startedAt||
    !unique(captured.map(r=>r.alertId)))throw scopeFailure();
 const groupAliases=new Map(),rows=[];
 for(const r of captured){
   if(!groupAliases.has(r.incident))groupAliases.set(r.incident,"group"+(groupAliases.size+1));
   rows.push({alert:"alert"+(rows.length+1),at:r.at,group:groupAliases.get(r.incident)});
 }
 if(!isDeepStrictEqual(rows,data.alerts))throw Error("group alias projection mismatch");
 const tool=bindDecisions({version:1,sources:[{id:groupingId,data}]}).values().next().value;
 const query={service:base.scope.service,start:base.scope.start,end:base.asOf},result=await tool.invoke(query,signal);
 if(result.isError)throw Error("observed grouping analysis failed");
 const f=result.structuredContent?.findings;
 if(!f||!isDigest(f.sourceSha256)||!grouping.answer.safeParse(f.answer).success||
    f.answer.status!=="partial"||f.answer.observed?.mixing!=="unknown"||
    f.answer.observed.alertCount!==rows.length||f.answer.observed.groupCount!==groupAliases.size)
    throw Error("observed grouping mismatch");
 for(const name of groupAliases.values()){
   const times=rows.filter(r=>r.group===name).map(r=>r.at),observed=f.answer.observed.groups.find(r=>r.group===name);
   if(!observed||observed.alertCount!==times.length||observed.firstAt!==Math.min(...times)||observed.lastAt!==Math.max(...times))
     throw Error("group count projection mismatch");
 }
 const evidence={diagnosticId:groupingId,account:g.account,sourceSha256:f.sourceSha256,
   identityProjectionSha256:digest(captured),reviewLedgerSha256:digest({revision:g.revision,reviews:g.reviews,bindings:h.incidentBindings}),
   startedAt,finishedAt,kind:"observed_parentage_and_independent_problem_reviews"};
 // The reviewed diagnostic's observed mode does not classify mixing. Do
 // not invent a before/after grouping configuration to obtain that output.
 // Classify this exact observed cohort from independently reviewed labels.
 for(const incident of [...needed].sort(sorted)){
   const b=h.incidentBindings.find(r=>r.incident===incident),group=groupAliases.get(b.pdIncidentId);
   if(!group)return {evidence,domainError:domain("review_coverage_incomplete","verify_review_labels",[incident])};
   const selected=captured.filter(r=>r.incident===b.pdIncidentId),labels=new Set();
   for(const row of selected){
     const reviews=g.reviews.filter(r=>r.alertId===row.alertId);
     const problems=new Set(reviews.map(r=>r.problem));
     if(!reviews.length||problems.size!==1||reviews.some(r=>r.groupingRevision!==g.revision||r.reviewedAt<row.at||r.reviewedAt>finishedAt))
       return {evidence,domainError:domain("review_coverage_incomplete","verify_review_labels",[incident])};
     labels.add(reviews[0].problem);
   }
   if(!labels.size)return {evidence,domainError:domain("review_coverage_incomplete","verify_review_labels",[incident])};
   base.incidentBindings.push({incident,pdGroup:group,senderIncident:hashIncident(b.senderIncidentId),
     senderAccount:h.sender.account,groupingAccount:g.account});
   base.groups.push({incident,state:labels.size>1?"mixed":"homogeneous",reviewed:true,groupingRevision:g.revision,parentageAt:finishedAt});
 }
 return {evidence};
}

export async function collectCadence(raw,dependencies={}){
 const clock=()=>Math.floor((dependencies.clock??Date.now)()/1000),p=prepare(raw,clock());
 if(!p)return invalid();
 const {h,base}=p,evidence=[];
 const limit=AbortSignal.timeout(180000),signal=dependencies.signal?AbortSignal.any([dependencies.signal,limit]):limit;
 function report(error){
   base.evaluatedAt=clock();
   const answer=error?{...invalid(),state:"inconclusive",reason:error.reason,action:error.action,gaps:error.gaps??[],
     limitations:["Required evidence does not support a composite cadence recommendation."]}:analyzeCadence(base);
   const full={...answer,scope:{tenant:h.scope.tenant,service:h.scope.service,environment:h.scope.environment,
     policyId:h.scope.policyId,start:h.scope.start,end:h.scope.end},asOf:base.asOf,evaluatedAt:base.evaluatedAt,
     ruleKey:h.ruleKey,groupingRevision:h.grouping.revision,evidence,accountIdentity:"host_attested"};
   if(Buffer.byteLength(JSON.stringify(full))>20000)return {...invalid(),state:"inconclusive",reason:"report_size_limit",
     action:"verify_required_source",limitations:["Report exceeds the fixed evidence budget; no ranking released."]};
   return full;
 }
 if(p.domainError)return report(p.domainError);
 let openSender,openGrouping;
 // Validate transport/credential configuration for both sources before reads.
 try{signal.throwIfAborted();openSender=prepareConnection(senderId,{region:h.sender.region},dependencies);}
 catch(e){base.sourceStatus.sender=signal.aborted?"timeout":codeOf(e);return report();}
 try{openGrouping=prepareConnection(groupingId,{region:h.grouping.region},dependencies);}
 catch(e){return report(domain("required_source_"+codeOf(e),"verify_required_source",["grouping"]));}
 let sender;
 try{
   sender=await readSender(p,openSender,clock,signal);evidence.push(sender.evidence);
   base.sourceStatus.sender="complete";
   if(sender.domainError)return report(sender.domainError);
 }catch(e){base.sourceStatus.sender=signal.aborted?"timeout":codeOf(e);return report();}
 try{
   const group=await readGrouping(p,openGrouping,sender.needed,clock,signal);evidence.push(group.evidence);
   base.sourceStatus.grouping="complete";
   if(group.domainError)return report(group.domainError);
 }catch(e){base.sourceStatus.grouping=signal.aborted?"timeout":codeOf(e);return report();}
 if(signal.aborted){base.sourceStatus.grouping="timeout";return report();}
 const result=report();
 if(result.state==="supported"&&(result.metrics.earlySendCount!==sender.earlyIds.size||
    result.witnesses.some(w=>!sender.earlyIds.has(w.later))))
   return report(domain("required_source_invalid_observation","verify_required_source",["sender_revision_projection"]));
 return result;
}

// Host-only opt-in launcher: expose the exact configuration schema and a
// credential-free semantic preview. Never return the private source plan.
export const hostConfigSchema=schema;
export function inspectHostConfig(raw,now){
 const p=prepare(raw,now);
 if(!p)throw Error("invalid_config");
 const reason=p.domainError?.reason??(p.domainError===true?"invalid_evidence":p.historyFailure?"required_source_"+p.historyFailure:null);
 return {status:reason?"evidence_incomplete":"configuration_valid",reason:reason??null};
}
