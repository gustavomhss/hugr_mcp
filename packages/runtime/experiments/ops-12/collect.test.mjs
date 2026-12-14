import test from "node:test";
import assert from "node:assert/strict";
import { collectRecurrence } from "./collect.mjs";
const T=1797163200, at=m=>T+m*60;
const incident="PD_PRIVATE_INCIDENT",technical="PD_PRIVATE_TECH",business="PD_PRIVATE_BUSINESS";
const accountId="123456789012",logGroupName="/private/checkout";
const span=(start,end)=>({start:at(start),end:at(end)});
function host(){
 return {version:1,scope:{tenant:"demo",environment:"production",service:"checkout",policyId:"recurrence-policy-v1",
   start:at(-120),end:T,authorizedAccounts:["pd-a","aws-a"],authorizedBusinessServices:["checkout"]},
   policy:{minimumSeparationSeconds:300,windowSeconds:60,minAfter:3,minDelta:2,minEpisodes:2},
   cohortComplete:true,servicesComplete:true,historyComplete:true,historyStatus:"complete",historyBasis:"certified_intervals",
   pagerduty:{account:"pd-a",region:"us",incidentId:"anchor1",incident,technicalServiceId:technical,businessServiceId:business,openedAt:at(-120)},
   episodes:[{id:"E1",...span(-90,-80),impactCertified:true},{id:"E2",...span(-40,-20),impactCertified:true},
     {id:"E3",...span(-12,-10),impactCertified:true}],
   operational:[{id:"H0",...span(-100,-90),state:"operational"},{id:"S1",...span(-80,-40),state:"operational"},
     {id:"S2",...span(-20,-12),state:"operational"}],
   aws:{account:"aws-a",service:"checkout",logGroupAlias:"logs-checkout",logGroupName,connection:{accountId,region:"us-east-1"},
     operations:["checkout"],codes:["busy","timeout"],emissionAttested:true,
     population:"all_structured_error_events_in_selected_log_group",labelBasis:"explicit_case_sensitive_codes_and_operation_allowlist"}};
}
const counts={
 E1:{timeout:[1,6],busy:[0,4]},E2:{timeout:[0,5]},E3:{busy:[0,6]}
};
function mock({pdDenied=false,wrongIncident=false,wrongOpening=false,wrongService=false,newMember=false,currentImpact=false,
  wrongAws=false,unknownCode=false,overflow=false,pagination=false,empty=false,failSecond=false,lateRead=false}={}){
 const calls=[];let clock=T;
 const env={PAGERDUTY_API_TOKEN:"fixture-pd-secret",AWS_ACCESS_KEY_ID:"fixture-key",AWS_SECRET_ACCESS_KEY:"fixture-aws-secret"};
 const d={env,clock:()=>clock*1000,
  async fetchImpl(url,opts){
    assert.equal(url.hostname,"api.pagerduty.com");assert.equal(opts.method,"GET");calls.push({kind:"pd",path:url.pathname});
    if(pdDenied)return new Response("private detail",{status:403});
    const body=url.pathname==="/incidents/"+incident?
      {incident:{id:wrongIncident?"OTHER":incident,service:{id:wrongService?"OTHER":technical},
        created_at:new Date((wrongOpening?at(-121):at(-120))*1000).toISOString()}}:
      {limit:100,next_cursor:null,services:[{id:business,type:"business_service",status:currentImpact?"impacted":"not_impacted"},
        ...(newMember?[{id:"PD_OTHER",type:"business_service",status:"impacted"}]:[])]};
    return new Response(JSON.stringify(body),{headers:{"content-type":"application/json"}});
  },
  async run(cmd,args){
    assert.equal(cmd,"aws");const [service,op]=args,input=JSON.parse(args.at(-1));
    if(op==="get-caller-identity"){calls.push({kind:"sts"});return {stdout:JSON.stringify({Account:wrongAws?"999999999999":accountId})};}
    assert.equal(service,"logs");assert.equal(op,"filter-log-events");assert.equal(input.logGroupName,logGroupName);assert.equal(input.unmask,false);
    const anchor=input.startTime/1000+60,idx=host().episodes.findIndex(e=>e.start===anchor);
    assert.ok(idx>=0);assert.equal(input.endTime,(anchor+60)*1000-1);
    const e="E"+(idx+1);calls.push({kind:"aws",episode:e,token:input.nextToken??null});
    if(failSecond&&idx===1)throw Object.assign(Error("private error"),{stderr:"AccessDenied"});
    if(lateRead)clock=T+120;
    if(pagination)return {stdout:JSON.stringify({events:[],nextToken:"repeat"})};
    const events=[];
    if(!empty)for(const [code,[before,after]] of Object.entries(counts[e])){
      for(let i=0;i<before+after;i++){
        const timestamp=(anchor+(i<before?-1:1)+(i<before?0:i-before))*1000;
        events.push({eventId:"private-event-"+e+"-"+code+"-"+i,timestamp,
          message:JSON.stringify({level:"ERROR",operation:"checkout",code:unknownCode&&idx===0?"other":code,detail:"private payload"})});
      }
    }
    return {stdout:JSON.stringify({events:overflow&&idx===0?Array(41).fill(events[0]??{}):events})};
  }};
 return {d,calls};
}
test("existing recovery and AWS diagnostics compose a certified recurrence ranking",async()=>{
 const {d,calls}=mock(),r=await collectRecurrence(host(),d);
 assert.equal(r.state,"supported",JSON.stringify(r));assert.equal(r.metrics.signature,"checkout/timeout");
 assert.equal(r.metrics.associatedImpactSeconds,1800);assert.deepEqual(r.metrics.rank,["checkout/timeout","checkout/busy"]);
 assert.equal(r.metrics.completePairCount,3);assert.equal(r.evidence.length,4);
 assert.equal(r.evidence[0].currentPointUsed,false);
 assert.equal(calls.filter(c=>c.kind==="pd").length,2);
 assert.equal(calls.filter(c=>c.kind==="sts").length,3);
 assert.deepEqual(calls.filter(c=>c.kind==="aws").map(c=>c.episode),["E1","E2","E3"]);
 assert.ok(r.evidence.every(e=>/^[a-f0-9]{64}$/.test(e.sourceSha256)));
 assert.equal(r.causality,"not_established");
 assert.doesNotMatch(JSON.stringify(r),/PD_PRIVATE|PD_OTHER|\/private\/|fixture-.*secret|private payload|private-event|123456789012/);
 assert.ok(Buffer.byteLength(JSON.stringify(r))<=20000);
});
test("a current reported impact is not a historical episode or recurrence witness",async()=>{
 const r=await collectRecurrence(host(),mock({currentImpact:true}).d);
 assert.equal(r.state,"supported",JSON.stringify(r));assert.equal(r.metrics.associatedImpactSeconds,1800);
 assert.equal(r.evidence[0].currentPointUsed,false);
});
test("complete empty log pairs produce a scoped negative, not an unknown population",async()=>{
 const {d,calls}=mock({empty:true}),r=await collectRecurrence(host(),d);
 assert.equal(r.state,"supported",JSON.stringify(r));assert.equal(r.reason,"no_candidate_meets_policy");
 assert.equal(r.metrics.completePairCount,3);assert.deepEqual(r.metrics.rank,[]);
 assert.equal(calls.filter(c=>c.kind==="aws").length,3);
});
test("duplicate impact coverage is unioned before planning log pairs",async()=>{
 const x=host();x.episodes.push({id:"dup",...span(-89,-81),impactCertified:true});
 const {d,calls}=mock(),r=await collectRecurrence(x,d);
 assert.equal(r.state,"supported",JSON.stringify(r));assert.equal(r.metrics.associatedImpactSeconds,1800);
 assert.equal(calls.filter(c=>c.kind==="aws").length,3);
 assert.deepEqual(r.episodes[0].sourceIds,["E1","dup"]);
});
test("late collection remains labeled as a later acquisition, not a backdated point",async()=>{
 const r=await collectRecurrence(host(),mock({lateRead:true}).d);
 assert.equal(r.state,"supported",JSON.stringify(r));assert.equal(r.asOf,T);
 assert.equal(r.evaluatedAt,T+120);assert.equal(r.evidence.at(-1).startedAt,T+120);
});
for(const [name,options,reason] of [
 ["PagerDuty denial",{pdDenied:true},"required_source_access_denied"],
 ["wrong incident",{wrongIncident:true},"required_source_invalid_observation"],
 ["wrong technical service",{wrongService:true},"required_source_invalid_observation"],
 ["wrong opening",{wrongOpening:true},"required_source_scope_mismatch"],
 ["extra impacted member",{newMember:true},"required_source_scope_mismatch"],
 ["AWS wrong account",{wrongAws:true},"required_source_scope_mismatch"],
 ["unmapped log code",{unknownCode:true},"control_window_incomplete"],
 ["log cap exceeded",{overflow:true},"required_source_invalid_observation"],
 ["pagination stuck",{pagination:true},"required_source_invalid_observation"],
 ["second pair denied",{failSecond:true},"required_source_access_denied"],
])test(name+" withholds global rank",async()=>{
 const {d,calls}=mock(options),r=await collectRecurrence(host(),d);
 assert.equal(r.state,"inconclusive",JSON.stringify(r));assert.equal(r.reason,reason);
 assert.equal(r.metrics.rank,undefined);
 assert.ok(!calls.some(c=>c.kind==="aws"&&c.episode==="E3"));
 if(options.failSecond)assert.ok(r.evidence.some(e=>e.episode==="E1"));
});
test("history and cohort blockers are checked before any provider reads",async()=>{
 for(const [edit,reason] of [
   [x=>{x.historyStatus="unavailable";x.historyComplete=false;},"required_source_unavailable"],
   [x=>x.cohortComplete=false,"cohort_incomplete"],
   [x=>x.servicesComplete=false,"required_source_partial"],
   [x=>x.operational=x.operational.filter(r=>r.id!=="H0"),"control_interval_unproven"],
   [x=>x.operational=x.operational.filter(r=>r.id!=="S2"),"episode_separation_unproven"],
   [x=>x.operational.push({id:"contradiction",...span(-89,-81),state:"operational"}),"episode_history_conflict"],
   [x=>x.aws.emissionAttested=false,"signature_identity_unverified"],
 ]){
   const x=host();edit(x);const {d,calls}=mock(),r=await collectRecurrence(x,d);
   assert.equal(r.state,"inconclusive",JSON.stringify(r));assert.equal(r.reason,reason);assert.equal(calls.length,0);
 }
});
test("invalid or untrusted host configuration starts no reads",async()=>{
 for(const edit of [
   x=>x.pagerduty.account="foreign",
   x=>x.aws.account="foreign",
   x=>x.aws.service="other",
   x=>x.aws.codes="aliases",
   x=>x.historyBasis="polled_points",
   x=>x.pagerduty.openedAt=at(-110),
   x=>x.url="https://example.invalid",
 ]){
   const x=host();edit(x);const {d,calls}=mock(),r=await collectRecurrence(x,d);
   assert.equal(r.state,"invalid",JSON.stringify(r));assert.equal(calls.length,0);
 }
});
test("cancellation before preflight starts no provider reads",async()=>{
 const {d,calls}=mock();d.signal=AbortSignal.abort();const r=await collectRecurrence(host(),d);
 assert.equal(r.reason,"required_source_timeout");assert.equal(calls.length,0);
});

// Qualify the same real collectors through the public opt-in envelope and registry.
test("OPS-12 product envelope, scope freeze, typed output and expiration",async()=>{
 const {collectOps,opsPlan,opsRegistry}=await import("../../providers/ops-mcp.mjs");
 const config=host();
 const {d,calls}=mock(),plan={version:1,candidate:"OPS-12",config};
 const preview=opsPlan(plan,{clock:d.clock});assert.equal(preview.providerAccess,"not_checked");
 assert.equal(preview.status,"configuration_valid");assert.equal(calls.length,0);
 const report=await collectOps(plan,d);
 assert.equal(report.action,"review_prevention_candidate",JSON.stringify(report));assert.equal(report.synthetic,false);
 assert.equal(report.operationalActionExecuted,false);assert.equal(report.causality,"not_established");
 const n=calls.length,tool=[...opsRegistry(report,{clock:d.clock}).values()][0];
 assert.equal(tool.descriptor.annotations.openWorldHint,false);
 assert.equal(tool.descriptor.inputSchema.additionalProperties,false);
 const signal=new AbortController().signal;
 const result=await tool.invoke({},signal);
 assert.equal(result.isError,undefined,JSON.stringify(result));
 assert.deepEqual(result.structuredContent.findings,report);
 assert.ok(Buffer.byteLength(JSON.stringify(result.structuredContent))<=20000);
 assert.equal((await tool.invoke({scope:"do_not_echo"},signal)).isError,true);
 assert.equal(calls.length,n);
 const expired=[...opsRegistry(report,{clock:()=>report.validUntil*1000}).values()][0];
 assert.equal(JSON.parse((await expired.invoke({},signal)).content[0].text).error,"snapshot_expired");
 const missing=await collectOps(plan,{clock:d.clock,env:{},fetchImpl:async()=>{throw Error("must not read");},run:async()=>{throw Error("must not read");}});
 assert.equal(missing.state,"inconclusive",JSON.stringify(missing));assert.equal(missing.operationalActionExecuted,false);
 assert.equal(missing.synthetic,false);
});
