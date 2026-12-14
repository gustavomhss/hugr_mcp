import test from "node:test";
import assert from "node:assert/strict";
import { collectClosure } from "./collect.mjs";
const T=1797163200, at=m=>T+m*60;
const business={checkout:"PD_PRIVATE_CHECKOUT",billing:"PD_PRIVATE_BILLING"};
const incident="PD_PRIVATE_INCIDENT",tech="PD_PRIVATE_TECH";
const span=(start,end)=>({start:at(start),end:at(end)});
const interval=(id,start,end,state)=>({id,...span(start,end),state});
function host(){
  return {version:1,scope:{tenant:"demo",environment:"production",service:"checkout",policyId:"closure-policy-v1",
    start:at(-60),end:T,authorizedAccounts:["pd-a","cf-a"],authorizedBusinessServices:["checkout"]},
    policy:{minimumStableSeconds:900,maxSnapshotAgeSeconds:60,requirePriorImpact:false},
    incidentId:"inc1",openedAt:at(-20),pagerduty:{account:"pd-a",region:"us",incident,technicalServiceId:tech,
      members:[{service:"checkout",id:business.checkout}]},servicesComplete:true,historyComplete:true,historyStatus:"complete",
    historyBasis:"certified_intervals",history:{checkout:[interval("H1",-20,0,"operational")]},monitorRequired:false,
    handoff:{binding:{incidentId:"inc1",shiftId:"shift1",transfer:"handoff-1"},shift:{id:"shift1",start:at(-60),end:at(15),cutoff:T},
      deadlineMinutes:15,coverage:"complete",events:[{id:"R1",transfer:"handoff-1",type:"request",at:at(-20)},
      {id:"A1",transfer:"handoff-1",type:"ack",at:at(-10)}]}};
}
function mock({denied=false,wrongIncident=false,wrongService=false,wrongOpening=false,paginated=false,empty=false,
  impacted=false,newMember=false,duplicate=false,slow=false,both=false}={}){
 const calls=[];let clock=T;
 const d={clock:()=>clock*1000,env:{PAGERDUTY_API_TOKEN:"fixture-pd-secret"},
  async fetchImpl(url,opts){
    assert.equal(url.hostname,"api.pagerduty.com");assert.equal(opts.method,"GET");calls.push(url.pathname);
    if(denied)return new Response("private detail",{status:403});
    const body=url.pathname==="/incidents/"+incident?
      {incident:{id:wrongIncident?"OTHER":incident,service:{id:wrongService?"OTHER":tech},
        created_at:new Date((wrongOpening?at(-21):at(-20))*1000).toISOString()}}:
      {limit:100,next_cursor:paginated?"more":null,services:empty?[]:[
        {id:business.checkout,type:"business_service",status:impacted?"impacted":"not_impacted"},
        ...(both?[{id:business.billing,type:"business_service",status:"not_impacted"}]:[]),
        ...(newMember?[{id:"PD_PRIVATE_UNKNOWN",type:"business_service",status:"impacted"}]:[]),
        ...(duplicate?[{id:business.checkout,type:"business_service",status:"not_impacted"}]:[]),
      ]};
    if(slow&&url.pathname.endsWith("/impacts"))clock++;
    return new Response(JSON.stringify(body),{headers:{"content-type":"application/json"}});
  }};
 return {d,calls};
}
function addMonitor(x,coverage=[span(-20,0)],interruptions=[]){
  x.monitorRequired=true;x.monitorStatus="complete";
  x.monitor={binding:{monitor:"journey-A",service:"checkout",account:"cf-a",environment:"production"},
    coverage,interruptions,interruptionsComplete:true};
}
test("actual recovery collector and local handoff compose certified normality only",async()=>{
 const {d,calls}=mock(),r=await collectClosure(host(),d);
 assert.equal(r.action,"eligible_for_human_review",JSON.stringify(r));
 assert.equal(r.metrics.provenSuffixSeconds,1200);assert.equal(r.metrics.handoff,"acknowledged");
 assert.deepEqual(calls,["/incidents/"+incident,"/incidents/"+incident+"/business_services/impacts"]);
 assert.equal(r.evidence.length,2);assert.ok(r.evidence.every(e=>/^[a-f0-9]{64}$/.test(e.sourceSha256)));
 assert.equal(r.causality,"not_established");
 assert.doesNotMatch(JSON.stringify(r),/PD_PRIVATE|fixture-pd-secret|private detail/);
 assert.ok(Buffer.byteLength(JSON.stringify(r))<=20000);
});
test("required monitor interruptions and coverage use the existing local diagnostic",async()=>{
 const x=host();addMonitor(x,[span(-20,0)],[span(-3,0)]);
 const {d,calls}=mock(),r=await collectClosure(x,d);
 assert.equal(r.reason,"required_gate_impacted",JSON.stringify(r));assert.equal(r.metrics.provenSuffixSeconds,0);
 assert.equal(r.metrics.conditionalReviewAt,null);assert.equal(r.evidence.length,3);assert.equal(calls.length,2);
});
test("monitor gap breaks the suffix and missing interruption completeness fails closed",async()=>{
 const x=host();addMonitor(x,[span(-20,-11),span(-8,0)]);
 let r=await collectClosure(x,mock().d);
 assert.equal(r.reason,"recovery_gap",JSON.stringify(r));assert.equal(r.metrics.provenSuffixSeconds,480);
 assert.equal(r.metrics.conditionalReviewAt,at(7));
 x.monitor.interruptionsComplete=false;r=await collectClosure(x,mock().d);
 assert.equal(r.reason,"monitor_continuity_unproven");
});
test("two historical business services bind through sorted collector aliases",async()=>{
 const x=host();x.scope.authorizedBusinessServices.push("billing");
 x.pagerduty.members.push({service:"billing",id:business.billing});
 x.history.billing=[interval("B0",-20,-8,"impacted"),interval("B1",-8,0,"operational")];
 const r=await collectClosure(x,mock({both:true}).d);
 assert.equal(r.reason,"stable_interval_too_short",JSON.stringify(r));assert.equal(r.metrics.provenSuffixSeconds,480);
 assert.equal(r.gates.find(g=>g.gate==="pd:billing").suffixSeconds,480);
 assert.equal(r.gates.find(g=>g.gate==="pd:checkout").suffixSeconds,1200);
});
test("an observed impact survives missing history only as a blocker",async()=>{
 const x=host();x.historyStatus="unavailable";x.historyComplete=false;x.history={};
 const r=await collectClosure(x,mock({impacted:true}).d);
 assert.equal(r.state,"inconclusive",JSON.stringify(r));assert.equal(r.reason,"required_source_unavailable");
 assert.equal(r.metrics.confirmedBlocker,true);assert.equal(r.metrics.reportedCurrentImpactCount,1);
});
for(const [name,opts,reason] of [
 ["denied account",{denied:true},"required_source_access_denied"],
 ["incident identity mismatch",{wrongIncident:true},"required_source_invalid_observation"],
 ["technical service mismatch",{wrongService:true},"required_source_invalid_observation"],
 ["opening mismatch",{wrongOpening:true},"required_source_scope_mismatch"],
 ["impact cursor incomplete",{paginated:true},"required_source_invalid_observation"],
 ["duplicate member",{duplicate:true},"required_source_invalid_observation"],
 ["new impacted member outside selection",{newMember:true},"required_source_scope_mismatch"],
 ["empty impact list",{empty:true},"member_current_status_unobserved"],
 ["capture crosses cutoff",{slow:true},"as_of_not_aligned"],
])test(name+" fails closed",async()=>{
 const {d,calls}=mock(opts),r=await collectClosure(host(),d);
 assert.equal(r.state,"inconclusive",JSON.stringify(r));assert.equal(r.reason,reason);
 assert.notEqual(r.action,"eligible_for_human_review");assert.ok(calls.length<=2);
});
test("current impact and prior impact policy are independent checks",async()=>{
 const x=host();let r=await collectClosure(x,mock({impacted:true}).d);
 assert.equal(r.reason,"current_impact_reported",JSON.stringify(r));
 x.policy.requirePriorImpact=true;r=await collectClosure(x,mock().d);
 assert.equal(r.reason,"prior_impact_unproven");
 x.history.checkout=[interval("I0",-20,-16,"impacted"),interval("H1",-16,0,"operational")];
 r=await collectClosure(x,mock().d);assert.equal(r.action,"eligible_for_human_review");
 assert.equal(r.metrics.provenSuffixSeconds,960);
});
test("unverified optional handoff stays independent",async()=>{
 const x=host();x.handoff.binding.incidentId="unrelated";
 const r=await collectClosure(x,mock().d);
 assert.equal(r.action,"eligible_for_human_review",JSON.stringify(r));
 assert.equal(r.metrics.handoff,"unavailable");
 assert.deepEqual(r.missing,[{source:"handoff",reason:"unverified_optional_evidence"}]);
});
test("invalid host config is rejected before provider reads",async()=>{
 for(const edit of [
   x=>x.pagerduty.members[0].service="other",
   x=>x.history.checkout[0].end=T+1,
   x=>x.historyBasis="polled_points",
   x=>x.pagerduty.account="foreign",
   x=>x.historyStatus="partial",
   x=>x.monitorRequired=true,
   x=>x.url="https://example.invalid",
   x=>{addMonitor(x);x.monitor.binding.account="other";},
 ]){
   const x=host();edit(x);
   // An absent required monitor is a valid unavailable source, not malformed configuration.
   if(x.monitorRequired&&!x.monitor)x.monitorStatus="complete";
   const {d,calls}=mock(),r=await collectClosure(x,d);
   assert.equal(r.state,"invalid",JSON.stringify(r));assert.equal(calls.length,0);
 }
});
test("cancelled collection cannot qualify",async()=>{
 const {d,calls}=mock();d.signal=AbortSignal.abort();const r=await collectClosure(host(),d);
 assert.equal(r.reason,"required_source_timeout");assert.equal(calls.length,0);
});

// Qualify the same real collectors through the public opt-in envelope and registry.
test("OPS-01 product envelope, scope freeze, typed output and expiration",async()=>{
 const {collectOps,opsPlan,opsRegistry}=await import("../../providers/ops-mcp.mjs");
 const config=host();addMonitor(config);
 const {d,calls}=mock(),plan={version:1,candidate:"OPS-01",config};
 const preview=opsPlan(plan,{clock:d.clock});assert.equal(preview.providerAccess,"not_checked");
 assert.equal(preview.status,"configuration_valid");assert.equal(calls.length,0);
 const report=await collectOps(plan,d);
 assert.equal(report.action,"eligible_for_human_review",JSON.stringify(report));assert.equal(report.synthetic,false);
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
