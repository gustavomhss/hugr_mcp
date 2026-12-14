// Experimental OPS-12 host adapter. Reuse reviewed collectors and bound
// decisions without registering a public tool or changing the runtime.
import { z } from "zod";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { collectors as pd } from "../../providers/pagerduty.mjs";
import { collectBatch, preflight } from "../../providers/session.mjs";
import { prepareConnection, CollectionFailure } from "../../providers/transport.mjs";
import { bindDecisions } from "../../src/candidates/operational-decisions.ts";
import * as recovery from "@hugr/pagerduty/decision/incident_health_snapshot";
import * as logs from "@hugr/aws-cloudwatch/decision/log_error_investigation";
import { analyzeRecurrence, validCore, bindingValid, historyPlan, partitions } from "./analyze.mjs";

const alias=z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$/);
const recordId=z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/);
const providerId=z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const errorCode=z.string().regex(/^[A-Za-z0-9_-]{1,16}$/);
const time=z.int().min(0).max(4102444799);
const unique=v=>new Set(v).size===v.length;
const aliases=(min,max)=>z.array(alias).min(min).max(max).refine(unique);
const range=z.strictObject({start:time,end:time}).refine(r=>r.start<r.end);
const episode=z.strictObject({id:recordId,start:time,end:time,impactCertified:z.boolean()});
const operational=z.strictObject({id:recordId,start:time,end:time,state:z.enum(["operational","unknown"])});
const configuration=z.strictObject({
 version:z.literal(1),
 scope:z.strictObject({tenant:alias,environment:alias,service:alias,policyId:alias,start:time,end:time,
  authorizedAccounts:aliases(1,8),authorizedBusinessServices:aliases(1,1)}),
 policy:z.strictObject({minimumSeparationSeconds:z.int().min(1).max(31*86400),windowSeconds:z.int().min(1).max(43200),
  minAfter:z.int().min(1).max(40),minDelta:z.int().min(1).max(40),minEpisodes:z.int().min(2).max(6)}),
 cohortComplete:z.boolean(),historyComplete:z.boolean(),servicesComplete:z.boolean(),
 historyStatus:z.enum(["complete","partial","unavailable","access_denied","evidence_stale","invalid_observation"]),
 historyBasis:z.literal("certified_intervals"),
 pagerduty:z.strictObject({account:alias,region:z.enum(["us","eu"]),incidentId:alias,incident:providerId,
   technicalServiceId:providerId,businessServiceId:providerId,openedAt:time}),
 episodes:z.array(episode).max(32),operational:z.array(operational).max(32),
 aws:z.strictObject({account:alias,service:alias,logGroupAlias:alias,logGroupName:z.string().regex(/^[.\-_/#A-Za-z0-9]{1,512}$/),
   connection:z.strictObject({accountId:z.string().regex(/^\d{12}$/),region:z.string().regex(/^(us|eu|ap|af|il|mx|ca|me|sa)-(north|south|east|west|central|northeast|northwest|southeast|southwest)-[1-9]$/)}),
   operations:z.array(alias.refine(v=>v===v.toLowerCase())).min(1).max(40).refine(unique),
   codes:z.array(errorCode).min(1).max(40).refine(unique),emissionAttested:z.boolean(),
   population:z.literal("all_structured_error_events_in_selected_log_group"),
   labelBasis:z.literal("explicit_case_sensitive_codes_and_operation_allowlist")}),
});
const pdId="pagerduty/incident_health_snapshot",awsId="aws-cloudwatch/log_error_investigation";
const digest=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
const isDigest=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const errors=new Set(["access_denied","rate_limited","timeout","scope_mismatch","invalid_observation","invalid_response","upstream_failed",
 "read_limit","response_too_large","not_configured","not_found","evidence_stale","invalid_config","partial","unavailable"]);
const errorCodeOf=e=>errors.has(e?.code)?e.code:"invalid_observation";
const scopeError=()=>new CollectionFailure("scope_mismatch");
const invalid=()=>({version:1,candidate:"OPS-12",state:"invalid",reason:"invalid_config",action:null,metrics:{},episodes:[],ranked:[],gaps:[],
 evidence:[],causality:"not_established",limitations:["Invalid host configuration; no provider reads started."]});
const selection=source=>({version:1,bindScope:true,sources:[source]});

function prepare(raw,now){
 const p=configuration.safeParse(raw);
 if(!p.success)return null;
 const h=p.data,asOf=h.scope.end,a=h.aws;
 const base={scope:h.scope,asOf,policy:h.policy,cohortComplete:h.cohortComplete,episodes:h.episodes,operational:h.operational,
  logBinding:{service:a.service,account:a.account,logGroupAlias:a.logGroupAlias,operations:a.operations,codes:a.codes,
    mode:"explicit",normalization:"operation_code_v1",emissionAttested:a.emissionAttested,population:a.population,labelBasis:a.labelBasis},
  logPairs:[],observations:[],sourceStatus:{impactLedger:"unavailable",logs:"unavailable"}};
 if(!validCore(base)||!bindingValid(base)||asOf>now||!h.scope.authorizedAccounts.includes(h.pagerduty.account)||
    h.pagerduty.openedAt>h.scope.start||(h.historyStatus==="complete")!==h.historyComplete)return null;
 if(h.historyStatus!=="complete"||!h.servicesComplete)return {h,base,historyFailure:h.historyStatus==="complete"?"partial":h.historyStatus};
 if(!a.emissionAttested)return {h,base,domainError:{reason:"signature_identity_unverified",action:"verify_signature",gaps:["logBinding"]}};
 const plan=historyPlan(base);
 if(plan.reason)return {h,base,domainError:plan};
 // This first pilot uses a single authorized incident anchor and one business
 // member. All impact/operational intervals are independently certified host
 // ledger data; the collector must not manufacture history from point status.
 const pdOptions=pd[pdId].config.safeParse({incidentId:h.pagerduty.incidentId,incident:h.pagerduty.incident,
   serviceId:h.pagerduty.technicalServiceId,cutoff:asOf,historicalServiceIds:[h.pagerduty.businessServiceId],
   servicesComplete:h.servicesComplete,historyComplete:h.historyComplete,
   intervals:[...h.episodes.map(e=>({serviceId:h.pagerduty.businessServiceId,start:e.start,end:e.end,state:"impacted"})),
     ...h.operational.map(e=>({serviceId:h.pagerduty.businessServiceId,start:e.start,end:e.end,state:e.state}))]});
 if(!pdOptions.success)return null;
 const reads=plan.episodes.map(e=>({episode:e,source:{id:awsId,connection:a.connection,options:{
   scopeAlias:a.account,service:a.service,logGroupName:a.logGroupName,changeAt:e.start,
   secondsPerWindow:h.policy.windowSeconds,operations:a.operations,codes:a.codes}}}));
 return {h,base,plan,pdOptions:pdOptions.data,reads};
}
async function verifyHistory(p,deps,clock,signal){
 const {h,base,plan,pdOptions}=p;
 const open=prepareConnection(pdId,{region:h.pagerduty.region},deps);
 const startedAt=clock(),io=await open(startedAt,signal),raw=await pd[pdId].collect(pdOptions,io),finishedAt=clock();
 signal.throwIfAborted();
 const data=recovery.source.parse(raw);
 if(!isDeepStrictEqual(data,raw)||data.incidentId!==h.pagerduty.incidentId||data.openedAt!==h.pagerduty.openedAt||
    data.cutoff!==base.asOf||!data.servicesComplete||!data.historyComplete||data.services.length!==1||
    data.services[0].serviceId!=="business1"||finishedAt<startedAt)throw scopeError();
 // The existing collector builds aliases from the union of historical and
 // currently impacted IDs. A second member means ambiguous/out-of-pilot scope.
 const tool=bindDecisions({version:1,sources:[{id:pdId,data}]}).values().next().value;
 const query={incidentId:h.pagerduty.incidentId,minimumStableMinutes:Math.max(1,Math.min(43200,Math.ceil(h.policy.minimumSeparationSeconds/60)))};
 const result=await tool.invoke(query,signal);
 if(result.isError)throw Error("history analysis failed");
 const f=result.structuredContent?.findings;
 if(!f||!isDigest(f.sourceSha256)||!recovery.answer.safeParse(f.answer).success||f.answer.services.length!==1||
    f.answer.services[0].serviceId!=="business1"||f.answer.cutoff!==base.asOf)throw Error("invalid history answer");
 const service=f.answer.services[0],expected=plan.episodes.map(e=>({start:e.start,end:e.end}));
 if(!isDeepStrictEqual(service.impactIntervals,expected))throw Error("impact projection mismatch");
 // Compare all certified operational intervals after normalization with the
 // analyzer's uncertainty. Extra gaps outside needed controls are disclosed,
 // not turned into operational coverage. No use of current point for history.
 const requiredOperational=partitions(h.operational,base.scope.start,base.asOf).filter(s=>s.state==="operational");
 if(requiredOperational.some(r=>service.uncertainIntervals.some(g=>g.start<r.end&&r.start<g.end)))throw Error("history projection mismatch");
 return {diagnosticId:pdId,account:h.pagerduty.account,sourceSha256:f.sourceSha256,
   ledgerSha256:digest({episodes:h.episodes,operational:h.operational,scope:h.scope,cohortComplete:h.cohortComplete}),
   startedAt,finishedAt,cutoff:base.asOf,kind:"host_certified_history_validated_by_existing_diagnostic",
   currentPointUsed:false};
}
async function readPair(p,item,deps,clock,signal){
 const {h,base}=p,e=item.episode,W=h.policy.windowSeconds;
 signal.throwIfAborted();
 const startedAt=clock();
 const {registry}=await collectBatch(selection(item.source),{...deps,signal,maxWorkers:1});
 signal.throwIfAborted();
 const tools=[...registry.values()];
 if(tools.length!==1||tools[0].id!==awsId)throw Error("unexpected diagnostic");
 const tool=tools[0],result=await tool.invoke({},signal),finishedAt=clock();
 if(result.isError)throw Error("log analysis failed");
 const f=result.structuredContent?.findings;
 if(!f||!isDigest(f.sourceSha256)||!logs.answer.safeParse(f.answer).success||
   f.query.service!==h.scope.service||f.query.changeAt!==e.start||
   f.answer.secondsPerWindow!==W||f.answer.normalization!=="operation_code_v1"||
   !tool.snapshot||tool.snapshot.startedAt<startedAt||tool.snapshot.startedAt>finishedAt||finishedAt<startedAt)throw scopeError();
 const a=f.answer,complete=a.status==="complete"&&a.beforeComplete&&a.afterComplete&&
   a.conflicts.length===0&&a.unresolved.length===0;
 const pair={id:"pair"+(base.logPairs.length+1),episode:e.id,start:e.start-W,changeAt:e.start,end:e.start+W,
   beforeComplete:a.beforeComplete,afterComplete:a.afterComplete,normalization:a.normalization,
   emissionAttested:h.aws.emissionAttested,populationComplete:complete,identityMode:"explicit",
   account:h.aws.account,observedAt:tool.snapshot.startedAt,unresolvedCount:a.unresolved.length,conflictCount:a.conflicts.length};
 const observations=a.groups.map((g,i)=>({id:"obs"+(base.logPairs.length+1)+"-"+(i+1),episode:e.id,
   operation:g.operation,code:g.code,before:g.before,after:g.after,beforeComplete:a.beforeComplete,
   afterComplete:a.afterComplete,normalization:a.normalization}));
 return {pair,observations,evidence:{diagnosticId:awsId,account:h.aws.account,episode:e.id,sourceSha256:f.sourceSha256,
   window:{start:pair.start,changeAt:pair.changeAt,end:pair.end},startedAt:tool.snapshot.startedAt,finishedAt,
   kind:complete?"complete_paired_error_population":"partial_paired_error_population"}};
}
export async function collectRecurrence(raw,dependencies={}){
 const clock=()=>Math.floor((dependencies.clock??Date.now)()/1000),p=prepare(raw,clock());
 if(!p)return invalid();
 const {h,base,reads}=p,evidence=[],missing=[];
 const signal=dependencies.signal?AbortSignal.any([dependencies.signal,AbortSignal.timeout(180000)]):AbortSignal.timeout(180000);
 function report(override){
   base.evaluatedAt=clock();
   const result=override??analyzeRecurrence(base);
   const full={...result,scope:{tenant:h.scope.tenant,environment:h.scope.environment,service:h.scope.service,
      policyId:h.scope.policyId,start:h.scope.start,end:h.scope.end},asOf:base.asOf,evaluatedAt:base.evaluatedAt,
      evidence,missing,accountIdentity:{pagerduty:"host_attested",aws:"verified_by_existing_sts_when_collected"}};
   if(Buffer.byteLength(JSON.stringify(full))>20000)return {...invalid(),state:"inconclusive",reason:"report_size_limit",action:"verify_required_source"};
   return full;
 }
 if(p.historyFailure){base.sourceStatus.impactLedger=p.historyFailure;return report();}
 if(p.domainError)return report({...invalid(),state:"inconclusive",reason:p.domainError.reason,
   action:p.domainError.action,gaps:p.domainError.gaps??[],limitations:["Host evidence cannot certify this episode cohort; no provider reads started."]});
 // Validate the fixed AWS selections before any provider read. Repeated IDs
 // are handled in distinct bounded batches, not by changing the registry.
 try{
   signal.throwIfAborted();
   for(const item of reads){signal.throwIfAborted();await preflight(selection(item.source),dependencies);}
 }catch(e){
   // No sources collected. Surface the actual failing preflight without
   // claiming that the impact ledger has been verified.
   return report({...invalid(),state:"inconclusive",reason:"required_source_"+(signal.aborted?"timeout":errorCodeOf(e)),
     action:"verify_required_source",gaps:["logs"],limitations:["Provider preflight failed; no provider reads started."]});
 }
 try{
   evidence.push(await verifyHistory(p,dependencies,clock,signal));
   base.sourceStatus.impactLedger="complete";
 }catch(e){base.sourceStatus.impactLedger=signal.aborted?"timeout":errorCodeOf(e);return report();}
 for(const item of reads){
   try{
     const r=await readPair(p,item,dependencies,clock,signal);
     base.logPairs.push(r.pair);base.observations.push(...r.observations);evidence.push(r.evidence);
     // Keep the partial observation, but do not infer a global ranking or
     // zero missing signatures. Stop further reads once mandatory coverage fails.
     if(!r.pair.populationComplete){
       base.sourceStatus.logs="complete";
       missing.push({episode:item.episode.id,reason:"partial_paired_error_population"});
       return report();
     }
   }catch(e){
     base.sourceStatus.logs=signal.aborted?"timeout":errorCodeOf(e);
     missing.push({episode:item.episode.id,reason:base.sourceStatus.logs});return report();
   }
 }
 base.sourceStatus.logs=signal.aborted?"timeout":"complete";
 return report();
}

// Host-only opt-in launcher: expose the exact configuration schema and a
// credential-free semantic preview. Never return the private source plan.
export const hostConfigSchema=configuration;
export function inspectHostConfig(raw,now){
 const p=prepare(raw,now);
 if(!p)throw Error("invalid_config");
 const reason=p.domainError?.reason??(p.domainError===true?"invalid_evidence":p.historyFailure?"required_source_"+p.historyFailure:null);
 return {status:reason?"evidence_incomplete":"configuration_valid",reason:reason??null};
}
