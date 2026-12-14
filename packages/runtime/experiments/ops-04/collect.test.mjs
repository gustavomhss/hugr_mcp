import test from "node:test";
import assert from "node:assert/strict";
import { collectCadence } from "./collect.mjs";
const T=1797163200,at=m=>T+m*60;
const serviceId="PD_PRIVATE_TECH",pdIds=["PD_PRIVATE_INC1","PD_PRIVATE_INC2"],senderIds=["PRIVATE_SENDER_INC1","PRIVATE_SENDER_INC2"];
const alerts=[["PD_PRIVATE_A1","PD_PRIVATE_A2"],["PD_PRIVATE_A3"]];
const date=(t,nanos=0)=>new Date(t*1000).toISOString().replace(".000Z","."+String(nanos).padStart(9,"0")+"Z");
function host(){
 const scope={tenant:"demo",environment:"production",service:"checkout",policyId:"cadence-policy-v1",start:at(-20),end:T,
   authorizedAccounts:["sentry-a","pd-a"],authorizedTechnicalServices:["checkout"]};
 return {version:1,scope,ruleKey:{rule:"r1",channel:"page",stage:1,version:"v1"},cadenceSeconds:120,minimumHomogeneousGroups:2,
   versionsComplete:true,policyLedger:[{id:"policy-v1",rule:"r1",channel:"page",stage:1,version:"v1",start:scope.start,end:T,cadenceSeconds:120}],
   crosswalkComplete:true,incidentBindings:pdIds.map((pdIncidentId,i)=>({incident:"I"+(i+1),pdIncidentId,senderIncidentId:senderIds[i],
    senderAccount:"sentry-a",groupingAccount:"pd-a"})),
   sender:{account:"sentry-a",region:"global",options:{organization:"private-org",projectId:"123",projectSlug:"private-shop",project:"checkout",
     environment:"production",start:scope.start,end:T,marker:"record_kind",value:"sent",coverage:"complete",
     rules:[{value:"private-rule-id",alias:"r1"}],channels:[{value:"private-channel-id",alias:"page"}],fields:"semantic"}},
   grouping:{account:"pd-a",region:"us",serviceId,since:at(-40),revision:"g1",cohortComplete:true,reviewsComplete:true,
     reviews:alerts.flat().map(alertId=>({alertId,problem:"checkout",groupingRevision:"g1",reviewedAt:T}))}};
}
function response(body,headers={}){
 return new Response(JSON.stringify(body),{headers:{"content-type":"application/json",...headers}});
}
function sentRows({empty=false,equal=false,nanos=false,duplicate=false,conflict=false,wrongProject=false,unknownRule=false,foreignIncident=false}={}){
 if(empty)return [];
 const times=equal||nanos?[-12,-10,-8,-6]:[-12,-11,-8,-7];
 const rows=times.map((m,i)=>({
  project:wrongProject?"foreign":"private-shop",environment:"production",timestamp:date(at(m),nanos&&i%2===0?1:0),
  record_kind:"sent",send:"PRIVATE_SEND_"+(i+1),incident:foreignIncident&&i===0?"UNBOUND_PRIVATE":senderIds[Math.floor(i/2)],
  opened:String(at(-30)),rule:unknownRule?"unknown":"private-rule-id",channel:"private-channel-id",stage:"1"
 }));
 if(duplicate)rows.push({...rows[0]});
 if(conflict)rows.push({...rows[0],timestamp:date(at(-11))});
 return rows;
}
function mock(opts={}){
 const calls=[];let clock=T;
 const d={env:{SENTRY_AUTH_TOKEN:"fixture-sentry-secret",PAGERDUTY_API_TOKEN:"fixture-pd-secret"},
  clock:()=>clock*1000,async fetchImpl(url,init){
   assert.equal(init.method,"GET");calls.push({host:url.hostname,path:url.pathname});
   if(url.hostname==="sentry.io"){
    assert.equal(url.pathname,"/api/0/organizations/private-org/events/");
    assert.equal(url.searchParams.get("project"),"123");
    assert.equal(url.searchParams.get("dataset"),"logs");
    assert.equal(url.searchParams.get("environment"),"production");
    if(opts.senderDenied)return new Response("private detail",{status:403});
    const cursor=opts.senderPagination?"1:100:0":"0:100:0";
    const link='<https://sentry.io/api/0/organizations/private-org/events/?cursor='+cursor+'>; rel="next"; results="'+Boolean(opts.senderPagination)+'"; cursor="'+cursor+'"';
    return response({data:sentRows(opts),meta:{dataScanned:opts.sampled?"partial":"full"}},{link});
   }
   assert.equal(url.hostname,"api.pagerduty.com");
   if(opts.groupDenied)return new Response("private detail",{status:403});
   const service={id:opts.wrongService?"PD_OTHER_SERVICE":serviceId},page={offset:0,limit:25,more:false};
   if(url.pathname==="/incidents"){
    const incidents=pdIds.map(id=>({id,service,created_at:date(at(-30))}));
    if(opts.reverse)incidents.reverse();
    return response({...page,incidents});
   }
   const i=pdIds.findIndex(id=>url.pathname==="/incidents/"+id+"/alerts");
   assert.ok(i>=0);
   const rows=alerts[i].map((id,k)=>({id,service,incident:{id:opts.wrongParent?pdIds[1-i]:pdIds[i]},created_at:date(at(-15+i*5)+k)}));
   if(opts.reverse)rows.reverse();
   if(opts.extraAlert&&i===0)rows.push({id:"PD_PRIVATE_UNREVIEWED",service,incident:{id:pdIds[i]},created_at:date(at(-14))});
   if(opts.emptyGroup&&i===0)rows.length=0;
   if(opts.laterGrouping)clock=T+120;
   return response({...page,alerts:rows});
  }};
 return {d,calls};
}
test("actual sender and grouping collectors yield a verified cadence recommendation",async()=>{
 const {d,calls}=mock(),r=await collectCadence(host(),d);
 assert.equal(r.state,"supported",JSON.stringify(r));assert.equal(r.action,"review_cadence");
 assert.equal(r.metrics.earlySendCount,2);assert.equal(r.metrics.eligibleHomogeneousGroups,2);
 assert.equal(r.metrics.homogeneousGroupsWithEarly,2);
 assert.equal(r.evidence.length,2);assert.ok(r.evidence.every(e=>/^[a-f0-9]{64}$/.test(e.sourceSha256)));
 assert.equal(calls.filter(c=>c.host==="sentry.io").length,1);
 assert.equal(calls.filter(c=>c.host==="api.pagerduty.com").length,3);
 assert.equal(r.causality,"not_established");
 assert.doesNotMatch(JSON.stringify(r),/PD_PRIVATE|PRIVATE_SENDER|PRIVATE_SEND|fixture-.*secret|private-org|private-shop|private-rule-id|private-channel-id/);
 assert.ok(Buffer.byteLength(JSON.stringify(r))<=20000);
});
test("independently reviewed mixed group takes priority over cadence",async()=>{
 const x=host();x.grouping.reviews[1].problem="database";
 const r=await collectCadence(x,mock().d);
 assert.equal(r.action,"review_grouping_first",JSON.stringify(r));
 assert.equal(r.metrics.mixedGroupsWithEarly,1);assert.equal(r.metrics.earlySendCount,2);
});
test("effective rule transition does not join sends across revisions",async()=>{
 const x=host();x.ruleKey.version="v2";x.policyLedger[0].end=at(-11);
 x.policyLedger.push({...x.policyLedger[0],id:"policy-v2",version:"v2",start:at(-11),end:T});
 const r=await collectCadence(x,mock().d);
 assert.equal(r.reason,"single_eligible_homogeneous_group_with_early",JSON.stringify(r));
 assert.equal(r.metrics.earlySendCount,1);assert.equal(r.metrics.homogeneousGroupsWithEarly,1);
});
test("exact cadence equality, subsecond threshold and duplicate sends",async()=>{
 const equal=await collectCadence(host(),mock({equal:true}).d);
 assert.equal(equal.metrics.earlySendCount,0,JSON.stringify(equal));
 const nanos=await collectCadence(host(),mock({nanos:true}).d);
 assert.equal(nanos.metrics.earlySendCount,2,JSON.stringify(nanos));
 assert.ok(nanos.witnesses.every(w=>w.elapsedSeconds===119&&w.elapsedNanos===999999999));
 const duplicate=await collectCadence(host(),mock({duplicate:true}).d);
 assert.equal(duplicate.metrics.earlySendCount,2);assert.equal(duplicate.metrics.selectedSendCount,4);
});
test("snapshot-local PagerDuty aliases may change with provider order without changing the decision",async()=>{
 const a=await collectCadence(host(),mock().d),b=await collectCadence(host(),mock({reverse:true}).d);
 assert.equal(b.state,"supported",JSON.stringify(b));assert.deepEqual(b.metrics,a.metrics);assert.deepEqual(b.witnesses,a.witnesses);
});
test("complete empty sender cohort is a scoped negative; share undefined at zero",async()=>{
 const {d,calls}=mock({empty:true}),r=await collectCadence(host(),d);
 assert.equal(r.reason,"no_early_send_in_cohort",JSON.stringify(r));assert.equal(r.metrics.earlySendCount,0);
 assert.equal(r.metrics.eligibleHomogeneousGroups,0);assert.equal(r.metrics.earlyGroupShare,null);
 assert.equal(calls.length,4);
});
test("current observed grouping parentage carries actual acquisition time, not send time",async()=>{
 const r=await collectCadence(host(),mock({laterGrouping:true}).d);
 assert.equal(r.state,"supported",JSON.stringify(r));assert.equal(r.asOf,T);assert.equal(r.evaluatedAt,T+120);
 assert.ok(r.groups.every(g=>g.parentageAt===T+120));
});
for(const [name,opts,reason] of [
 ["sender denied",{senderDenied:true},"required_source_access_denied"],
 ["sender project mismatch",{wrongProject:true},"required_source_invalid_observation"],
 ["unmapped rule",{unknownRule:true},"required_source_invalid_observation"],
 ["sampled sender population",{sampled:true},"required_source_invalid_observation"],
 ["pagination cycle",{senderPagination:true},"required_source_invalid_observation"],
 ["conflicting send identity",{conflict:true},"conflicting_send_identity"],
 ["missing exact crosswalk",{foreignIncident:true},"incident_binding_missing"],
 ["grouping denied",{groupDenied:true},"required_source_access_denied"],
 ["grouping service mismatch",{wrongService:true},"required_source_invalid_observation"],
 ["alert parent mismatch",{wrongParent:true},"required_source_invalid_observation"],
 ["new unreviewed alert",{extraAlert:true},"review_coverage_incomplete"],
 ["bound group with no observed selected alerts",{emptyGroup:true},"review_coverage_incomplete"],
])test(name+" withholds recommendation",async()=>{
 const {d}=mock(opts),r=await collectCadence(host(),d);
 assert.equal(r.state,"inconclusive",JSON.stringify(r));assert.equal(r.reason,reason);
 assert.equal(r.metrics.earlySendCount,undefined);
});
test("reviews must match actual alert identity, revision and acquisition time",async()=>{
 for(const edit of [
  x=>x.grouping.reviews.shift(),
  x=>x.grouping.reviews[0].groupingRevision="g2",
  x=>x.grouping.reviews[0].reviewedAt=at(-35),
  x=>x.grouping.reviews.push({...x.grouping.reviews[0],problem:"other"}),
 ]){
   const x=host();edit(x);const r=await collectCadence(x,mock().d);
   assert.equal(r.reason,"review_coverage_incomplete",JSON.stringify(r));
 }
});
test("missing host attestations and ambiguous policy/crosswalk are checked before reads",async()=>{
 for(const [edit,reason] of [
  [x=>x.crosswalkComplete=false,"incident_binding_missing"],
  [x=>x.incidentBindings[1].pdIncidentId=x.incidentBindings[0].pdIncidentId,"incident_binding_conflict"],
  [x=>x.versionsComplete=false,"policy_version_unverified"],
  [x=>x.policyLedger.push({...x.policyLedger[0],id:"overlap",version:"v2"}),"policy_version_unverified"],
  [x=>x.grouping.cohortComplete=false,"review_coverage_incomplete"],
  [x=>x.grouping.reviewsComplete=false,"review_coverage_incomplete"],
  [x=>x.sender.options.coverage="partial","sender_coverage_incomplete"],
 ]){
   const x=host();edit(x);const {d,calls}=mock(),r=await collectCadence(x,d);
   assert.equal(r.state,"inconclusive",JSON.stringify(r));assert.equal(r.reason,reason);assert.equal(calls.length,0);
 }
});
test("invalid host scope or unbound provider configuration starts no reads",async()=>{
 for(const edit of [
  x=>x.sender.account="foreign",
  x=>x.grouping.account="foreign",
  x=>x.sender.options.environment="other",
  x=>x.sender.options.start++,
  x=>x.sender.options.rules="observed",
  x=>x.incidentBindings[0].senderAccount="foreign",
  x=>x.grouping.reviews[0].reviewedAt=T+1,
  x=>x.sender.options.cadences=[{rule:"r1",channel:"page",stage:1,minimumSeconds:120}],
  x=>x.url="https://example.invalid",
 ]){
  const x=host();edit(x);const {d,calls}=mock(),r=await collectCadence(x,d);
  assert.equal(r.state,"invalid",JSON.stringify(r));assert.equal(calls.length,0);
 }
});
test("cancelled invocation starts no reads",async()=>{
 const {d,calls}=mock();d.signal=AbortSignal.abort();
 const r=await collectCadence(host(),d);
 assert.equal(r.reason,"required_source_timeout");assert.equal(calls.length,0);
});

// Qualify the same real collectors through the public opt-in envelope and registry.
test("OPS-04 product envelope, scope freeze, typed output and expiration",async()=>{
 const {collectOps,opsPlan,opsRegistry}=await import("../../providers/ops-mcp.mjs");
 const config=host();
 const {d,calls}=mock(),plan={version:1,candidate:"OPS-04",config};
 const preview=opsPlan(plan,{clock:d.clock});assert.equal(preview.providerAccess,"not_checked");
 assert.equal(preview.status,"configuration_valid");assert.equal(calls.length,0);
 const report=await collectOps(plan,d);
 assert.equal(report.action,"review_cadence",JSON.stringify(report));assert.equal(report.synthetic,false);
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
