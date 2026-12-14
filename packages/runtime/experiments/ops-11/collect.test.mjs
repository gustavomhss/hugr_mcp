import test from "node:test";
import assert from "node:assert/strict";
import { collectFrontier } from "./collect.mjs";
const T=1797163200;
const accountId="123456789012";
const refs={A:"PD_PRIVATE_A",B:"PD_PRIVATE_B",C:"PD_PRIVATE_C",D:"PD_PRIVATE_D"};
const pairs=[["A","C"],["B","C"],["A","D"],["C","A"]];
function host(){
 const nodes=["A","B","C","D"];
 return {version:1,scope:{tenant:"demo",environment:"production",service:"checkout",policyId:"ops-policy",
   start:T-600,end:T,authorizedAccounts:["pd-a","aws-a"],authorizedTechnicalServices:nodes},
   window:{start:T-60,end:T},signature:{operation:"checkout",code:"timeout"},
   policy:{maxGraphAgeSeconds:60,minAfter:1},origins:["A","B"],checkServices:["A","B"],
   topology:{account:"pd-a",region:"us",services:nodes.map(service=>({service,id:refs[service]}))},
   logBindings:nodes.map(service=>({service,account:"aws-a",logGroupAlias:"logs-"+service,
      logGroupName:"/private/"+service,connection:{accountId,region:"us-east-1"},
      operations:["checkout"],codes:["timeout"],emissionAttested:true}))};
}
function mock({denied=false,wrongAccount=false,unmapped=false,oneSided=false,paged=false,stale=false,optionalFailure=false}={}){
 const calls=[];let second=T;
 const env={PAGERDUTY_API_TOKEN:"fixture-pd-secret",AWS_ACCESS_KEY_ID:"fixture-key",AWS_SECRET_ACCESS_KEY:"fixture-aws-secret"};
 const d={env,clock:()=>second*1000,
  async fetchImpl(url,options){
    assert.equal(url.hostname,"api.pagerduty.com");
    assert.equal(options.method,"GET");
    const id=url.pathname.split("/").at(-1);const s=Object.keys(refs).find(k=>refs[k]===id);
    assert.ok(s);calls.push({kind:"pd",service:s});
    if(denied)return new Response("private message",{status:403});
    const ref=s=>({id:refs[s],type:"technical_service_reference"});
    const relationships=pairs.filter(([a,b])=>(a===s||b===s)&&!(oneSided&&s==="C"&&a==="A"&&b==="C"))
      .map(([a,b])=>({dependent_service:ref(a),supporting_service:ref(b)}));
    return new Response(JSON.stringify({relationships}),{headers:{"content-type":"application/json"}});
  },
  async run(cmd,args){
    assert.equal(cmd,"aws");const [service,op]=args;const input=JSON.parse(args.at(-1));
    if(op==="get-caller-identity"){calls.push({kind:"sts"});return {stdout:JSON.stringify({Account:wrongAccount?"999999999999":accountId})};}
    assert.equal(service,"logs");assert.equal(op,"filter-log-events");
    assert.equal(input.unmask,false);assert.equal(input.startTime,(T-120)*1000);assert.equal(input.endTime,T*1000-1);
    const node=input.logGroupName.split("/").at(-1);calls.push({kind:"aws",service:node,token:input.nextToken??null});
    if(optionalFailure&&node==="C")throw Object.assign(Error("private error"),{stderr:"AccessDenied"});
    if(stale)second=T+61;
    if(paged)return {stdout:JSON.stringify({events:[],nextToken:"stuck"})};
    const events=node==="C"?[]:[1,2,3].map(i=>({eventId:"private-event-"+i,timestamp:(T-60+i)*1000,
      message:JSON.stringify({level:"ERROR",operation:"checkout",code:unmapped?"other":"timeout",detail:"private payload"})}));
    return {stdout:JSON.stringify({events})};
  }};
 return {d,calls};
}
test("actual reviewed collectors, transport and analysis compose a read-only recommendation",async()=>{
 const {d,calls}=mock(),r=await collectFrontier(host(),d);
 assert.equal(r.state,"supported",JSON.stringify(r));assert.equal(r.metrics.next,"C");assert.equal(r.metrics.distinctOrigins,2);
 assert.equal(r.evidence.length,3);assert.ok(r.evidence.every(e=>/^[a-f0-9]{64}$/.test(e.sourceSha256)));
 assert.deepEqual(calls.filter(c=>c.kind==="aws").map(c=>c.service),["A","B"]);
 assert.equal(calls.filter(c=>c.kind==="pd").length,4);assert.equal(calls.filter(c=>c.kind==="sts").length,2);
 assert.deepEqual(r.nextCheck,{service:"C",window:{start:T-60,end:T},signature:{operation:"checkout",code:"timeout"},mode:"human_review_only"});
 assert.doesNotMatch(JSON.stringify(r),/PD_PRIVATE|\/private\/|fixture-.*secret|private payload|private-event|123456789012/);
 assert.equal(r.causality,"not_established");assert.ok(Buffer.byteLength(JSON.stringify(r))<=20000);
});
test("explicit previously checked C changes next recommendation, but D is never read",async()=>{
 const x=host();x.checkServices.push("C");const {d,calls}=mock(),r=await collectFrontier(x,d);
 assert.equal(r.state,"supported",JSON.stringify(r));assert.equal(r.metrics.next,"D");assert.equal(r.metrics.distinctOrigins,2);
 assert.deepEqual(calls.filter(c=>c.kind==="aws").map(c=>c.service),["A","B","C"]);
 assert.deepEqual(r.witnesses.find(w=>w.origin==="B").path,["B","C","A","D"]);
});
for(const [name,options,reason] of [
 ["PagerDuty denial",{denied:true},"required_source_access_denied"],
 ["STS wrong account",{wrongAccount:true},"required_source_scope_mismatch"],
 ["Unmapped log labels",{unmapped:true},"required_source_partial"],
 ["One-sided graph",{oneSided:true},"graph_coverage_incomplete"],
 ["Pagination never terminates",{paged:true},"required_source_invalid_observation"],
 ["Stale topology",{stale:true},"graph_stale"],
])test(name+" fails closed",async()=>{
 const {d,calls}=mock(options),r=await collectFrontier(host(),d);
 assert.equal(r.state,"inconclusive",JSON.stringify(r));assert.equal(r.reason,reason);assert.equal(r.nextCheck,null);
 assert.ok(!calls.some(c=>c.kind==="aws"&&c.service==="D"));
});
test("optional failed prior check does not manufacture zero or expand collection",async()=>{
 const x=host();x.checkServices.push("C");const {d,calls}=mock({optionalFailure:true}),r=await collectFrontier(x,d);
 assert.equal(r.state,"supported",JSON.stringify(r));assert.equal(r.metrics.next,"C");
 assert.deepEqual(r.missing,[{service:"C",reason:"access_denied"}]);
 assert.ok(!calls.some(c=>c.kind==="aws"&&c.service==="D"));
});
test("invalid or untrusted host config rejected before reads",async()=>{
 for(const edit of [
  x=>x.topology.services[0].id=x.topology.services[1].id,
  x=>x.logBindings[1].logGroupName=x.logBindings[0].logGroupName,
  x=>x.origins.push("unknown"),
  x=>x.checkServices.push("unknown"),
  x=>x.logBindings[1].connection.accountId="999999999999",
  x=>x.logBindings[0].operations=["other"],
  x=>x.url="https://example.invalid",
  x=>x.window.start=x.scope.start,
 ]){
   const x=host();edit(x);const {d,calls}=mock(),r=await collectFrontier(x,d);
   assert.equal(r.state,"invalid",JSON.stringify(r));assert.equal(calls.length,0);
 }
});
test("cancellation before reads is fail closed",async()=>{
 const {d,calls}=mock();d.signal=AbortSignal.abort();const r=await collectFrontier(host(),d);
 assert.equal(r.state,"inconclusive");assert.equal(r.reason,"required_source_timeout");assert.equal(calls.length,0);
});

// Qualify the same real collectors through the public opt-in envelope and registry.
test("OPS-11 product envelope, scope freeze, typed output and expiration",async()=>{
 const {collectOps,opsPlan,opsRegistry}=await import("../../providers/ops-mcp.mjs");
 const config=host();
 const {d,calls}=mock(),plan={version:1,candidate:"OPS-11",config};
 const preview=opsPlan(plan,{clock:d.clock});assert.equal(preview.providerAccess,"not_checked");
 assert.equal(preview.status,"configuration_valid");assert.equal(calls.length,0);
 const report=await collectOps(plan,d);
 assert.equal(report.action,"inspect_next",JSON.stringify(report));assert.equal(report.synthetic,false);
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
