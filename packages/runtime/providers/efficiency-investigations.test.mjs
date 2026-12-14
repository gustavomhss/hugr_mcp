import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createLocalServer } from "../src/server.ts";
import { efficiencyPlan, investigateEfficiency } from "./efficiency-investigations.mjs";
import { capacity, rds } from "./efficiency-decisions.mjs";
import { examples as metrics } from "./aws-metrics.examples.mjs";
import { examples as records } from "./aws-records.examples.mjs";
import { poolerConfig } from "./supabase.examples.mjs";

const connection={accountId:"123456789012",region:"us-east-1"};
const ref="abcdefghijklmnopqrst", now=1700000000, start=now-180, end=now;
const lambda=metrics["aws-lambda/concurrency_capacity_planner"];
const cpu=records["aws-rds/db_cost_optimizer"], storage=records["aws-rds/db_instance_health"];
const env={PATH:"",AWS_ACCESS_KEY_ID:"fixture-access",AWS_SECRET_ACCESS_KEY:"fixture-secret",SUPABASE_ACCESS_TOKEN:"fixture-token"};
const capName="investigate_joint_capacity_plan", rdsName="investigate_rds_economic_review_priority";
function capCase(){
  const pool={identifier:ref,mode:"transaction",side:"client"};
  return {version:1,question:capName,scope:{service:"shop",environment:"production",caseId:"capacity",start,end},
    plan:{planRevision:"p1",nRequested:3,slotsPerWorker:10,regionalFloor:100,baseReservation:40,validUntil:now+600,
      effectiveFrom:start,bindingAttested:true,limitsStableSince:start,simultaneousAdditiveDemand:true,maxAgeSeconds:300,maxCollectionSkewSeconds:120},
    aws:{connection,scopeAlias:"west",targetName:"demo-orders"},
    peakBasis:"instantaneous",supabase:{ref,requested:3,maxAgeSeconds:300,pools:[{...pool,pool:"app",reserve:10,perReplica:15}],
      peakWindow:{start,end:now-60,cadenceSeconds:60},readings:{ref,samples:[start,start+60,now-60].map(at=>({...pool,at,used:60}))}}};
}
function dbCase(billing=false){
  const db=structuredClone(cpu.options.databases[0]);
  if(!billing)delete db.tagValue;
  const observed=storage.options.asOf+60+20;
  return {version:1,question:rdsName,scope:{service:"shop",environment:"production",caseId:"rds",start:cpu.options.start,end:observed},
    policy:{revision:"r1",lowCpuBps:2000,thresholdPercent:10,horizonSeconds:300,responseLeadSeconds:120,maxStorageAgeSeconds:120,maxCpuAgeSeconds:172800},
    bindingAttested:true,aws:{connection,accountAlias:"west",databases:[db]},
    cpuDayStart:cpu.options.start,storageAsOf:storage.options.asOf,
    ...(billing&&{cost:{exclusiveAllocationTag:"Allocation",acceptCostExplorerCharges:true,tagValueExclusivityAttested:true}})};
}
function fixtureTransport(c,{denyPool=false,denyCost=false,wrongAccount=false}={}){
  const calls=[];
  let current=c.scope.end;
  const dependencies={env,clock:()=>current*1000,async run(command,args){
    assert.equal(command,"aws");
    const [service,operation]=args, input=JSON.parse(args.at(-1));
    calls.push(service+"/"+operation);
    if(service==="sts")return {stdout:JSON.stringify({Account:wrongAccount?"111111111111":connection.accountId})};
    if(service==="ce"&&denyCost)throw Object.assign(Error("private"),{stderr:"AccessDenied"});
    const ex=c.question===capName?lambda:service==="cloudwatch"&&input.MetricName==="FreeStorageSpace"?storage:cpu;
    const body=structuredClone(await ex.mock({service,operation,input}));
    if(service==="lambda"&&operation==="list-functions")for(const f of body.Functions)
      f.FunctionArn="arn:aws:lambda:"+connection.region+":"+connection.accountId+":function:"+f.FunctionName;
    return {stdout:JSON.stringify(body)};
  },async fetchImpl(url,init){
    calls.push("supabase/pooler");
    assert.equal(init.method,"GET");assert.equal(url.origin,"https://api.supabase.com");
    assert.equal(url.pathname,"/v1/projects/"+ref+"/config/database/pooler");
    return denyPool?new Response("private",{status:403}):Response.json([poolerConfig()]);
  }};
  return {dependencies,calls,advance(s){current+=s}};
}
async function ask(registry,name,args={}){
  assert.deepEqual([...registry.keys()],[name]);
  const reply=await registry.get(name).invoke(args,new AbortController().signal);
  assert.equal(reply.isError,undefined,JSON.stringify(reply.content));
  assert.deepEqual(JSON.parse(reply.content[0].text),reply.structuredContent);
  assert.ok(Buffer.byteLength(JSON.stringify(reply.structuredContent))<=20000);
  assert.doesNotMatch(JSON.stringify(reply),/fixture-secret|fixture-token|123456789012|demo-orders|store-db|abcdefghijklmnopqrst/);
  const f=reply.structuredContent.findings;
  // Every success or abstention is reproducible from its own public evidence.
  const replay={scope:f.scope,...f.reviewInput};
  assert.deepEqual(name===capName?capacity(replay):rds(replay),f.answer);
  return f;
}
test("capacity binds direct Lambda and sampled Supabase, no writes, same snapshot",async()=>{
  const c=capCase(),t=fixtureTransport(c);
  assert.deepEqual(efficiencyPlan(c).collection,["aws-lambda/concurrency_capacity_planner","supabase/replica_scale_readiness"]);
  assert.equal(t.calls.length,0);
  const registry=await investigateEfficiency(c,t.dependencies);
  const f=await ask(registry,capName);
  assert.equal(f.answer.state,"supported",JSON.stringify({answer:f.answer,evidence:f.evidence}));assert.equal(f.answer.decision,"review_smaller_plan");
  assert.equal(f.answer.maxAdditionalWorkers,2);
  assert.deepEqual(f.answer.deficits,{lambdaSlots:10,poolConnections:{app:15}});
  assert.equal(f.answer.costImpactMinor,null);assert.equal(f.causality,"not_established");
  assert.equal(f.reviewInput.plan.bindingAttested,true);
  assert.equal(f.reviewInput.plan.effectiveFrom,c.scope.start);
  assert.equal(f.reviewInput.plan.limitsStableSince,c.scope.start);
  assert.equal(f.reviewInput.plan.regionalFloor,100);
  assert.equal(f.reviewInput.plan.nRequested,3);
  assert.equal(f.reviewInput.execution.current,40);
  assert.equal(f.reviewInput.pools[0].capacity,100);
  assert.equal(f.reviewInput.pools[0].peakUsed,60);
  assert.equal(f.reviewInput.pools[0].reserve,10);
  assert.equal(f.reviewInput.pools[0].perReplica,15);
  assert.equal(f.evidence.length,2);assert.ok(f.evidence.every(r=>r.sourceSha256&&r.querySha256&&r.state==="available"));
  assert.equal(f.evidence.find(r=>r.role==="pool").origin,"provider_api_plus_host_input");
  assert.equal(f.reviewInput.pools[0].usageSource,"host_supplied");
  assert.equal(f.evidence.find(r=>r.role==="lambda").origin,"provider_api");
  const count=t.calls.length;
  assert.deepEqual(await ask(registry,capName,{detail:"evidence"}),f);assert.equal(t.calls.length,count);
  assert((await registry.get(capName).invoke({proposed:999},new AbortController().signal)).isError);
  t.advance(400);assert((await registry.get(capName).invoke({},new AbortController().signal)).isError);
});
test("denied pool preserves only the independent verified Lambda blocker",async()=>{
  const c=capCase(),t=fixtureTransport(c,{denyPool:true});
  const f=await ask(await investigateEfficiency(c,t.dependencies),capName);
  assert.equal(f.answer.state,"inconclusive");assert.equal(f.answer.reason,"access_denied");
  assert.deepEqual(f.answer.observedBlockers,["lambda"]);assert.equal(f.answer.maxAdditionalWorkers,null);
  assert.equal(f.evidence.find(r=>r.role==="pool").state,"unavailable");
  assert.equal(f.reviewInput.pools,null);
  assert.equal(f.reviewInput.transport.pool,"access_denied");
});
test("scope mismatch on STS never reaches Lambda operation",async()=>{
  const c=capCase(),t=fixtureTransport(c,{wrongAccount:true});
  const f=await ask(await investigateEfficiency(c,t.dependencies),capName);
  assert.equal(f.answer.state,"inconclusive");assert.equal(f.answer.reason,"scope_mismatch");
  assert.equal(t.calls.filter(x=>x.startsWith("lambda/")).length,0);
});
test("RDS API collection, exact samples and no Cost Explorer by default",async()=>{
  const c=dbCase(),t=fixtureTransport(c);
  assert.equal(efficiencyPlan(c).costExplorerOptIn,false);
  const f=await ask(await investigateEfficiency(c,t.dependencies),rdsName);
  assert.equal(f.answer.state,"supported");assert.deepEqual(f.answer.queues.storage,["store"]);
  assert.equal(f.answer.rows[0].meanCpuBps,2000);assert.equal(f.answer.rows[0].attributedCostMinor,null);
  assert.equal(f.reviewInput.bindingAttested,true);
  assert.equal(f.reviewInput.dbs[0].identityBasis,"pinned_resource_id");
  assert.equal(f.reviewInput.dbs[0].stableSince,c.aws.databases[0].stableSince);
  assert.equal(f.reviewInput.costEvidence.status,"not_requested");
  assert.equal(f.reviewInput.costEvidence.tagValueExclusivityAttested,false);
  assert.equal(f.reviewInput.costEvidence.sharedCostCoverage,"not_collected");
  assert.equal(f.reviewInput.costEvidence.unattributedCostCoverage,"not_collected");
  assert.equal(f.reviewInput.costEvidence.sharedMinor,null);
  assert.equal(f.answer.monetaryRankScope,"selected_resource_tagged_costs_only");
  assert.equal(f.reviewInput.policy.lowCpuBps,2000);
  assert.equal(f.reviewInput.policy.thresholdPercent,10);
  assert.equal(f.reviewInput.dbs[0].cpu.periodStart,c.cpuDayStart);
  assert.equal(f.reviewInput.dbs[0].cost,null);
  assert.deepEqual(f.answer.rows[0].thresholdSeconds,{earliest:92,latest:92});
  assert.equal(f.answer.monetaryRank,"unavailable");assert.equal(f.answer.savingsMinor,null);
  assert.equal(t.calls.filter(x=>x.startsWith("ce/")).length,0);
  const s=f.evidence.find(r=>r.role==="storage").storageSamples[0];
  assert.equal(s.key,"store");assert.deepEqual(s.samples.map(x=>x.freeMiB),[12000,11500,11000]);
});
test("opt-in Cost Explorer reports attributed exposure, not savings",async()=>{
  const c=dbCase(true),t=fixtureTransport(c);
  assert.equal(efficiencyPlan(c).costExplorerOptIn,true);
  const f=await ask(await investigateEfficiency(c,t.dependencies),rdsName);
  assert.equal(f.answer.rows[0].attributedCostMinor,313);assert.equal(f.answer.savingsMinor,null);
  assert.equal(f.reviewInput.costEvidence.status,"complete_direct_tagged");
  assert.equal(f.reviewInput.costEvidence.tagValueExclusivityAttested,true);
  assert.equal(f.reviewInput.costEvidence.attributionScope,"selected_resource_tagged_lines_only");
  assert.equal(f.reviewInput.costEvidence.sharedCostCoverage,"not_collected");
  assert.equal(f.reviewInput.costEvidence.unattributedCostCoverage,"not_collected");
  assert.equal(f.reviewInput.costEvidence.sharedMinor,null);
  assert.equal(f.reviewInput.costEvidence.unattributedMinor,null);
  assert.equal(f.reviewInput.dbs[0].cost.attributionScope,"selected_resource_tagged_lines_only");
  assert.equal(f.reviewInput.costEvidence.attributionScope,"selected_resource_tagged_lines_only");
  assert.equal(f.reviewInput.costEvidence.sharedCostCoverage,"not_collected");
  assert.equal(f.answer.monetaryRankScope,"selected_resource_tagged_costs_only");
  assert.equal(f.reviewInput.dbs[0].cost.currency,"USD");
  assert.equal(f.reviewInput.dbs[0].cost.basis,"unblended_cost");
  assert.equal(f.reviewInput.dbs[0].cost.directMinor,313);
  assert.equal(t.calls.filter(x=>x==="ce/get-cost-and-usage").length,1);
});
test("denied optional Cost Explorer preserves CPU and storage evidence without estimating spend",async()=>{
  const c=dbCase(true),t=fixtureTransport(c,{denyCost:true});
  const f=await ask(await investigateEfficiency(c,t.dependencies),rdsName);
  assert.equal(f.answer.state,"supported");
  assert.equal(f.answer.rows[0].decision,"storage_first");
  assert.equal(f.reviewInput.dbs[0].cpu.meanBps,2000);
  assert.equal(f.answer.rows[0].attributedCostMinor,null);
  assert.equal(f.answer.monetaryRank,"unavailable");
  assert.equal(f.answer.savingsMinor,null);
  assert.equal(f.reviewInput.costEvidence.status,"billing_unavailable");
  assert.equal(f.reviewInput.costEvidence.billingState,"unavailable");
  assert.equal(f.reviewInput.costEvidence.sharedCostCoverage,"not_collected");
  assert.equal(f.reviewInput.costEvidence.sharedMinor,null);
  assert.equal(f.evidence.find(r=>r.role==="cpu").state,"available");
  assert.equal(t.calls.filter(x=>x==="ce/get-cost-and-usage").length,1);
});
test("preflight rejects unbound or out-of-case inputs before transport",async()=>{
  for(const change of [
    c=>{c.plan.bindingAttested=false;},c=>{c.supabase.requested++;},
    c=>{c.scope.start++;},c=>{c.supabase.peakWindow.end=c.scope.end;},
    c=>{c.aws.credential="not-allowed";},c=>{c.supabase.pools[0].pool="lambda";},
  ]){
    const c=capCase();change(c);const t=fixtureTransport(c);
    assert.throws(()=>efficiencyPlan(c),/invalid_config/);
    await assert.rejects(investigateEfficiency(c,t.dependencies),/invalid_config/);
    assert.deepEqual(t.calls,[]);
  }
  const c=dbCase();c.aws.databases[0].stableSince=c.cpuDayStart+1;
  assert.throws(()=>efficiencyPlan(c),/invalid_config/);
});
test("official MCP client discovers only the candidate and rejects arbitrary arguments",async()=>{
  const c=capCase(),t=fixtureTransport(c);
  const registry=await investigateEfficiency(c,t.dependencies);
  const server=createLocalServer(registry);
  const client=new Client({name:"efficiency-fixture",version:"1"});
  const [left,right]=InMemoryTransport.createLinkedPair();
  try{
    await server.connect(left);await client.connect(right);
    const {tools}=await client.listTools();
    assert.deepEqual(tools.map(t=>t.name),[capName]);assert.equal(tools[0].annotations.readOnlyHint,true);
    const r=await client.callTool({name:capName,arguments:{detail:"evidence"}});
    assert(!r.isError);assert.equal(r.structuredContent.findings.answer.maxAdditionalWorkers,2,JSON.stringify(r.structuredContent.findings));
    assert((await client.callTool({name:capName,arguments:{accountId:"other"}})).isError);
    assert((await client.callTool({name:"investigate_cost_anomaly",arguments:{}})).isError);
  }finally{await client.close();await server.close();}
});
