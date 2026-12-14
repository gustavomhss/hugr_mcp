import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { analyzeRelease } from "./release-intelligence.mjs";
import { collectRelease } from "./release-collection.mjs";
import { releaseRegistry } from "./release-mcp.mjs";

const cases=JSON.parse(await readFile(new URL("../../../docs/smart-queries/03-releases/casos.json",import.meta.url),"utf8"));
function subset(actual,expected,path=""){
 if(Array.isArray(expected)){
   assert(Array.isArray(actual),path);assert.equal(actual.length,expected.length,path);
   for(let i=0;i<expected.length;i++)subset(actual[i],expected[i],path+"."+i);
 }else if(expected!==null&&typeof expected==="object"){
   assert(actual!==null&&typeof actual==="object",path);
   for(const [k,v] of Object.entries(expected)){assert(Object.hasOwn(actual,k),path+"."+k);subset(actual[k],v,path+"."+k);}
 }else assert.deepEqual(actual,expected,path);
}
test("all frozen independent REL/1 oracles",async t=>{
 assert.equal(cases.cases.length,75);assert.equal(new Set(cases.cases.map(c=>c.id)).size,75);
 for(const c of cases.cases)await t.test(c.id+" "+c.scenario,()=>{
   subset(analyzeRelease(c.candidate,c.input),c.expected,c.id);
 });
});
const now=1700000300,clock=()=>now*1000;
const rev="a".repeat(40),other="b".repeat(40);
const v={teamId:"team_one",projectId:"prj_one",repository:"org/checkout",singleRepositoryAttested:true};
const base={version:1,scope:{service:"checkout",environment:"production",mappingRef:"map-1",planRef:"plan-1"},mappingVerified:true,policyEffective:true};
const req=[{nativeCheckId:"native_test",checkId:"test",budgetSeconds:60,hardBudget:false},{nativeCheckId:"native_contract",checkId:"contract",budgetSeconds:60,hardBudget:false}];
const own={ownerId:v.teamId,projectId:v.projectId};
const dep=(id,sha=rev)=>({...own,id,target:"production",gitSource:{sha}});
const run=(d,id,checkId,conclusion,at=1700000010000)=>({...own,deploymentId:d,id,checkId,status:"completed",conclusion,createdAt:at,startedAt:at+1000,completedAt:at+2000});
const tokenEnv={VERCEL_TOKEN:"synthetic_private_vercel",SUPABASE_ACCESS_TOKEN:"synthetic_private_supabase",CLOUDFLARE_API_TOKEN:"synthetic_private_cloudflare"};
const controlPlan={...base,candidate:"REL-01",vercel:v,aliasId:"alias_prod",approved:{deployment:"dpl_B",sha:rev,environment:"production"},
 expectedCandidate:{deployment:"dpl_A",sha:other,environment:"production",stage:2},required:req};
function mockControl({alias="dpl_C",checks="complete",changed=false,wrongOwner=false}={}){
 const calls=[];let stages=0;
 const fetchImpl=async(url,init)=>{
   assert.equal(init.method,"GET");assert.equal(url.hostname,"api.vercel.com");assert.equal(url.searchParams.get("teamId"),v.teamId);
   assert.equal(url.searchParams.get("withGitRepoInfo"),url.pathname.startsWith("/v13/deployments/")?"true":null);
   calls.push(url.pathname);
   if(url.pathname.endsWith("/rolling-release"))return Response.json({rollingRelease:{state:"ACTIVE",activeStage:{index:changed&&stages++>0?3:2,targetPercentage:10},canaryDeployment:{id:"dpl_A"},currentDeployment:{id:"dpl_B"}}});
   if(url.pathname==="/v4/aliases/alias_prod")return Response.json({uid:"alias_prod",projectId:v.projectId,deploymentId:alias});
   if(url.pathname==="/v13/deployments/dpl_A")return Response.json({...dep("dpl_A",other),...(wrongOwner?{ownerId:"team_other"}:{})});
   if(url.pathname==="/v13/deployments/dpl_B")return Response.json(dep("dpl_B"));
   if(url.pathname==="/v13/deployments/dpl_C")return Response.json({...dep("dpl_C"),gitSource:{}});
   if(url.pathname==="/v2/deployments/dpl_A/check-runs"){
     if(checks==="denied")return new Response("",{status:403});
     return Response.json({runs:[run("dpl_A","run_1","native_test","succeeded"),...(checks==="missing"?[]:[run("dpl_A","run_2","native_contract","succeeded")])]});
   }
   assert.fail("unexpected route "+url.pathname);
 };
 return {calls,fetchImpl};
}
async function throughRegistry(report){
 const registry=releaseRegistry(report,{clock});
 assert.equal(registry.size,1);
 const tool=[...registry.values()][0];assert.equal(tool.descriptor.annotations.readOnlyHint,true);
 const r=await tool.invoke({},new AbortController().signal);
 assert(!r.isError,JSON.stringify(r));
 assert.equal(r.structuredContent.findings.state,report.state);
 assert.equal(r.structuredContent.findings.releaseApproved,false);
 assert.equal(r.structuredContent.findings.remediationExecuted,false);
 assert(!JSON.stringify(r).includes("synthetic_private_"));
 const bad=await tool.invoke({projectId:"prj_other"},new AbortController().signal);
 assert(bad.isError);assert.equal(JSON.parse(bad.content[0].text).error,"invalid_arguments");
 return r.structuredContent.findings;
}
test("REL-01 actual scoped Vercel GETs: reference mismatch, missing check, unstable capture, denied read",async()=>{
 for(const [options,expected] of [
   [{},{state:"contradiction",reason:"stable_reference_mismatch",aliasSameRevision:null}],
   [{alias:"dpl_B",checks:"missing"},{state:"pending",reason:"required_result_pending",satisfied:1,pending:["contract"]}],
   [{alias:"dpl_B",changed:true},{state:"inconclusive",reason:"snapshot_changed"}],
   [{alias:"dpl_B",checks:"denied"},{state:"inconclusive",reason:"mandatory_source_unavailable"}],
   [{alias:"dpl_B",wrongOwner:true},{state:"inconclusive"}]
 ]){
   const m=mockControl(options);
   const report=await collectRelease(controlPlan,{clock,env:tokenEnv,fetchImpl:m.fetchImpl});
   subset(report,expected);assert(m.calls.length<=8);assert.equal(m.calls.filter(p=>p.endsWith("/rolling-release")).length,options.wrongOwner?1:2);
   assert(report.evidence.every(e=>e.sha256===null||/^[a-f0-9]{64}$/.test(e.sha256)));
   assert(!JSON.stringify(report).includes("dpl_A"));await throughRegistry(report);
 }
});
test("REL-02 direct history with exact native milliseconds and both attempt check histories",async()=>{
 const plan={...base,candidate:"REL-02",vercel:v,failedDeployment:"dpl_F",sha:rev,start:1700000000,policyRef:"p1",policyAtF:"p1",policyAtR:"p1",
   policySemanticsAttested:true,retentionAttested:true,checkHistoryAttested:true,required:req};
 const calls=[];
 const fetchImpl=async(url,init)=>{
   assert.equal(init.method,"GET");assert.equal(url.searchParams.get("teamId"),v.teamId);calls.push(url.pathname);
   switch(url.pathname){
     case "/v7/deployments":return Response.json({deployments:[
       {...dep("dpl_R"),createdAt:1700000100000,readyState:"READY",ready:1700000150000},
       {...dep("dpl_F"),createdAt:1700000000000,readyState:"ERROR",ready:null}
     ],pagination:{count:2,next:null}});
     case "/v13/deployments/dpl_F":return Response.json({...dep("dpl_F"),readyState:"ERROR",buildErrorAt:1700000050000});
     case "/v13/deployments/dpl_R":return Response.json(dep("dpl_R"));
     case "/v2/deployments/dpl_F/check-runs":return Response.json({runs:[run("dpl_F","run_f","native_test","failed")]});
     case "/v2/deployments/dpl_R/check-runs":return Response.json({runs:[run("dpl_R","run_r","native_test","succeeded",1700000110000)]});
     default:assert.fail(url.pathname);
   }
 };
 const r=await collectRelease(plan,{clock,env:tokenEnv,fetchImpl});
 subset(r,{state:"uncovered",priorDeficitCount:2,recoveredPriorCount:1,retryDeficits:["contract"],retryCoveragePercent:50,attemptLagMs:100000});
 assert.equal(calls.filter(x=>x.endsWith("check-runs")).length,2);
 await throughRegistry(r);
});
test("REL-06 reuses qualified CloudWatch collector including total, STS and exact arithmetic",async()=>{
 const start=1699999980,end=start+60;
 const plan={...base,candidate:"REL-06",window:{start,end},period:60,minTotal:100,toleranceBps:500,populationAttested:true,versionMappingAttested:true,
   unit:"final_request",ingestionCompleteThrough:end,aws:{connection:{accountId:"123456789012",region:"us-east-1"},metric:{Namespace:"Custom",MetricName:"Requests",Dimensions:[{Name:"Service",Value:"Checkout"}]},
   versionDimension:"Version",a:"stable",b:"canary",schedule:[{at:start,targetBps:1000}]}};
 const calls=[];
 const run=async(command,args)=>{
   assert.equal(command,"aws");calls.push(args.slice(0,2).join("/"));
   if(args[0]==="sts")return {stdout:JSON.stringify({Account:"123456789012"})};
   assert.deepEqual(args.slice(0,2),["cloudwatch","get-metric-data"]);
   const query=JSON.parse(args[args.indexOf("--cli-input-json")+1]);
   assert.deepEqual(query.MetricDataQueries.map(q=>q.Id),["a","b","total"]);
   assert(query.MetricDataQueries.every(q=>q.MetricStat.Stat==="Sum"&&q.MetricStat.Unit==="Count"));
   return {stdout:JSON.stringify({MetricDataResults:[["a",700],["b",200],["total",1000]].map(([Id,n])=>({Id,StatusCode:"Complete",Timestamps:[new Date(start*1000).toISOString()],Values:[n]}))})};
 };
 const r=await collectRelease(plan,{clock,env:{PATH:"",AWS_ACCESS_KEY_ID:"fake",AWS_SECRET_ACCESS_KEY:"fake"},run});
 subset(r,{state:"outside",reason:"bound_outside_high",knownOutsideMinRequests:50,buckets:[{lowerPercent:20,upperPercent:30,unaccounted:100}]});
 assert.deepEqual(calls,["sts/get-caller-identity","cloudwatch/get-metric-data"]);assert.equal(r.reads,2);
 await throughRegistry(r);
});
test("REL-10 direct identity + migration + flag + worker dependency, preserves unknown vs different",async()=>{
 const ref="abcdefghijklmnopqrst",account="a".repeat(32),versionId="12345678-1234-1234-1234-123456789012",targetId="87654321-4321-4321-4321-210987654321";
 const plan={...base,candidate:"REL-10",vercel:v,release:{deployment:"dpl_A",repository:v.repository,sha:rev,target:"production"},
   nodes:[
     {id:"M",kind:"migration_record",selectorRef:"m-src",expected:{version:"20260101000000",requireContent:true,hash:{basis:"bytes",sha256:"1".repeat(64)}},requires:[]},
     {id:"F",kind:"flag_default",selectorRef:"f-src",expected:{slug:"checkout-v2",value:true},requires:["M"]},
     {id:"W",kind:"worker_binding",selectorRef:"w-src",expected:{name:"orders",kind:"d1",targetId},requires:[]}
   ],selectors:{
     "m-src":{provider:"supabase",ref,environment:"production",authorized:true,releaseMappingAttested:true},
     "f-src":{provider:"vercel",deployment:"dpl_A",environment:"production",authorized:true,releaseMappingAttested:true},
     "w-src":{provider:"cloudflare",account,script:"worker",versionId,environment:"production",authorized:true,releaseMappingAttested:true}
   }};
 const calls=[];
 const fetchImpl=async(url,init)=>{
   assert.equal(init.method,"GET");calls.push(url.hostname+url.pathname);
   if(url.hostname==="api.vercel.com"&&url.pathname==="/v13/deployments/dpl_A")return Response.json(dep("dpl_A"));
   if(url.hostname==="api.vercel.com"&&url.pathname==="/v1/deployments/dpl_A/feature-flags")return Response.json({flags:[{slug:"checkout-v2",defaultValue:false}],status:{deploymentId:"dpl_A",projectId:v.projectId,flagCount:1,responseStatus:200}});
   if(url.hostname==="api.supabase.com"&&url.pathname==="/v1/projects/"+ref+"/database/migrations")return Response.json([{version:"20260101000000"}]);
   if(url.hostname==="api.cloudflare.com"&&url.pathname==="/client/v4/accounts/"+account+"/workers/scripts/worker/versions/"+versionId)return Response.json({success:true,errors:[],result:{id:versionId,resources:{bindings:[{type:"d1",name:"orders",database_id:targetId}]}}});
   if(url.hostname==="api.cloudflare.com"&&url.pathname==="/client/v4/accounts/"+account+"/d1/database/"+targetId)return Response.json({success:true,errors:[],result:{uuid:targetId}});
   assert.fail(url.href);
 };
 const report=await collectRelease(plan,{clock,env:tokenEnv,fetchImpl});
 subset(report,{state:"contradiction",reason:"obligation_difference",nodeStates:{M:"unknown",F:"different",W:"match"},pendingFrontier:["M"],frontier:[],observedDifferences:["F"],dependent:[{node:"F",blockedBy:["M"],localState:"different"}]});
 assert.equal(calls.length,5);await throughRegistry(report);
 const bad=structuredClone(plan);bad.nodes[0].requires=["F"];calls.length=0;
 await assert.rejects(collectRelease(bad,{clock,env:tokenEnv,fetchImpl}));assert.equal(calls.length,0);
});
test("host plan refuses arbitrary endpoints, credentials and widened scope before collection",async()=>{
 for(const invalid of [{...controlPlan,url:"https://example.org"},{...controlPlan,vercel:{...v,token:"private"}},{...controlPlan,expectedCandidate:{...controlPlan.expectedCandidate,environment:"staging"}}]){
   let calls=0;await assert.rejects(collectRelease(invalid,{clock,env:tokenEnv,fetchImpl:async()=>{calls++;return Response.json({});}}));assert.equal(calls,0);
 }
});
test("official SDK stdio exposes exactly one selected read-only decision in each synthetic demo",async()=>{
 const launcher=fileURLToPath(new URL("../bin/release-intelligence.mjs",import.meta.url));
 for(const id of ["C01","R01","E01","G01"]){
   const expected=cases.cases.find(c=>c.id===id);
   const client=new Client({name:"rel-fixture",version:"1"});
   const transport=new StdioClientTransport({command:process.execPath,args:[launcher,"--demo",id],env:{PATH:process.env.PATH??""},stderr:"pipe"});
   let stderr="";transport.stderr.on("data",b=>{stderr+=b;});
   try{
     await client.connect(transport);
     const {tools}=await client.listTools();assert.equal(tools.length,1);assert.equal(tools[0].annotations.readOnlyHint,true);
     const r=await client.callTool({name:tools[0].name,arguments:{}});
     assert(!r.isError,JSON.stringify(r));assert.equal(r.structuredContent.findings.synthetic,true);
     subset(r.structuredContent.findings,expected.expected,id);
     const bad=await client.callTool({name:tools[0].name,arguments:{detail:"raw"}});
     assert(bad.isError);
   }catch(e){throw Error(id+": "+e.message+"; stderr="+stderr);}
   finally{await client.close();}
 }
});

test("REL-06 optional scoped Sentry census and Vercel control, with incompatible population and unavailable observations",async()=>{
 const start=1699999980,end=start+60;
 const plan={...base,candidate:"REL-06",window:{start,end},period:60,minTotal:1,toleranceBps:500,populationAttested:true,versionMappingAttested:true,
   unit:"final_request",ingestionCompleteThrough:end,aws:{connection:{accountId:"123456789012",region:"us-east-1"},metric:{Namespace:"Custom",MetricName:"Requests",Dimensions:[{Name:"Service",Value:"Checkout"}]},
   versionDimension:"Version",a:"stable",b:"canary",schedule:[{at:start,targetBps:1000}]},
   independentSentry:{connection:{region:"us"},organization:"example-org",projectId:"123",projectSlug:"checkout",marker:"population",value:"final",
     fields:{request:"request",route:"route",version:"version",withError:"withError"},versionA:"stable",versionB:"canary",
     populationEquivalentAttested:true,mappingRef:"map-1",ingestionCompleteThrough:end},
   control:{vercel:v,aliasId:"alias_prod",approved:{deployment:"dpl_B",sha:rev,environment:"production"},
     expectedCandidate:{deployment:"dpl_A",sha:other,environment:"production",stage:2},mappingRef:"map-1",
     expectedPercentBps:1000,effectiveFrom:now-10,effectiveUntil:now+10}};
 const env={...tokenEnv,SENTRY_AUTH_TOKEN:"synthetic_private_sentry",PATH:"",AWS_ACCESS_KEY_ID:"fake",AWS_SECRET_ACCESS_KEY:"fake"};
 const run=async(cmd,args)=>{
   assert.equal(cmd,"aws");
   if(args[0]==="sts")return {stdout:JSON.stringify({Account:"123456789012"})};
   assert.deepEqual(args.slice(0,2),["cloudwatch","get-metric-data"]);
   return {stdout:JSON.stringify({MetricDataResults:[["a",7],["b",2],["total",10]].map(([Id,n])=>({Id,StatusCode:"Complete",Timestamps:[new Date(start*1000).toISOString()],Values:[n]}))})};
 };
 for(const [opts,expected] of [
   [{},{state:"outside",crossSourceCompatible:true,configMatchesPlanAtCapture:true,knownOutsideMinRequests:1}],
   [{b:1},{state:"inconclusive",reason:"cross_source_population_conflict",crossSourceCompatible:false,configMatchesPlanAtCapture:true}],
   [{percent:12},{state:"outside",crossSourceCompatible:true,configMatchesPlanAtCapture:false}],
   [{changed:true},{state:"outside",crossSourceCompatible:true,configMatchesPlanAtCapture:null}],
   [{denied:true},{state:"outside",crossSourceCompatible:null,configMatchesPlanAtCapture:true}],
   [{duplicate:true},{state:"outside",crossSourceCompatible:null,configMatchesPlanAtCapture:true}],
   [{wrongProject:true},{state:"outside",crossSourceCompatible:null,configMatchesPlanAtCapture:true}],
   [{alias:"dpl_C"},{state:"outside",crossSourceCompatible:true,configMatchesPlanAtCapture:null}]
 ]){
   let stageRead=0,sentryReads=0;
   const fetchImpl=async(url,init)=>{
     assert.equal(init.method,"GET");
     if(url.hostname.includes("sentry.io")){
       sentryReads++;
       assert.equal(url.pathname,"/api/0/organizations/example-org/events/");
       assert.equal(url.searchParams.get("project"),"123");
       assert.equal(url.searchParams.get("environment"),"production");
       assert.equal(url.searchParams.get("dataset"),"logs");
       assert.equal(url.searchParams.get("query"),'population:"final"');
       if(opts.denied)return new Response("",{status:403});
       const rows=Array.from({length:10},(_,i)=>({project:opts.wrongProject?"wrong":"checkout",environment:"production",
         timestamp:new Date((start+i)*1000).toISOString(),population:"final",request:"request-"+(opts.duplicate&&i===9?0:i),route:"checkout",
         version:i<10-(opts.b??3)?"stable":"canary",withError:"false"}));
       return Response.json({data:rows,meta:{dataScanned:"full",ingestion:{status:"healthy",completeThrough:end*1000}}},
         {headers:{link:'<https://sentry.io/api/0/organizations/example-org/events/>; rel="next"; results="false"'}});
     }
     assert.equal(url.hostname,"api.vercel.com");
     assert.equal(url.searchParams.get("teamId"),v.teamId);
     if(url.pathname.endsWith("/rolling-release"))return Response.json({rollingRelease:{state:"ACTIVE",activeStage:{index:opts.changed&&stageRead++>0?3:2,targetPercentage:opts.percent??10},canaryDeployment:{id:"dpl_A"},currentDeployment:{id:"dpl_B"}}});
     if(url.pathname==="/v4/aliases/alias_prod")return Response.json({uid:"alias_prod",projectId:v.projectId,deploymentId:opts.alias??"dpl_B"});
     if(url.pathname==="/v13/deployments/dpl_B")return Response.json(dep("dpl_B"));
     if(url.pathname==="/v13/deployments/dpl_A")return Response.json(dep("dpl_A",other));
     assert.fail("unexpected route "+url.pathname);
   };
   const report=await collectRelease(plan,{clock,env,run,fetchImpl});
   subset(report,expected);
   assert.equal(sentryReads,1);
   assert(report.reads<=9);
   assert(!JSON.stringify(report).includes("request-0"));
   assert.equal(report.evidence.find(e=>e.key==="sentry").source,"sentry/deploy_regression_report");
   if(opts.denied||opts.duplicate||opts.wrongProject||opts.changed||opts.alias)assert(report.gaps.length>0);
   await throughRegistry(report);
 }
 const {releasePlan}=await import("./release-collection.mjs");
 const preview=releasePlan(plan,{clock});
 assert.deepEqual(preview.providers,["aws","sentry","vercel"]);
 assert.equal(preview.providerAccess,"not_checked");
 assert.equal(preview.optionalCensus,"direct_sentry");
 const invalid={...plan,independentCensus:{populationEquivalentAttested:true,mappingRef:"map-1",window:plan.window,counters:[{at:start,a:7,b:3,total:10}]}};
 let touched=0;
 await assert.rejects(collectRelease(invalid,{clock,env,run:()=>{touched++;},fetchImpl:()=>{touched++;}}));
 assert.equal(touched,0);
});
test("REL-06 independent positive census contradicts an explicit zero AWS total",()=>{
 const c=cases.cases.find(c=>c.id==="E24"),x=structuredClone(c.input);
 x.buckets[0]={...x.buckets[0],a:0,b:0,total:0};
 const r=analyzeRelease(c.candidate,x);
 subset(r,{state:"inconclusive",reason:"cross_source_population_conflict",crossSourceCompatible:false,conditionalAwsBounds:[null,null],knownOutsideMinRequests:null});
});
