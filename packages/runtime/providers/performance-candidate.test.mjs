import test from "node:test";
import assert from "node:assert/strict";
import {readFile,writeFile,mkdtemp,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {fileURLToPath} from "node:url";
import {Client} from "@modelcontextprotocol/sdk/client/index.js";
import {StdioClientTransport} from "@modelcontextprotocol/sdk/client/stdio.js";
import {createPerformanceRegistry,performancePlan} from "./performance-candidate.mjs";

const packet=JSON.parse(await readFile(new URL("../../../docs/smart-queries/02-performance/casos.json",import.meta.url),"utf8"));
const fixture=name=>structuredClone(packet.cases.find(c=>c.scenario===name));
const scope={service:"checkout",environment:"production",accountAlias:"a1"};
const connection={accountId:"123456789012",region:"us-east-1"};
const host=at=>({clock:()=>at*1000,env:{PATH:"",AWS_ACCESS_KEY_ID:"test-key",AWS_SECRET_ACCESS_KEY:"test-secret"}});
const reply=body=>({stdout:JSON.stringify(body)});
const signal=()=>new AbortController().signal;
const observation=(start,end)=>({monitor:"svc",coverage:[{start,end}],interruptions:[],interruptionsComplete:true});
async function invoke(registry,args={detail:"evidence"}){
 assert.equal(registry.size,1);
 const tool=[...registry.values()][0];
 const r=await tool.invoke(args,signal());
 assert(!r.isError,JSON.stringify(r));
 assert.equal(r.structuredContent.protocol,"hugr/observation/1");
 assert.deepEqual(JSON.parse(r.content[0].text),r.structuredContent);
 return r.structuredContent.findings;
}
function core(r){const {state,reason,action,metrics}=r;return {state,reason,action,metrics}}
function availabilityCase(){
 const i=fixture("control_two_blind_minutes").input;
 return {version:1,candidate:"PERF-01",scope,synthetic:true,policy:i.policy,source:{mode:"local",predicate:"checkout-probe",mappingVerified:true,windows:i.windows}};
}
function latencyCase(){
 const i=fixture("peak_is_not_largest_robust_exposure").input;
 return {version:1,candidate:"PERF-03",scope,policy:i.policy,source:{mode:"aws",connection,
 metric:{Namespace:"Synthetic/App",MetricName:"RequestDuration",Dimensions:[{Name:"Service",Value:"checkout"}]},
 mappingVerified:true,basis:"one_measurement_per_observed_request",basisVerified:true,calendarVerified:true,
 currentStart:i.currentStart,period:i.metric.periodSeconds,periods:i.periods,referenceStarts:i.references.map(r=>r.start)}};
}
function latencyMock(c,change){
 const i=fixture("peak_is_not_largest_robust_exposure").input;
 const windows=new Map([[i.currentStart,i.current],...i.references.map(r=>[r.start,r.points])]);
 const calls=[];
 const deps={...host(i.currentStart+120),async run(command,args){
  assert.equal(command,"aws");calls.push(args[0]+"/"+args[1]);
  if(args[0]==="sts")return reply({Account:connection.accountId});
  assert.equal(args[0]+"/"+args[1],"cloudwatch/get-metric-statistics");
  const p=JSON.parse(args.at(-1));
  assert.deepEqual(p.Statistics,["SampleCount","Average"]);
  assert.equal(p.Namespace,c.source.metric.Namespace);assert.equal(p.MetricName,c.source.metric.MetricName);
  assert.equal(p.Unit,"Milliseconds");assert.equal(p.Period,60);assert.deepEqual(p.Dimensions,c.source.metric.Dimensions);
  const start=Date.parse(p.StartTime)/1000;
  assert.equal(Date.parse(p.EndTime)/1000,start+120);
  assert(windows.has(start));
  let points=windows.get(start).map(r=>({Timestamp:new Date(r.at*1000).toISOString(),Unit:"Milliseconds",Average:r.meanMs,SampleCount:r.n})).reverse();
  if(change)points=change(points,start);
  return reply({Label:c.source.metric.MetricName,Datapoints:points});
 }};
 return {deps,calls,windows};
}
test("local monitor raw intervals, bounded comparison and optional mapping",async()=>{
 const c=availabilityCase(),now=1700000000;
 const p=performancePlan(c,host(now));assert.equal(p.collection[0].maximumReads,0);
 const reg=await createPerformanceRegistry(c,host(now));
 const r=await invoke(reg);assert.deepEqual(core(r),fixture("control_two_blind_minutes").expected);
 assert.equal(r.coverage,"partial");assert.equal(r.details.primary.length,2);
 assert.equal(r.review.kind,"availability_margin");assert.equal(r.review.secondsForStrictImprovement,0);
 assert.deepEqual(r.window,{start:c.source.windows[0].start,end:c.source.windows[1].end});
 assert.equal(r.evidence[0].sourceId,"cloudflare/incident_triage");assert(r.synthetic);
 assert.equal((await invoke(reg,{})).details,null);
 const tool=[...reg.values()][0];assert((await tool.invoke({path:"/not-authorized"},signal())).isError);
 c.source.mappingVerified=false;assert.equal((await invoke(await createPerformanceRegistry(c,host(now)))).state,"indeterminate");
});
test("raw AWS metric collection matches fixture, one STS plus one read per window",async()=>{
 const c=latencyCase(),{deps,calls}=latencyMock(c);
 assert.equal(performancePlan(c,deps).collection[0].maximumReads,5);assert.equal(calls.length,0);
 const registry=await createPerformanceRegistry(c,deps),r=await invoke(registry);
 assert.deepEqual(core(r),fixture("peak_is_not_largest_robust_exposure").expected);
 assert.equal(calls.length,5);assert.equal(r.details.windows.length,4);
 assert.deepEqual(r.details.support.map(s=>s.eligibleStarts.length),[3,3]);
 assert.equal(r.evidence[0].sourceId,"aws-cloudwatch/get_metric_statistics");
 assert(!JSON.stringify(r).includes(connection.accountId));assert(!JSON.stringify(r).includes("test-secret"));
 await invoke(registry,{});assert.equal(calls.length,5);
});
test("latency exports reuse the same metric collector without a credential",async()=>{
 const c=latencyCase(),{windows}=latencyMock(c);
 c.synthetic=true;c.source={...c.source,mode:"export",exports:[...windows].map(([start,points])=>({start,rows:points.map(p=>({
 accountId:connection.accountId,region:connection.region,metric:c.source.metric,period:60,at:p.at,unit:"Milliseconds",average:p.meanMs,samples:p.n
 }))}))};
 const r=await invoke(await createPerformanceRegistry(c,{clock:()=>(c.source.currentStart+120)*1000,env:{}}));
 assert.deepEqual(core(r),fixture("peak_is_not_largest_robust_exposure").expected);assert.equal(r.evidence[0].mode,"local");
});
test("missing and malformed metrics, denied access, and unverified basis never rank",async()=>{
 const c=latencyCase(),first=c.source.currentStart;
 for(const [mutate,reason] of [[(p,s)=>s===first?p.slice(1):p,"incomplete_grid"],[(p,s)=>s===first?[p[0],p[0]]:p,"required_source_unavailable"]]){
  const {deps}=latencyMock(c,mutate),r=await invoke(await createPerformanceRegistry(c,deps));
  assert.equal(r.state,"indeterminate");assert.equal(r.reason,reason);assert.deepEqual(r.metrics,{});
 }
 const {deps}=latencyMock(c);deps.run=async()=>{throw Object.assign(Error("secret"),{stderr:"AccessDenied private"});};
 const r=await invoke(await createPerformanceRegistry(c,deps));
 assert.equal(r.state,"indeterminate");assert.equal(r.gaps[0].reason,"access_denied");assert(!JSON.stringify(r).includes("private"));
 c.source.basisVerified=false;
 const h=latencyMock(c);const b=await invoke(await createPerformanceRegistry(c,h.deps));assert.equal(b.reason,"unverified_sample_basis");assert.equal(h.calls.length,0);
});
test("unapproved or duplicate AWS selection rejected before reads",async()=>{
 const c=latencyCase(),{deps,calls}=latencyMock(c);c.source.referenceStarts[1]=c.source.referenceStarts[0];
 await assert.rejects(createPerformanceRegistry(c,deps));assert.equal(calls.length,0);
 const d=latencyCase();d.source.url="https://example.org";await assert.rejects(createPerformanceRegistry(d,deps));assert.equal(calls.length,0);
});
function recoveryCase(){
 const i=fixture("sustained_two_planes").input,s=i.gridStart,e=s+60*i.periods;
 return {version:1,candidate:"PERF-08",scope,policy:i.policy,source:{mode:"aws",connection,group:"api",start:s,periods:i.periods,checks:i.checks,
 inventory:{...connection,group:"api",start:s,end:e,selectedAt:e+1,complete:true,members:[{name:"i-12345678",alias:"A",intervals:[{start:s,end:e}]}]},
 mappingVerified:true,maxAgeSeconds:120,serviceMonitor:i.serviceMonitor}};
}
test("EC2 collector and historical membership produce recovery; stale snapshot abstains",async()=>{
 const c=recoveryCase(),s=c.source.start,e=s+60*c.source.periods;let clock=e+2,reads=0;
 const deps={...host(clock),clock:()=>clock*1000,async run(command,args){
  reads++;if(args[0]==="sts")return reply({Account:connection.accountId});
  const p=JSON.parse(args.at(-1));assert.equal(p.Namespace,"AWS/EC2");assert.deepEqual(p.Dimensions,[{Name:"InstanceId",Value:"i-12345678"}]);
  assert.deepEqual(p.Statistics,["Maximum"]);assert.equal(p.Period,60);assert.equal(p.Unit,"Count");
  return reply({Label:p.MetricName,Datapoints:Array.from({length:5},(_,i)=>({Timestamp:new Date((s+60*i)*1000).toISOString(),Unit:"Count",Maximum:p.MetricName.endsWith("_System")&&i<2?1:0}))});
 }};
 const reg=await createPerformanceRegistry(c,deps),r=await invoke(reg);
 assert.deepEqual(core(r),fixture("sustained_two_planes").expected);assert.equal(reads,3);assert.equal(r.validThrough,e+120);
 assert(!JSON.stringify(r).includes("i-12345678"));
 clock=e+121;assert.equal((await invoke(reg)).reason,"stale_evidence");assert.equal(reads,3);
 const bad=recoveryCase();bad.source.serviceMonitor.mappingVerified=false;clock=e+2;
 assert.equal((await invoke(await createPerformanceRegistry(bad,deps))).reason,"service_monitor_scope_unverified");assert.equal(reads,3);
});
function queueCase(){
 const t=1699992000,w=t+60,e=w+60;
 const event=(job,at,kind)=>({job,at,kind});
 const before={start:t,end:w,complete:true,opening:0,closing:0,events:[event("j1",t+1,"admitted"),event("j1",t+2,"completed")]};
 const after={start:w,end:e,complete:true,opening:0,closing:1,events:[event("j2",w+1,"admitted"),event("j3",w+2,"admitted"),event("j2",w+3,"completed")]};
 return {version:1,candidate:"PERF-02",scope,synthetic:true,policy:{auditNonCompletionAtOrAbove:1},source:{mode:"local",queue:"orders",mappingVerified:true,
 manifest:{partitions:["p1"],complete:true,disjoint:true,identityAttested:true,definition:"unique admitted job executions; otherTerminal distinct from completed"},
 sources:[{id:"queue1",partition:"p1",unit:"jobs",before,after}]}};
}
test("local work events, not precomputed findings, drive queue result and identity audit",async()=>{
 const c=queueCase(),now=1700000000,r=await invoke(await createPerformanceRegistry(c,host(now)));
 assert.equal(r.state,"arrivals");assert.equal(r.metrics.growthAfter,1);assert.equal(r.metrics.counterfactualGrowth.restoreArrivals,0);
 assert.equal(r.details.partitions[0].scenario.growthAfter,1);assert(!JSON.stringify(r).includes('"j1"'));
 const d=queueCase();d.source.manifest.partitions.push("p2");const p=structuredClone(d.source.sources[0]);p.id="queue2";p.partition="p2";d.source.sources.push(p);
 const dup=await invoke(await createPerformanceRegistry(d,host(now)));assert.equal(dup.reason,"duplicate_terminal");assert.deepEqual(dup.metrics,{});
 const e=queueCase();e.source.sources[0].after.closing=2;assert.equal((await invoke(await createPerformanceRegistry(e,host(now)))).reason,"residual_mismatch");
 const f=queueCase();f.source.manifest.identityAttested=false;assert.equal((await invoke(await createPerformanceRegistry(f,host(now)))).reason,"unverified_job_identity");
});
test("checkout-only stdio uses official client, one selected tool and strict arguments",{timeout:30000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),"hugr-perf-"));
 const path=join(dir,"case.json"),launcher=fileURLToPath(new URL("../bin/local-decisions.mjs",import.meta.url));
 await writeFile(path,JSON.stringify(availabilityCase()),{mode:0o600});
 const client=new Client({name:"perf-contract-test",version:"1.0"});
 const transport=new StdioClientTransport({command:process.execPath,args:[launcher,"--investigate-performance",path],cwd:dir,env:{PATH:"",HOME:dir},stderr:"pipe"});
 try{
  await client.connect(transport);
  const list=await client.listTools();assert.equal(list.tools.length,1);
  const name="investigate_availability_under_missing_observations";assert.equal(list.tools[0].name,name);
  const r=await client.callTool({name,arguments:{detail:"evidence"}});assert(!r.isError,JSON.stringify(r));
  assert.equal(r.structuredContent.findings.state,"improved");
  const invalid=await client.callTool({name,arguments:{connection:{}}});assert(invalid.isError);
 }finally{await client.close();await rm(dir,{recursive:true,force:true})}
});

test("availability review quantifies the exact evidence needed to change a decision",async()=>{
 const c=availabilityCase(),i=fixture("control_ten_blind_minutes").input;
 c.source.windows=i.windows;c.policy=i.policy;
 const r=await invoke(await createPerformanceRegistry(c,host(1700000000)));
 assert.equal(r.state,"indeterminate");assert.equal(r.review.secondsForStrictImprovement,301);
 assert.equal(r.review.secondsForStrictWorsening,301);assert.equal(r.review.unknownAfterSeconds,600);
 assert.equal(r.review.improvementEvidencePossible,true);assert.match(r.nextCheck,/301 additional confirmed up seconds/);
});
test("raw multi-partition queue cannot hide accumulating work in a zero aggregate scenario",async()=>{
 const c=queueCase(),t=c.source.sources[0].before.start,w=t+60;
 const event=(job,at,kind)=>({job,at,kind});
 const sequence=(prefix,n)=>Array.from({length:n},(_,i)=>prefix+(i+1));
 const log=(start,opening,closing,arrivals,terminals)=>({start,end:start+60,complete:true,opening,closing,
   events:[...arrivals.map(job=>event(job,start+1,"admitted")),...terminals.map(job=>event(job,start+2,"completed"))]});
 c.source.manifest.partitions=["p1","p2"];
 c.source.sources=[
  {id:"queue1",partition:"p1",unit:"jobs",before:log(t,10,10,sequence("aB",10),sequence("aOld",10)),
    after:log(w,10,16,sequence("aR",10),sequence("aB",4))},
  {id:"queue2",partition:"p2",unit:"jobs",before:log(t,16,10,sequence("bB",4),sequence("bOld",10)),
    after:log(w,10,10,sequence("bR",10),[...sequence("bOther",6),...sequence("bB",4)])},
 ];
 const r=await invoke(await createPerformanceRegistry(c,host(1700000000)));
 assert.equal(r.state,"completions");
 assert.equal(r.metrics.counterfactualGrowth.restoreArrivals,0);
 assert.equal(r.metrics.counterfactualGrowth.restoreCompletions,0);
 assert.equal(r.review.restoredArrivalsAllPartitions,false);
 assert.equal(r.review.restoredCompletionsAllPartitions,true);
 assert.deepEqual(r.details.partitions.map(p=>p.scenario.counterfactualGrowth.restoreArrivals),[6,-6]);
});
