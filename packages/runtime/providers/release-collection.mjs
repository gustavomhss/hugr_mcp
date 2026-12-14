// Opt-in REL/1. Scope and intent are host-owned.
// Uses the existing transport (read-only, scoped credentials, deadlines and caps).
import { createHash } from "node:crypto";
import { z } from "zod";
import { prepareConnection, connectionSchema, CollectionFailure } from "./transport.mjs";
import { collectors as awsTasks } from "./tasks/aws-metrics.mjs";
import { analyzeRelease } from "./release-intelligence.mjs";
import { collectReleaseCensus, collectors as sentryCollectors } from "./sentry.mjs";

const obj=z.strictObject;
const alias=z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/);
const native=z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/);
const dep=native.regex(/^dpl_/), team=native.regex(/^team_/), project=native.regex(/^prj_/);
const sha=z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/);
const time=z.int().min(0).max(4102444799), ms=z.int().min(1000000000000).max(4102444799999);
const environment=z.enum(["production","staging"]);
const bool=z.boolean(), count=z.int().min(0).max(1e12);
const repo=z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/).max(128);
const uuid=z.string().regex(/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/);
const account=z.string().regex(/^[a-f0-9]{32}$/), suparef=z.string().regex(/^[a-z]{20}$/);
const version=z.string().regex(/^[0-9]{1,40}$/);
const hash=obj({basis:z.enum(["lf","bytes"]),sha256:z.string().regex(/^[a-f0-9]{64}$/)});
const unique=(rows,f)=>new Set(rows.map(f)).size===rows.length;
const scope=obj({service:alias,environment,mappingRef:alias,planRef:alias});
const vercel=obj({teamId:team,projectId:project,repository:repo,singleRepositoryAttested:z.literal(true)});
const identity=obj({deployment:dep,sha,environment});
const required=z.array(obj({nativeCheckId:native,checkId:alias,budgetSeconds:z.int().min(0).max(86400),hardBudget:bool})).min(1).max(24)
  .refine(r=>unique(r,x=>x.nativeCheckId)&&unique(r,x=>x.checkId));
const common={version:z.literal(1),scope,mappingVerified:z.literal(true),policyEffective:z.literal(true)};
const c1=obj({...common,candidate:z.literal("REL-01"),vercel,aliasId:native,approved:identity,expectedCandidate:identity.extend({stage:z.int().min(0).max(100)}),required,
  lookbackSeconds:z.int().min(60).max(86400).default(300),maxAgeSeconds:z.int().min(1).max(120).default(120),maxCaptureSkewSeconds:z.int().min(1).max(60).default(60)});
const c2=obj({...common,candidate:z.literal("REL-02"),vercel,failedDeployment:dep,sha,start:time,policyRef:alias,policyAtF:alias,policyAtR:alias,
  policySemanticsAttested:z.literal(true),retentionAttested:z.literal(true),checkHistoryAttested:z.literal(true),required});
const dimension=obj({Name:z.string().min(1).max(128),Value:z.string().min(1).max(128)});
const metric=obj({Namespace:z.string().min(1).max(128),MetricName:z.string().min(1).max(128),Dimensions:z.array(dimension).max(15)});
const aws=obj({connection:connectionSchema("aws"),metric,versionDimension:z.string().min(1).max(128),a:z.string().min(1).max(128),b:z.string().min(1).max(128),
  schedule:z.array(obj({at:time,targetBps:z.int().min(0).max(10000)})).min(1).max(48)});
const attribute=z.string().regex(/^[a-zA-Z][a-zA-Z0-9_.]{0,63}$/);
const sentrySource=obj({connection:connectionSchema("sentry"),organization:z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/),
  projectId:z.string().regex(/^[1-9][0-9]{0,19}$/),projectSlug:z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/),
  marker:attribute,value:z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$/),
  fields:obj({request:attribute,route:attribute,version:attribute,withError:attribute}),
  versionA:z.string().min(1).max(200),versionB:z.string().min(1).max(200),
  populationEquivalentAttested:z.literal(true),mappingRef:alias,ingestionCompleteThrough:time});
const controlSource=obj({vercel,aliasId:native,approved:identity,expectedCandidate:identity.extend({stage:z.int().min(0).max(100)}),
  mappingRef:alias,expectedPercentBps:z.int().min(0).max(10000),effectiveFrom:time,effectiveUntil:time});
const c6=obj({...common,candidate:z.literal("REL-06"),window:obj({start:time,end:time}),period:z.int().min(60).max(3600).multipleOf(60),
  minTotal:z.int().min(1).max(1e12),toleranceBps:z.int().min(0).max(10000),populationAttested:z.literal(true),versionMappingAttested:z.literal(true),
  unit:z.literal("final_request"),ingestionCompleteThrough:time,aws,
  // Choose at most one independent census; both require explicit population equivalence.
  independentSentry:sentrySource.optional(),control:controlSource.optional(),
  independentCensus:obj({populationEquivalentAttested:z.literal(true),mappingRef:alias,window:obj({start:time,end:time}),
    counters:z.array(obj({at:time,a:count,b:count,total:count})).min(1).max(48)}).optional()});
const selectorBase={environment,authorized:z.literal(true),releaseMappingAttested:z.literal(true)};
const selectors=z.discriminatedUnion("provider",[
  obj({...selectorBase,provider:z.literal("vercel"),deployment:dep}),
  obj({...selectorBase,provider:z.literal("supabase"),ref:suparef}),
  obj({...selectorBase,provider:z.literal("cloudflare"),account,script:z.string().regex(/^[a-z0-9][a-z0-9_-]{0,62}$/),versionId:uuid})
]);
const nodeBase={id:alias,selectorRef:alias,requires:z.array(alias).max(4)};
const nodes=z.discriminatedUnion("kind",[
  obj({...nodeBase,kind:z.literal("migration_record"),expected:obj({version,requireContent:bool,hash:hash.nullable().optional()})
    .refine(v=>!v.requireContent||v.hash!=null)}),
  obj({...nodeBase,kind:z.literal("flag_default"),expected:obj({slug:z.string().min(1).max(128),value:z.union([bool,z.literal("absent")])})}),
  obj({...nodeBase,kind:z.literal("build_key"),expected:obj({key:z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,255}$/),requiredPresence:bool})}),
  obj({...nodeBase,kind:z.literal("worker_binding"),expected:obj({name:native,kind:z.enum(["d1","kv"]),targetId:z.union([uuid,account])})
    .refine(v=>v.kind==="d1"?uuid.safeParse(v.targetId).success:account.safeParse(v.targetId).success)})
]);
const receipt=obj({node:alias,ref:suparef,environment,version,observedAt:time,appliedHash:hash.nullable(),notApplied:bool});
const c10=obj({...common,candidate:z.literal("REL-10"),vercel,release:obj({deployment:dep,repository:repo,sha,target:environment}),
  nodes:z.array(nodes).min(2).max(12),selectors:z.record(alias,selectors),migrationReceipts:z.array(receipt).max(12).default([])});
export const releasePlanSchema=z.discriminatedUnion("candidate",[c1,c2,c6,c10]);

const digest=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
const mask=(kind,v)=>v==null?null:kind+"_"+digest(String(v)).slice(0,24);
function assert(ok,code="partial"){if(!ok)throw new CollectionFailure(code);}
const parse=(schema,value)=>{const r=schema.safeParse(value);assert(r.success);return r.data;};
const owner=(v)=>({ownerId:z.literal(v.teamId),projectId:z.literal(v.projectId)});
const noPages={pagination:z.never().optional()};
const statusCode=e=>e instanceof CollectionFailure?({access_denied:"denied",invalid_response:"partial",response_too_large:"partial",read_limit:"partial",invalid_config:"partial"}[e.code]??e.code):"partial";
const route={
 references:{source:"vercel/canary_rollback_context",path:"rollingRelease.activeStage/currentDeployment/canaryDeployment; alias.deploymentId; deployment.gitSource.sha"},
 checks:{source:"vercel/check_gated_promotion",path:"runs[].checkId/status/conclusion/createdAt/startedAt/completedAt"},
 checksF:{source:"vercel/check_gated_promotion",path:"failed deployment runs[] at failure cutoff"},
 checksR:{source:"vercel/check_gated_promotion",path:"retry deployment runs[] at observation cutoff"},
 history:{source:"vercel/deployment_failure_triage",path:"deployments[].readyState/gitSource.sha/ready; deployment.buildErrorAt; pagination.next"},
 aws:{source:"aws-cloudwatch/get_metric_data",path:"MetricDataResults[].Timestamps/Values/StatusCode; NextToken; reconciliation.total"},
 identity:{source:"vercel/canary_rollback_context",path:"deployment.id/ownerId/projectId/gitSource.sha/target"},
 migration:{source:"supabase/schema_deploy_gate",path:"database/migrations[].version; independent hash/negative receipt"},
 flag:{source:"vercel/feature_flag_deployment_state",path:"flags[].slug/defaultValue/projectMismatch; status.flagCount"},
 build:{source:"vercel/broken_env_recovery_check",path:"deployment.build.env; buildSkipped; buildingAt"},
 worker:{source:"cloudflare/worker_dependency_diagnosis",path:"version.resources.bindings; resource.uuid/id"},
 policy:{source:"host/approved_policy",path:"policyRef and required native IDs"},
 plan:{source:"host/approved_plan",path:"window, schedule and population contract"},
 sentry:{source:"sentry/deploy_regression_report",path:"scoped final-request logs; unique request IDs, version and timestamp; closed census"},
 vercel:{source:"vercel/canary_rollback_context",path:"bracketed control stage and percentage, exact stable/canary/alias identities; effective approved stage"},
};
function commonInput(plan,window,now){return {scope:plan.scope,window,cutoff:window.end,observedAt:now,mappingVerified:true,policyEffective:true,sourceStatus:{}};}
function safeRequired(r){return r.map(({checkId,budgetSeconds,hardBudget})=>({checkId,budgetSeconds,hardBudget}));}
function checkRunProjection(rows,v,rawId,required){
 const byNative=new Map(required.map(r=>[r.nativeCheckId,r.checkId]));
 const schema=z.array(z.object({ownerId:z.literal(v.teamId),projectId:z.literal(v.projectId).optional(),deploymentId:z.literal(rawId),
   id:native,checkId:native.optional(),createdAt:ms,startedAt:ms.nullish(),completedAt:ms.nullish(),
   status:z.enum(["completed","queued","running"]),conclusion:z.enum(["canceled","failed","neutral","skipped","succeeded","timeout"]).nullish()})).max(128);
 assert(Array.isArray(rows)&&rows.every(r=>r?.ownerId===v.teamId&&r?.deploymentId===rawId&&(r.projectId===undefined||r.projectId===v.projectId)),"scope_mismatch");
 const list=parse(schema,rows);assert(unique(list,r=>r.id));
 return list.map(r=>({id:mask("run",r.id),deployment:mask("dep",rawId),checkId:byNative.get(r.checkId)??null,createdAtMs:r.createdAt,
   status:r.status,startedAtMs:r.startedAt??null,completedAtMs:r.completedAt??null,conclusion:r.conclusion??null}));
}
function depDetail(body,v,key){
 assert(body?.ownerId===v.teamId&&body?.projectId===v.projectId&&body?.id===key,"scope_mismatch");
 return parse(z.object({...owner(v),id:z.literal(key),target:environment.nullable(),customEnvironment:z.null().optional(),gitSource:z.object({sha:sha.optional()}).optional()}),body);
}
function hashIdentity(o){return {deployment:mask("dep",o.deployment),sha:o.sha,environment:o.environment,...(o.stage!==undefined?{stage:o.stage}:{})};}
function sentryConfig(p){
 const s=p.independentSentry;
 return {organization:s.organization,projectId:s.projectId,projectSlug:s.projectSlug,
   environment:p.scope.environment,start:p.window.start,end:p.window.end,
   release:"B",previous:"A",marker:s.marker,value:s.value,fields:s.fields,coverage:"complete",
   routes:"observed",versions:[{value:s.versionA,alias:"A"},{value:s.versionB,alias:"B"}]};
}
function validPlan(p,now){
 const fail=()=>{throw new CollectionFailure("invalid_config");};
 if(p.candidate==="REL-01"){
   if(p.approved.environment!==p.scope.environment||p.expectedCandidate.environment!==p.scope.environment||p.approved.deployment===p.expectedCandidate.deployment)fail();
 }else if(p.candidate==="REL-02"){
   if(p.scope.environment!=="production"||p.start>=now||now-p.start>14*86400)fail();
 }else if(p.candidate==="REL-06"){
   const {start,end}=p.window;
   if(start>=end||end>now||start%p.period||end%p.period||now-start>14*86400||(end-start)/p.period>48||p.aws.a===p.aws.b||
     !unique(p.aws.metric.Dimensions,r=>r.Name)||p.aws.metric.Dimensions.some(d=>d.Name===p.aws.versionDimension)||
     !p.aws.schedule.every((r,i)=>r.at>=start&&r.at<end&&r.at%p.period===0&&(!i||p.aws.schedule[i-1].at<r.at)))fail();
   if(p.independentCensus&&(p.independentCensus.mappingRef!==p.scope.mappingRef||p.independentCensus.window.start!==start||p.independentCensus.window.end!==end||
      !unique(p.independentCensus.counters,r=>r.at)))fail();
   if(p.independentCensus&&p.independentSentry)fail();
   if(p.independentSentry){
     const s=p.independentSentry;
     if(s.mappingRef!==p.scope.mappingRef||s.ingestionCompleteThrough<end||s.ingestionCompleteThrough>now||
        s.versionA===s.versionB||!sentryCollectors["sentry/deploy_regression_report"].config.safeParse(sentryConfig(p)).success)fail();
   }
   if(p.control){
     const c=p.control;
     if(c.mappingRef!==p.scope.mappingRef||c.approved.environment!==p.scope.environment||
        c.expectedCandidate.environment!==p.scope.environment||c.approved.deployment===c.expectedCandidate.deployment||
        c.effectiveFrom>now||c.effectiveUntil<=now||c.effectiveFrom>=c.effectiveUntil)fail();
   }
 }else{
   if(p.release.repository!==p.vercel.repository||p.release.target!==p.scope.environment||Object.keys(p.selectors).length>3||
      !unique(p.migrationReceipts,r=>r.node)||p.migrationReceipts.some(r=>!p.nodes.some(n=>n.id===r.node&&n.kind==="migration_record")))fail();
   for(const n of p.nodes){const s=p.selectors[n.selectorRef];if(s?.provider==="vercel"&&s.deployment!==p.release.deployment)fail();}
   const pre=analyzeRelease("REL-10",{...commonInput(p,{start:now-1,end:now},now),release:p.release,nodes:p.nodes,selectors:p.selectors});
   if(pre.state==="invalid")fail();
 }
}

function checkedPlan(raw,clock=Date.now){
 const parsed=releasePlanSchema.safeParse(raw);
 assert(parsed.success,"invalid_config");const plan=parsed.data;
 const now=Math.floor(clock()/1000);
 assert(Number.isSafeInteger(now)&&now>=1,"invalid_config");
 validPlan(plan,now);
 return {plan,now};
}
export function releasePlan(raw,{clock=Date.now}={}){
 const {plan}=checkedPlan(raw,clock);
 const providers=plan.candidate==="REL-06"?["aws",...(plan.independentSentry?["sentry"]:[]),...(plan.control?["vercel"]:[])]:
   plan.candidate==="REL-10"?[...new Set(["vercel",...plan.nodes.map(n=>plan.selectors[n.selectorRef].provider)])]:["vercel"];
 const requiredEvidence=plan.candidate==="REL-01"?["references","checks","policy"]:
   plan.candidate==="REL-02"?["history","checksF","checksR","policy"]:
   plan.candidate==="REL-06"?["aws","plan",...(plan.independentSentry||plan.independentCensus?["sentry"]:[]),...(plan.control?["vercel"]:[])]:
   [...new Set(["identity",...plan.nodes.map(n=>({migration_record:"migration",flag_default:"flag",build_key:"build",worker_binding:"worker"})[n.kind])])];
 return {version:1,candidate:plan.candidate,scope:plan.scope,providers,requiredEvidence,providerAccess:"not_checked",
   readOnly:true,remediationExecuted:false,releaseApproved:false,maximumReads:64,
   ...(plan.candidate==="REL-06"?{optionalCensus:plan.independentSentry?"direct_sentry":plan.independentCensus?"host_receipt":"not_selected",optionalControl:plan.control?"vercel":"not_selected"}:{})};
}
export async function collectRelease(raw,dependencies={}){
 const clock=()=>Math.floor((dependencies.clock??Date.now)()/1000);
 const {plan,now:startNow}=checkedPlan(raw,dependencies.clock??Date.now);
 // Collection uses a single deadline and sequential reads; no retry.
 const timeout=AbortSignal.timeout(60000),signal=dependencies.signal?AbortSignal.any([dependencies.signal,timeout]):timeout;
 const ios=new Map(),receipts=new Map();
 let reads=0;
 const budget=()=>{signal.throwIfAborted();assert(reads<64,"read_limit");reads++;};
 async function ioFor(provider,connection={}){
   if(!ios.has(provider)){
     if(provider==="aws")budget(); // STS is an actual read in prepareConnection.
     const io=await prepareConnection(provider==="aws"?"aws-cloudwatch/get_metric_data":provider+"/release_intelligence",connection,dependencies)(startNow,signal);
     ios.set(provider,{...io,get:io.get?async(...args)=>{budget();return io.get(...args);}:undefined,
       aws:io.aws?async(...args)=>{budget();return io.aws(...args);}:undefined});
   }
   return ios.get(provider);
 }
 async function capture(x,key,fn,fallback){
   let data;
   try{data=await fn();x.sourceStatus[key]="complete";}
   catch(e){x.sourceStatus[key]=signal.aborted?"timeout":statusCode(e);data=fallback;}
   receipts.set(key,{key,...route[key],status:x.sourceStatus[key],observedAt:clock(),sha256:x.sourceStatus[key]==="complete"?digest(data):null});
   return data;
 }
 function host(x,key,value){x.sourceStatus[key]="complete";receipts.set(key,{key,...route[key],status:"complete",observedAt:clock(),sha256:digest(value)});}
 async function vread(v,path,query={}){
   const io=await ioFor("vercel");
   const revision=path.startsWith("/v13/deployments/")?{withGitRepoInfo:"true"}:{};
   const {body,headers}=await io.get(path,{teamId:v.teamId,...query,...revision});
   assert(!headers?.get?.("link")&&!headers?.link);
   return body;
 }
 async function detail(v,key){return depDetail(await vread(v,"/v13/deployments/"+key),v,key);}
 async function readChecks(v,key,required){
   const body=parse(z.object({...noPages,runs:z.array(z.unknown()).max(128)}),await vread(v,"/v2/deployments/"+key+"/check-runs"));
   return checkRunProjection(body.runs,v,key,required);
 }
 async function refs(p){
   const v=p.vercel;
   const roll=parse(z.object({rollingRelease:z.object({state:z.literal("ACTIVE"),activeStage:z.object({index:z.int().nonnegative(),targetPercentage:z.number().min(0).max(100)}),
      canaryDeployment:z.object({id:dep}),currentDeployment:z.object({id:dep})})}),await vread(v,"/v1/projects/"+v.projectId+"/rolling-release")).rollingRelease;
   const a=parse(z.object({uid:z.literal(p.aliasId),projectId:z.literal(v.projectId),deploymentId:dep.nullable(),deletedAt:z.null().optional(),
     redirect:z.null().optional(),microfrontends:z.never().optional()}),await vread(v,"/v4/aliases/"+p.aliasId,{projectId:v.projectId}));
   assert(roll.canaryDeployment.id!==roll.currentDeployment.id);
   return {at:clock(),stage:roll.activeStage.index,percent:roll.activeStage.targetPercentage,canary:roll.canaryDeployment.id,stable:roll.currentDeployment.id,alias:a.deploymentId};
 }
 function refProjection(r){return {...r,canary:mask("dep",r.canary),stable:mask("dep",r.stable),alias:mask("dep",r.alias)};}
 let x;
 if(plan.candidate==="REL-01"){
   x={...commonInput(plan,{start:startNow-plan.lookbackSeconds,end:startNow},startNow),approved:hashIdentity(plan.approved),expectedCandidate:hashIdentity(plan.expectedCandidate),
      required:safeRequired(plan.required),maxAgeSeconds:plan.maxAgeSeconds,maxCaptureSkewSeconds:plan.maxCaptureSkewSeconds,deploymentDetails:{},checkRuns:[]};
   host(x,"policy",plan.required);
   let first,last,checkAt=startNow;
   const a=await capture(x,"references",async()=>{
     first=await refs(plan);
     const keys=[...new Set([first.stable,first.alias,plan.expectedCandidate.deployment].filter(Boolean))];
     const details={};
     for(const key of keys){const d=await detail(plan.vercel,key);details[mask("dep",key)]={sha:d.gitSource?.sha??null,environment:d.target,scopeVerified:true};}
     x.deploymentDetails=details;
     return {first:refProjection(first),details};
   },null);
   x.checkRuns=await capture(x,"checks",async()=>{checkAt=clock();return readChecks(plan.vercel,plan.expectedCandidate.deployment,plan.required);},[]);
   if(a){
     const bracket=await capture(x,"references",async()=>{last=await refs(plan);return {first:a.first,last:refProjection(last),details:a.details};},null);
     if(bracket)x.references={first:bracket.first,last:bracket.last};
   }
   x.observedAt=clock();x.cutoff=x.window.end=Math.min(checkAt,x.observedAt);
 }else if(plan.candidate==="REL-02"){
   x={...commonInput(plan,{start:plan.start,end:startNow},startNow),repository:plan.vercel.repository,sha:plan.sha,target:"production",failedDeployment:mask("dep",plan.failedDeployment),
     policyRef:plan.policyRef,policyAtF:plan.policyAtF,policyAtR:plan.policyAtR,policySemanticsAttested:true,retentionAttested:true,required:safeRequired(plan.required),checkRuns:{}};
   host(x,"policy",{required:plan.required,policyRef:plan.policyRef,policyAtF:plan.policyAtF,policyAtR:plan.policyAtR});
   const nativeByAlias=new Map();
   x.attempts=await capture(x,"history",async()=>{
     const v=plan.vercel,records=[],seen=new Set();let next=null,page=0;
     const pageSchema=z.object({deployments:z.array(z.object({...owner(v),id:dep,target:z.literal("production"),customEnvironment:z.null().optional(),
       createdAt:ms,readyState:z.enum(["READY","ERROR","BUILDING","INITIALIZING","QUEUED","CANCELED","BLOCKED","DELETED"]),ready:ms.nullish(),
       gitSource:z.object({sha:sha.optional()}).optional()})).max(48),pagination:z.object({count:z.int().nonnegative(),next:ms.nullable()})});
     do{
       assert(++page<=8);
       const b=parse(pageSchema,await vread(v,"/v7/deployments",{projectId:v.projectId,target:"production",limit:"48",...(next?{until:String(next)}:{})}));
       assert(b.pagination.count===b.deployments.length&&(!b.pagination.next||(b.deployments.length&&(!next||b.pagination.next<next))));
       for(const d of b.deployments){assert(!seen.has(d.id));seen.add(d.id);records.push(d);}
       next=b.pagination.next;
     }while(next);
     const out=[];
     for(const d of records){
       if(d.createdAt>=startNow*1000)continue;
       // A nonterminal or deleted record with no exact outcome time cannot
       // establish a complete ordered history, even if an older retry is green.
       assert(d.readyState==="ERROR"||d.readyState==="READY");
       let at=d.ready;
       if(d.readyState==="ERROR"){
         const er=parse(z.object({...owner(v),id:z.literal(d.id),target:z.literal("production"),customEnvironment:z.null().optional(),readyState:z.literal("ERROR"),
            buildErrorAt:ms.nullish(),gitSource:z.object({sha:sha.optional()}).optional()}),await vread(v,"/v13/deployments/"+d.id));
         assert(!er.gitSource?.sha||er.gitSource.sha===d.gitSource?.sha);
         at=er.buildErrorAt;
       }
       assert(at!=null&&at>=d.createdAt);
       if(at<plan.start*1000||at>=startNow*1000)continue;
       assert(d.gitSource?.sha&&out.length<48);
       const alias=mask("dep",d.id);nativeByAlias.set(alias,d.id);
       out.push({deployment:alias,repository:v.repository,sha:d.gitSource.sha,target:"production",outcome:d.readyState,outcomeAtMs:at,scopeVerified:true});
     }
     return out;
   },[]);
   if(x.sourceStatus.history==="complete"){
     const f=x.attempts.find(a=>a.deployment===x.failedDeployment&&a.sha===plan.sha&&a.outcome==="ERROR");
     const candidates=f?x.attempts.filter(a=>a.sha===plan.sha&&a.outcomeAtMs>f.outcomeAtMs).sort((a,b)=>b.outcomeAtMs-a.outcomeAtMs):[];
     const r=candidates[0];
     if(f&&r&&r.outcome==="READY"&&candidates[1]?.outcomeAtMs!==r.outcomeAtMs){
       for(const [key,attempt] of [["checksF",f],["checksR",r]]){
         x.checkRuns[attempt.deployment]=await capture(x,key,async()=>{
           const id=nativeByAlias.get(attempt.deployment),d=await detail(plan.vercel,id);
           assert(d.target==="production"&&d.gitSource?.sha===attempt.sha,"scope_mismatch");
           return readChecks(plan.vercel,id,plan.required);
         },[]);
       }
     }
   }
   x.observedAt=clock();
 }else if(plan.candidate==="REL-06"){
   x={...commonInput(plan,plan.window,startNow),period:plan.period,minTotal:plan.minTotal,toleranceBps:plan.toleranceBps,populationAttested:true,
     versionMappingAttested:true,reconcileTotal:true,unit:plan.unit,ingestionCompleteThrough:plan.ingestionCompleteThrough};
   host(x,"plan",{window:plan.window,schedule:plan.aws.schedule,metric:plan.aws.metric,mapping:plan.scope.mappingRef});
   x.buckets=await capture(x,"aws",async()=>{
     const entry=awsTasks["aws-cloudwatch/get_metric_data"];
     const options=entry.config.parse({metric:plan.aws.metric,start:plan.window.start,period:plan.period,periods:(plan.window.end-plan.window.start)/plan.period,
       versionDimension:plan.aws.versionDimension,a:plan.aws.a,b:plan.aws.b,reconcileTotal:true,tolerancePoints:plan.toleranceBps/100,
       schedule:plan.aws.schedule.map(r=>({at:r.at,targetB:r.targetBps/100}))});
     const answer=await entry.collect(options,await ioFor("aws",plan.aws.connection));
     return answer.periods.map(r=>({at:r.at,a:r.a,b:r.b,total:r.reconciliation?.total??null,targetBps:r.targetB==null?null:Math.round(r.targetB*100)}));
   },[]);
   x.sourceStatus.vercel="not_selected";x.sourceStatus.sentry="not_selected";
   if(plan.independentCensus){
     host(x,"sentry",plan.independentCensus);
     // A host receipt is not a live Sentry read.
     Object.assign(receipts.get("sentry"),{source:"host/independent_census",path:"attested same-population counters"});
     x.sentryCounters=plan.independentCensus.counters;x.sentryPopulationEquivalentAttested=true;
   }else if(plan.independentSentry){
     const s=plan.independentSentry;
     x.sentryCounters=await capture(x,"sentry",async()=>collectReleaseCensus(sentryConfig(plan),plan.period,await ioFor("sentry",s.connection)),[]);
     x.sentryPopulationEquivalentAttested=true;
   }
   if(plan.control){
     const p=plan.control;
     x.controlObservation=await capture(x,"vercel",async()=>{
       const first=await refs(p);
       // A control from another deployment pair is not comparable to this traffic plan.
       assert(first.stable===p.approved.deployment&&first.canary===p.expectedCandidate.deployment&&first.alias===p.approved.deployment,"scope_mismatch");
       const [stable,canary]=[await detail(p.vercel,first.stable),await detail(p.vercel,first.canary)];
       assert(stable.gitSource?.sha===p.approved.sha&&canary.gitSource?.sha===p.expectedCandidate.sha&&
         stable.target===p.approved.environment&&canary.target===p.expectedCandidate.environment,"scope_mismatch");
       const last=await refs(p);
       assert(first.at>=p.effectiveFrom&&last.at<p.effectiveUntil&&last.at>=first.at&&last.at-first.at<=60&&
         ["stage","percent","stable","canary","alias"].every(k=>first[k]===last[k]));
       const observedBps=Math.round(last.percent*100);
       assert(observedBps/100===last.percent);
       return {at:last.at,stage:last.stage,expectedStage:p.expectedCandidate.stage,observedBps,expectedBps:p.expectedPercentBps,
         stable:mask("dep",last.stable),canary:mask("dep",last.canary)};
     },null);
   }
   x.observedAt=clock();
 }else{
   x={...commonInput(plan,{start:startNow-1,end:startNow},startNow),release:plan.release,nodes:plan.nodes,selectors:plan.selectors,observations:{}};
   const v=plan.vercel;
   x.observedDeployment=await capture(x,"identity",async()=>{
     const d=await detail(v,plan.release.deployment);
     return {deployment:d.id,repository:v.repository,sha:d.gitSource?.sha??null,target:d.target,scopeVerified:true,at:clock()};
   },null);
   const expected=x.release,observed=x.observedDeployment;
   if(observed&&observed.sha===expected.sha&&observed.target===expected.target&&observed.deployment===expected.deployment){
     const families={migration_record:"migration",flag_default:"flag",build_key:"build",worker_binding:"worker"};
     for(const family of ["migration","flag","build","worker"]){
       const ns=plan.nodes.filter(n=>families[n.kind]===family);if(!ns.length)continue;
       const values=await capture(x,family,async()=>{
         const result={};const cache=new Map();
         for(const n of ns){
           const s=plan.selectors[n.selectorRef],e=n.expected;let o;
           if(family==="migration"){
             if(!cache.has(n.selectorRef)){
               const io=await ioFor("supabase");const {body,headers}=await io.get("/v1/projects/"+s.ref+"/database/migrations",{});
               assert(!headers?.get?.("link")&&!headers?.link);
               const rows=parse(z.array(z.object({version})).max(24),body);assert(unique(rows,r=>r.version));
               cache.set(n.selectorRef,{rows,at:clock()});
             }
             const {rows,at}=cache.get(n.selectorRef);
             const rec=plan.migrationReceipts.find(r=>r.node===n.id&&r.ref===s.ref&&r.environment===s.environment&&r.version===e.version&&r.observedAt===at);
             o={ref:s.ref,version:e.version,listed:rows.some(r=>r.version===e.version),appliedHash:rec?.appliedHash??null,
               negativeReceipt:rec?.notApplied?{ref:s.ref,environment:s.environment,version:e.version,capturedAt:at,notApplied:true}:null,at};
           }else if(family==="flag"){
             if(!cache.has(n.selectorRef)){
               const b=parse(z.object({...noPages,flags:z.array(z.object({slug:z.string().min(1).max(128),projectMismatch:bool.optional(),defaultValue:z.unknown().optional()})).max(48),
                 status:z.object({deploymentId:z.literal(s.deployment),projectId:z.literal(v.projectId),flagCount:z.int().nonnegative(),responseStatus:z.literal(200)})}),await vread(v,"/v1/deployments/"+s.deployment+"/feature-flags"));
               assert(unique(b.flags,f=>f.slug));cache.set(n.selectorRef,{b,at:clock()});
             }
             const {b,at}=cache.get(n.selectorRef),f=b.flags.find(r=>r.slug===e.slug);
             o={deployment:s.deployment,slug:e.slug,listed:!!f,manifestComplete:b.status.flagCount===b.flags.length,
               defaultValue:f&&!f.projectMismatch&&typeof f.defaultValue==="boolean"?f.defaultValue:null,at};
           }else if(family==="build"){
             if(!cache.has(n.selectorRef)){
               const body=await vread(v,"/v13/deployments/"+s.deployment);const d=depDetail(body,v,s.deployment);
               assert(d.target===expected.target&&d.gitSource?.sha===expected.sha,"scope_mismatch");
               const b=parse(z.object({buildSkipped:z.literal(false),buildingAt:ms,build:z.object({env:z.array(z.string()).max(4096)})}),body);
               assert(b.buildingAt<=clock()*1000+999&&unique(b.build.env,k=>k));cache.set(n.selectorRef,{b,at:clock()});
             }
             const {b,at}=cache.get(n.selectorRef);o={deployment:s.deployment,key:e.key,buildSkipped:false,keyListComplete:true,present:b.build.env.includes(e.key),at};
           }else{
             const io=await ioFor("cloudflare"),base="/client/v4/accounts/"+s.account;
             async function cf(path){const {body}=await io.get(base+path,{});assert(body?.success===true&&Array.isArray(body.errors)&&body.errors.length===0&&body.result!=null);return body.result;}
             if(!cache.has(n.selectorRef)){
               const b=await cf("/workers/scripts/"+s.script+"/versions/"+s.versionId);
               assert(b.id===s.versionId&&Array.isArray(b.resources?.bindings)&&b.resources.bindings.length<=128);
               const rows=b.resources.bindings.filter(a=>a.type==="d1"||a.type==="kv_namespace");
               assert(rows.length<=16&&unique(rows,r=>r.name));
               cache.set(n.selectorRef,{rows,at:clock()});
             }
             const {rows,at}=cache.get(n.selectorRef),b=rows.find(r=>r.name===e.name);
             let kind=null,declaredTarget=null,lookupStatus="unknown",lookupTarget=null;
             if(b){
               kind=b.type==="d1"?"d1":"kv";
               assert(kind!=="d1"||!b.id||!b.database_id||b.id===b.database_id);
               declaredTarget=parse(kind==="d1"?uuid:account,kind==="d1"?b.database_id??b.id:b.namespace_id);
               if(kind===e.kind&&declaredTarget===e.targetId){
                 try{const data=await cf((kind==="d1"?"/d1/database/":"/storage/kv/namespaces/")+declaredTarget);
                   assert((kind==="d1"?data.uuid:data.id)===declaredTarget,"scope_mismatch");
                   lookupStatus="found";lookupTarget=declaredTarget;
                 }catch(error){if(signal.aborted||error instanceof CollectionFailure&&error.code==="scope_mismatch")throw error;}
               }
             }
             o={account:s.account,script:s.script,versionId:s.versionId,name:e.name,kind,manifestComplete:true,declaredTarget,lookupStatus,lookupTarget,at};
           }
           result[n.id]=o;
         }
         return result;
       },{});
       Object.assign(x.observations,values);
     }
   }
   x.observedAt=clock();x.cutoff=x.window.end=x.observedAt;
 }
 // Use only projected, bounded observations. No raw API payload escapes.
 const result=analyzeRelease(plan.candidate,x);
 if(plan.candidate==="REL-06"&&x.controlObservation){const o=x.controlObservation;
   result.configMatchesPlanAtCapture=o.stage===o.expectedStage&&o.observedBps===o.expectedBps;
 }
 const facts=[];
 const fact=(source,path,value,basis="observed")=>facts.push({source,path,value,basis});
 if(plan.candidate==="REL-01"){
   for(const k of ["canary","stable","alias","stage","percent"])if(x.references){
     fact("references","first."+k,x.references.first[k]);fact("references","last."+k,x.references.last[k]);
   }
   fact("policy","approved.stableDeployment",x.approved.deployment,"host_attested");fact("policy","expected.candidateDeployment",x.expectedCandidate.deployment,"host_attested");
 }else if(plan.candidate==="REL-02"){
   fact("policy","failedDeployment",x.failedDeployment,"host_attested");
   const f=x.attempts.find(a=>a.deployment===x.failedDeployment);
   if(f)fact("history","failed.outcomeAtMs",f.outcomeAtMs);
   const r=x.attempts.find(a=>a.deployment===result.retry);
   if(r){fact("history","retry.outcomeAtMs",r.outcomeAtMs);fact("history","retry.outcome",r.outcome);}
 }else if(plan.candidate==="REL-06"&&x.controlObservation){
   const o=x.controlObservation;
   for(const k of ["at","stage","observedBps","stable","canary"])fact("vercel","control."+k,o[k]);
   for(const k of ["expectedStage","expectedBps"])fact("vercel","control."+k,o[k],"host_attested");
 }else if(plan.candidate==="REL-10"){
   for(const n of plan.nodes){
     const v=x.observations[n.id],k={migration_record:"migration",flag_default:"flag",build_key:"build",worker_binding:"worker"}[n.kind];
     if(!v)continue;
     fact(k,n.id+".observedAt",v.at);
     if(n.kind==="migration_record"){fact(k,n.id+".listed",v.listed);fact(k,n.id+".hashCompared",v.appliedHash!=null&&n.expected.hash?.basis===v.appliedHash.basis);}
     if(n.kind==="flag_default"){fact(k,n.id+".default",v.listed?v.defaultValue:v.manifestComplete?"absent":null);fact(k,n.id+".expected",n.expected.value,"host_attested");}
     if(n.kind==="build_key"){fact(k,n.id+".present",v.present);fact(k,n.id+".required",n.expected.requiredPresence,"host_attested");}
     if(n.kind==="worker_binding"){fact(k,n.id+".declaredTarget",mask("target",v.declaredTarget));fact(k,n.id+".expectedTarget",mask("target",n.expected.targetId),"host_attested");fact(k,n.id+".lookupStatus",v.lookupStatus);}
   }
 }
 const evidence=[...receipts.values()].sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0);
 const gaps=evidence.filter(r=>r.status!=="complete").map(r=>({source:r.key,reason:r.status}));
 if(plan.candidate==="REL-06"){
   if(!plan.control)gaps.push({source:"vercel",reason:"control_capture_not_selected"});
   if(!plan.independentCensus&&!plan.independentSentry)gaps.push({source:"sentry",reason:"independent_census_not_selected"});
 }
 return {version:1,candidate:plan.candidate,scope:plan.scope,window:x.window,observedAt:x.observedAt,cutoff:x.cutoff,
   ...result,coverage:result.state==="inconclusive"||result.state==="invalid"||gaps.length?"partial":"complete",
   validUntil:Math.min(x.observedAt,...evidence.filter(e=>e.status==="complete").map(e=>e.observedAt))+(plan.maxAgeSeconds??120),evidence,facts,gaps,reads};
}
