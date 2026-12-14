import test from "node:test";
import assert from "node:assert/strict";
import { collectHandoff } from "./collect.mjs";
const T=1797163200, at=m=>T+m*60;
const incident="PD_PRIVATE_INCIDENT",technical="PD_PRIVATE_TECH";
const accountId="a".repeat(32),policyId="b".repeat(32),historyId="c".repeat(32);
const mechanism="private-destination@example.invalid";
function host(){
 return {version:1,scope:{tenant:"demo",environment:"production",service:"checkout",policyId:"handoff-policy-v1",
   start:at(-120),end:T,authorizedAccounts:["pd-a","cf-a"]},incidentId:"inc1",openedAt:at(-30),
   shiftId:"shift1",nextShiftAt:at(15),scheduleComplete:true,
   pagerduty:{account:"pd-a",region:"us",incident,technicalServiceId:technical},
   transferBinding:{transfer:"handoff-1",incidentId:"inc1",shiftId:"shift1"},
   handoff:{coverage:"complete",deadlineMinutes:15,events:[{id:"R1",transfer:"handoff-1",type:"request",at:at(-20)}],
     shift:{id:"shift1",start:at(-60),end:at(15),cutoff:T,account:"pd-a"}},
   communications:{incidentId:"inc1",cutoff:T,schedule:[{id:"c1",channel:"status",due:at(-5)},
     {id:"c2",channel:"internal",due:at(10)}],records:[],coverage:{status:"complete",internal:"complete"}}};
}
function ack(x){x.handoff.events.push({id:"A1",transfer:"handoff-1",type:"ack",at:at(-10)});}
function publish(x){x.communications.records.push({id:"P1",commitment:"c1",channel:"status",incidentId:"inc1",at:at(-6)});}
function addDelivery(x,withReceipt=true){
 ack(x);publish(x);x.deliveryRequired=["c1"];
 x.deliveryBindings=[{commitment:"c1",channel:"status",incidentId:"inc1",policy:"receipt-policy",trigger:"trigger1",destination:"dest1"}];
 x.cloudflare={account:"cf-a",accountId,policy:"receipt-policy",policyId,start:at(-10),end:T,through:T,
   triggers:{coverage:"complete",rows:[{id:"trigger1",at:at(-6),destinations:["dest1"]}]},
   destinations:[{alias:"dest1",type:"email",mechanism}],links:[{historyId,trigger:"trigger1",attempt:"attempt1"}],
   receipts:{coverage:withReceipt?"complete":"partial",rows:withReceipt?[{id:"receipt1",attempt:"attempt1",destination:"dest1",at:at(-6)+20}]:[]}};
}
function mock({denied=false,wrongService=false,wrongIncident=false,wrongOpenedAt=false,cfDenied=false,
 wrongDestination=false,missingAttempt=false,paginated=false,unexpectedAttempt=false}={}){
 const calls=[];
 const d={clock:()=>T*1000,env:{PAGERDUTY_API_TOKEN:"fixture-pd-secret",CLOUDFLARE_API_TOKEN:"fixture-cf-secret"},
  async fetchImpl(url,options){
   assert.equal(options.method,"GET");
   calls.push({host:url.hostname,path:url.pathname});
   if(url.hostname==="api.pagerduty.com"){
    assert.equal(url.pathname,"/incidents/"+incident);
    if(denied)return new Response("private detail",{status:403});
    return json({incident:{id:wrongIncident?"OTHER":incident,service:{id:wrongService?"OTHER":technical},
      created_at:new Date((wrongOpenedAt?at(-31):at(-30))*1000).toISOString()}});
   }
   assert.equal(url.hostname,"api.cloudflare.com");assert.equal(url.pathname,"/client/v4/accounts/"+accountId+"/alerting/v3/history");
   if(cfDenied)return new Response("private detail",{status:403});
   const result=missingAttempt?[]:[{id:historyId,policy_id:policyId,sent:new Date((at(-6)+10)*1000).toISOString(),
     mechanism:wrongDestination?"other@example.invalid":mechanism,mechanism_type:"email"}];
   if(unexpectedAttempt)result.push({id:"d".repeat(32),policy_id:policyId,sent:new Date((at(-6)+11)*1000).toISOString(),mechanism,mechanism_type:"email"});
   return json({success:true,errors:[],result,result_info:{page:1,per_page:50,count:result.length,
     total_count:paginated?result.length+1:result.length}});
  }};
 return {d,calls};
}
function json(body){return new Response(JSON.stringify(body),{headers:{"content-type":"application/json"}});}
test("existing local shift and hybrid incident publication diagnostics preserve ordering",async()=>{
 const {d,calls}=mock(),r=await collectHandoff(host(),d);
 assert.equal(r.state,"supported",JSON.stringify(r));
 assert.equal(r.metrics.first,"handoff-1");assert.equal(r.metrics.openDueCount,2);assert.equal(r.metrics.upcomingWithinShiftCount,1);
 assert.equal(calls.length,1);assert.equal(r.evidence.length,2);
 assert.ok(r.evidence.every(e=>/^[a-f0-9]{64}$/.test(e.sourceSha256)));
 assert.equal(r.causality,"not_established");assert.doesNotMatch(JSON.stringify(r),/PD_PRIVATE|fixture-.*secret|private detail/);
});
test("an on-time publication is valid despite partial publication coverage",async()=>{
 const x=host();ack(x);publish(x);x.communications.coverage.status="partial";
 const r=await collectHandoff(x,mock().d);
 assert.equal(r.reason,"future_obligation_remaining",JSON.stringify(r));assert.equal(r.metrics.first,"c2");
});
test("a late observed publication under partial coverage is not an open obligation",async()=>{
 const x=host();ack(x);publish(x);x.communications.records[0].at=at(-3);x.communications.coverage.status="partial";
 const r=await collectHandoff(x,mock().d);
 assert.equal(r.reason,"publication_timeliness_unknown",JSON.stringify(r));assert.equal(r.metrics.publicationObserved,true);
 assert.equal(r.metrics.first,undefined);
});
test("publication before incident opening and mismatched channel are not proof",async()=>{
 for(const edit of [p=>p.at=at(-31),p=>p.channel="internal",p=>p.incidentId="other"]){
  const x=host();ack(x);publish(x);edit(x.communications.records[0]);
  const r=await collectHandoff(x,mock().d);
  assert.equal(r.metrics.first,"c1",JSON.stringify(r));assert.equal(r.metrics.openDueCount,1);assert.equal(r.metrics.unusedPublicationRecords,1);
 }
});
test("real Cloudflare attempt collector plus independent destination receipt confirms only the bound delivery",async()=>{
 const x=host();addDelivery(x);
 const {d,calls}=mock(),r=await collectHandoff(x,d);
 assert.equal(r.state,"supported",JSON.stringify(r));assert.equal(r.metrics.first,"c2");assert.equal(r.metrics.confirmedDeliveryCount,1);
 assert.equal(r.confirmedDeliveries[0].receipt,"receipt1");
 assert.equal(r.confirmedDeliveries[0].state,"received");
 assert.equal(calls.length,2);assert.equal(r.evidence.length,3);
 assert.doesNotMatch(JSON.stringify(r),/PD_PRIVATE|fixture-.*secret|private-destination|example\.invalid|a{32}|b{32}|c{32}/);
});
for(const [name,edit,options,reason] of [
 ["attempt only",x=>{x.cloudflare.receipts.rows=[];x.cloudflare.receipts.coverage="partial";},{},"required_delivery_unconfirmed"],
 ["wrong receipt destination",x=>x.cloudflare.receipts.rows[0].destination="other",{},"required_delivery_unconfirmed"],
 ["receipt before attempt",x=>x.cloudflare.receipts.rows[0].at=at(-6)+1,{},"required_delivery_unconfirmed"],
 ["wrong provider destination",()=>{},{wrongDestination:true},"required_delivery_unconfirmed"],
 ["missing provider attempt",()=>{},{missingAttempt:true},"required_delivery_unconfirmed"],
 ["denied Cloudflare",()=>{},{cfDenied:true},"required_source_access_denied"],
 ["truncated Cloudflare pagination",()=>{},{paginated:true},"required_source_invalid_observation"],
])test(name+" cannot confirm delivery",async()=>{
 const x=host();addDelivery(x);edit(x);
 const r=await collectHandoff(x,mock(options).d);
 assert.equal(r.state,"inconclusive",JSON.stringify(r));assert.equal(r.reason,reason);assert.equal(r.metrics.first,undefined);
 assert.equal(r.confirmedDeliveries.length,0);
});
test("confirmed positive may survive unrelated partial Cloudflare attempts",async()=>{
 const x=host();addDelivery(x);x.cloudflare.receipts.coverage="partial";
 const r=await collectHandoff(x,mock({unexpectedAttempt:true}).d);
 assert.equal(r.state,"supported",JSON.stringify(r));assert.equal(r.metrics.confirmedDeliveryCount,1);
});
for(const [name,options,reason] of [
 ["denied PagerDuty",{denied:true},"required_source_access_denied"],
 ["wrong incident",{wrongIncident:true},"required_source_invalid_observation"],
 ["wrong technical service",{wrongService:true},"required_source_scope_mismatch"],
 ["wrong opening",{wrongOpenedAt:true},"required_source_scope_mismatch"],
])test(name+" withholds global priority",async()=>{
 const {d,calls}=mock(options),r=await collectHandoff(host(),d);
 assert.equal(r.state,"inconclusive",JSON.stringify(r));assert.equal(r.reason,reason);
 assert.equal(r.metrics.first,undefined);assert.equal(r.obligations[0].kind,"transfer");assert.equal(calls.length,1);
});
test("incomplete agenda, missing requested delivery and orphan acknowledgement remain unknown",async()=>{
 const x=host();x.scheduleComplete=false;
 assert.equal((await collectHandoff(x,mock().d)).reason,"schedule_coverage_incomplete");
 const y=host();y.deliveryRequired=["c1"];
 assert.equal((await collectHandoff(y,mock().d)).reason,"required_source_unavailable");
 const z=host();ack(z);z.handoff.events.shift();
 assert.equal((await collectHandoff(z,mock().d)).reason,"handoff_request_unobserved");
});
test("invalid scope, binding, or ambiguous ledger cannot trigger reads",async()=>{
 for(const edit of [
 x=>x.pagerduty.account="other",
 x=>x.transferBinding.incidentId="other",
 x=>x.communications.cutoff--,
 x=>x.handoff.shift.account="other",
 x=>x.communications.records.push({id:"P1",commitment:"c1",channel:"status",incidentId:"inc1",at:at(-6)},
    {id:"P1",commitment:"c1",channel:"internal",incidentId:"inc1",at:at(-6)}),
 x=>x.handoff.events.push({...x.handoff.events[0],id:"R2"}),
 x=>x.url="https://example.invalid",
 x=>{addDelivery(x);x.cloudflare.account="other";},
 ]){
  const x=host();edit(x);const {d,calls}=mock(),r=await collectHandoff(x,d);
  assert.ok(["invalid","inconclusive"].includes(r.state),JSON.stringify(r));assert.equal(calls.length,0);
 }
});
test("cancelled invocation starts no provider reads",async()=>{
 const {d,calls}=mock();d.signal=AbortSignal.abort();const r=await collectHandoff(host(),d);
 assert.equal(r.reason,"required_source_timeout");assert.equal(calls.length,0);
});

// Qualify the same real collectors through the public opt-in envelope and registry.
test("OPS-10 product envelope, scope freeze, typed output and expiration",async()=>{
 const {collectOps,opsPlan,opsRegistry}=await import("../../providers/ops-mcp.mjs");
 const config=host();addDelivery(config);
 const {d,calls}=mock(),plan={version:1,candidate:"OPS-10",config};
 const preview=opsPlan(plan,{clock:d.clock});assert.equal(preview.providerAccess,"not_checked");
 assert.equal(preview.status,"configuration_valid");assert.equal(calls.length,0);
 const report=await collectOps(plan,d);
 assert.equal(report.action,"prepare_next_commitment",JSON.stringify(report));assert.equal(report.synthetic,false);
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
