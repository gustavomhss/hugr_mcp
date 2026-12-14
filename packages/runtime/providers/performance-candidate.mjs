// MIT. Explicit checkout-only PERF/1 candidate; no stable registry changes.
import { z } from "zod";
import { createHash } from "node:crypto";
import { defineObservationTool } from "../src/observation-tool.ts";
import { CollectionFailure, connectionSchema, prepareConnection } from "./transport.mjs";
import { collectors as metricTasks } from "./tasks/aws-metrics.mjs";
import { collectors as cloudflareTasks } from "./tasks/cloudflare.mjs";
import { collectors as awsRecords } from "./tasks/aws-records.mjs";
import { collectors as awsMetrics } from "./aws-metrics.mjs";
import * as ec2Decision from "@hugr/aws-ec2/decision/instance_health_triage";
import { evaluatePerformance, queueWitness } from "./performance-decisions.mjs";

const obj = z.strictObject;
const alias = z.string().regex(/^[A-Za-z0-9_.-]{1,64}$/);
const short = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,23}$/);
const time = z.int().min(0).max(4102444799);
const count = z.int().min(0).max(1e12);
const window = obj({ start: time, end: time }).refine(w => w.start < w.end);
const scope = obj({ service: alias, environment: alias, accountAlias: short });
const base = { version: z.literal(1), scope, synthetic: z.literal(true).optional() };
const names = {
  "PERF-01": "investigate_availability_under_missing_observations",
  "PERF-03": "investigate_robust_latency_review_priority",
  "PERF-08": "investigate_sustained_service_recovery",
  "PERF-02": "investigate_queue_growth_drivers",
};
const labels = {
  "PERF-01": "Does availability improve even under worst-case missing observation?",
  "PERF-03": "Which observed latency interval has robust modeled exposure across comparable references?",
  "PERF-08": "Do the selected service monitor and historical EC2 membership satisfy a sustained recovery review?",
  "PERF-02": "Which observed work flows explain queue growth, without hiding growing partitions?",
};
const id = {
  monitor: "cloudflare/incident_triage",
  metric: "aws-cloudwatch/get_metric_statistics",
  ec2: "aws-ec2/instance_health_triage",
  jobs: "aws-lambda/event_source_triage",
};
const monitor = cloudflareTasks[id.monitor], metric = metricTasks[id.metric];
const health = awsMetrics[id.ec2], work = awsRecords[id.jobs];
const intervals = obj({ monitor: short, interruptionsComplete: z.boolean(),
  coverage: z.array(window).max(64), interruptions: z.array(window).max(64) });
const buckets = obj({ monitor: short, interruptionsComplete: z.boolean(),
  buckets: z.array(obj({ at: time, seconds: count.positive(), state: z.enum(["up","down","unknown"]) })).max(64) });
const observations = z.union([intervals,buckets]);
const monitorWindow = obj({ start: time, end: time, observations });
const availabilityPolicy = obj({ minimumImprovementSeconds: count });
const availability = obj({ ...base, candidate: z.literal("PERF-01"),
  source: obj({ mode: z.literal("local"), predicate: alias, mappingVerified: z.boolean(),
    windows: z.array(monitorWindow).length(2), secondary: obj({ predicate: alias,
      mappingVerified: z.boolean(), windows: z.array(monitorWindow).max(2) }).optional() }),
  policy: availabilityPolicy });
const metricLabel = z.string().regex(/^[A-Za-z0-9_./:$+=-]{1,128}$/);
const metricId = obj({ Namespace: metricLabel, MetricName: metricLabel,
  Dimensions: z.array(obj({Name: metricLabel, Value: metricLabel})).max(16)
    .refine(r => new Set(r.map(d=>d.Name)).size===r.length) });
const awsConnection = connectionSchema("aws");
const latencyFields = { connection: awsConnection, metric: metricId, mappingVerified: z.boolean(),
  basis: z.enum(["one_measurement_per_observed_request","consistent_observed_sample","unknown"]),
  basisVerified: z.boolean(), calendarVerified: z.boolean(), currentStart: time,
  period: z.int().min(60).max(3600).multipleOf(60), periods: z.int().min(2).max(24),
  referenceStarts: z.array(time).min(3).max(6) };
const exportRow = obj({accountId:z.string().regex(/^\d{12}$/),region:alias,metric:metricId,
  period:count,at:time,unit:metricLabel,average:z.number(),samples:count});
const latency = obj({ ...base, candidate:z.literal("PERF-03"),
  source:z.union([obj({mode:z.literal("aws"),...latencyFields}),
    obj({mode:z.literal("export"),...latencyFields, exports:z.array(obj({start:time,rows:z.array(exportRow).max(96)})).min(4).max(7)})]),
  policy:obj({minSamples:count.positive(),loadTolerancePpm:z.int().min(0).max(1000000),
    minReferenceDays:z.int().min(3).max(6),minExcessSampleMs:z.number().positive()}) });
const checkName=z.enum(["system","guest","storage"]);
const member=obj({name:z.string().regex(/^i-(?:[0-9a-f]{8}|[0-9a-f]{17})$/),alias:short,
  intervals:z.array(window).min(1).max(6)});
const membership=obj({accountId:z.string().regex(/^\d{12}$/),region:alias,group:short,
  start:time,end:time,selectedAt:time,complete:z.literal(true),members:z.array(member).max(6)});
const recovery=obj({...base,candidate:z.literal("PERF-08"),
  source:obj({mode:z.literal("aws"),connection:awsConnection,group:short,start:time,
    periods:z.int().min(1).max(12),checks:z.array(checkName).min(1).max(3),inventory:membership,
    mappingVerified:z.boolean(),serviceMonitor:obj({mappingVerified:z.boolean(),observations}),
    maxAgeSeconds:z.int().min(1).max(3600)}),
  policy:obj({stableMinutes:z.int().min(1).max(12),minMembers:z.int().min(1).max(6)})});
const event=obj({job:short,at:time,kind:z.enum(["admitted","completed","otherTerminal"])});
const workLog=obj({start:time,end:time,complete:z.boolean(),opening:count,closing:count,events:z.array(event).max(500)});
const loggedPair=obj({id:short,partition:short,unit:z.literal("jobs"),before:workLog,after:workLog});
const queue=obj({...base,candidate:z.literal("PERF-02"),
  source:obj({mode:z.literal("local"),queue:short,mappingVerified:z.boolean(),
    manifest:obj({partitions:z.array(short).min(1).max(20),complete:z.boolean(),disjoint:z.boolean(),
      identityAttested:z.boolean(),definition:z.literal("unique admitted job executions; otherTerminal distinct from completed")}),
    sources:z.array(loggedPair).min(1).max(20)}),
  policy:obj({auditNonCompletionAtOrAbove:count.positive()})});
const config=z.union([availability,latency,recovery,queue]);
const unique=a=>new Set(a).size===a.length;
const fail=()=>{throw new CollectionFailure("invalid_config")};
const digest=value=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
const nowOf=d=>Math.floor((d.clock??Date.now)()/1000);
const same=(a,b)=>a.length===b.length&&unique(a)&&unique(b)&&a.every(v=>b.includes(v));

function parse(raw,now) {
  const c=config.parse(raw),s=c.source;
  if(c.synthetic&&s.mode==="aws")fail(); // synthetic cases cannot make network reads
  if(c.candidate==="PERF-01"){
    const [b,a]=s.windows,L=b.end-b.start;
    if(L<=0||L>86400||a.start!==b.end||a.end-a.start!==L||a.end>now||
      b.observations.monitor!==a.observations.monitor||c.policy.minimumImprovementSeconds>L)fail();
    if(s.secondary&&(!unique(s.secondary.windows.map(w=>w.start))||
      s.secondary.windows.some(w=>!s.windows.some(v=>v.start===w.start&&v.end===w.end))))fail();
    // Validate every selected monitor's exact raw input before any collection.
    for(const w of [...s.windows,...(s.secondary?.windows??[])])
      monitor.config.parse({monitor:w.observations.monitor,window:{start:w.start,end:w.end},observations:w.observations});
  }else if(c.candidate==="PERF-03"){
    const starts=[...s.referenceStarts,s.currentStart],span=s.period*s.periods;
    const refs=[...s.referenceStarts].sort((a,b)=>a-b);
    if(!unique(starts)||starts.some(at=>at%s.period||at<now-14*86400||at+span>now)||
      refs.some((at,i)=>at+span>s.currentStart-span||(i>0&&at<refs[i-1]+span))||
      c.policy.minReferenceDays>refs.length)fail();
    if(s.mode==="export"&&!same(s.exports.map(w=>w.start),starts))fail();
    for(const start of starts)metric.config.parse(metricOptions(s,start));
  }else if(c.candidate==="PERF-08"){
    const end=s.start+60*s.periods,i=s.inventory;
    if(s.start%60||s.start<now-14*86400||end>now||i.selectedAt>now||
      i.accountId!==s.connection.accountId||i.region!==s.connection.region||i.group!==s.group||
      i.start!==s.start||i.end!==end||i.selectedAt<end||!unique(s.checks)||
      c.policy.stableMinutes>s.periods||i.members.reduce((n,m)=>n+m.intervals.length,0)*s.checks.length>30)fail();
    health.config.parse(healthOptions(c));
    monitor.config.parse({monitor:s.serviceMonitor.observations.monitor,window:{start:s.start,end},observations:s.serviceMonitor.observations});
  }else{
    const [first]=s.sources, b=first.before,a=first.after,L=b.end-b.start;
    if(L<=0||a.start!==b.end||a.end-a.start!==L||a.end>now||!unique(s.sources.map(p=>p.id))||
      !unique(s.manifest.partitions)||!unique(s.sources.map(p=>p.partition)))fail();
    for(const p of s.sources)for(const k of ["before","after"]){
      const w=p[k],target=first[k];
      if(w.start!==target.start||w.end!==target.end||w.events.some(e=>e.at<w.start||e.at>=w.end))fail();
    }
    work.config.parse({scope:c.scope.accountAlias,sources:s.sources});
  }
  return c;
}
function metricOptions(s,start){
  return {metric:s.metric,start,period:s.period,periods:s.periods,
    ...(s.mode==="aws"?{source:"aws"}:{source:"export",rows:s.exports.find(w=>w.start===start).rows})};
}
function healthOptions(c){
  const s=c.source;
  return {scopeAlias:c.scope.accountAlias,group:s.group,start:s.start,periods:s.periods,checks:s.checks,inventory:s.inventory};
}
const sourceInfo={
 [id.monitor]:{name:"cf_observed_interruption_time",paths:["findings.answer.gaps","findings.answer.observedInterruptions","findings.answer.windowBounds","findings.answer.interruptionsComplete"]},
 [id.metric]:{name:"aws_cloudwatch_window_latency",paths:["findings.answer.used","findings.answer.missing","findings.answer.rejected"]},
 [id.ec2]:{name:"ec2_check_history",paths:["findings.answer.lines","findings.answer.selectedAt","findings.answer.status"]},
 [id.jobs]:{name:"aws_lambda_work_boundary_review",paths:["findings.answer.rows","findings.answer.rows[].identityCheck","findings.answer.rows[].boundaryDifference"]},
};
function collectionPlan(c){
 const s=c.source;
 if(c.candidate==="PERF-01")return [{sourceId:id.monitor,mode:"local",maximumReads:0}];
 if(c.candidate==="PERF-03")return [{sourceId:id.metric,mode:s.mode==="aws"?"direct":"local",maximumReads:s.mode==="aws"?s.referenceStarts.length+2:0}];
 if(c.candidate==="PERF-08")return [{sourceId:id.ec2,mode:"direct",maximumReads:1+s.inventory.members.reduce((n,m)=>n+m.intervals.length,0)*s.checks.length},{sourceId:id.monitor,mode:"local",maximumReads:0}];
 return [{sourceId:id.jobs,mode:"local",maximumReads:0}];
}
export function performancePlan(raw,dependencies={}){
 const c=parse(raw,nowOf(dependencies));
 return {version:1,candidate:c.candidate,name:names[c.candidate],scope:c.scope,
   providerAccess:"not_checked",synthetic:!!c.synthetic,collection:collectionPlan(c),
   limitations:["Host scope and measurement attestations are required; no provider permissions have been checked."]};
}
function evidence(sourceId,mode,now,value,coverage="complete"){
 const {name,paths}=sourceInfo[sourceId];
 return {sourceId,sourceName:name,mode,observedAt:now,sourceSha256:value===null?null:digest(value),coverage,paths};
}
function failed(sourceId,mode,now,reason){
 return {evidence:evidence(sourceId,mode,now,null,"unavailable"),gap:{sourceId,reason}};
}
const safeCodes=new Set(["not_configured","access_denied","not_found","scope_mismatch","rate_limited","timeout","read_limit","response_too_large","invalid_response","upstream_failed","invalid_config"]);
function safeFailure(e){return e instanceof CollectionFailure&&safeCodes.has(e.code)?e.code:"invalid_observation"}
function unavailable(candidate,reason="required_source_unavailable"){
 return {state:"indeterminate",reason,action:candidate==="PERF-03"?"collect_comparable_windows":candidate==="PERF-02"?"collect_complete_job_ledger":"restore_observation",metrics:{}};
}
function empty(c,decision,sourceId,mode,now,reason){
 const f=failed(sourceId,mode,now,reason);
 return {decision,evidence:[f.evidence],gaps:[f.gap],details:null,coverage:"partial"};
}
function compactObs(o){
 return {monitor:o.monitor,interruptionsComplete:o.interruptionsComplete,
   coverage:o.coverage.map(w=>[w.start,w.end]),interruptions:o.interruptions.map(w=>[w.start,w.end])};
}
async function readMonitor(w,now){
 const options=monitor.config.parse({monitor:w.observations.monitor,
   window:{start:w.start,end:w.end},observations:w.observations});
 const answer=monitor.answer.parse(await monitor.collect(options,{now}));
 const raw=options.observations;
 const o="buckets" in raw?{monitor:raw.monitor,interruptionsComplete:raw.interruptionsComplete,
   coverage:raw.buckets.filter(r=>r.state!=="unknown").map(r=>({start:r.at,end:r.at+r.seconds})),
   interruptions:raw.buckets.filter(r=>r.state==="down").map(r=>({start:r.at,end:r.at+r.seconds}))}:raw;
 return {start:w.start,end:w.end,observations:o,answer};
}
function monitorDetail(w){return {start:w.start,end:w.end,observations:compactObs(w.observations),
  gaps:w.answer.gaps.map(r=>[r.start,r.end]),outsideCoverageMinutes:w.answer.outsideCoverageMinutes}}
async function collectAvailability(c,now){
 const s=c.source;
 if(!s.mappingVerified)return empty(c,unavailable(c.candidate),id.monitor,"local",now,"unverified_scope_mapping");
 const primary=[];
 try{for(const w of s.windows)primary.push(await readMonitor(w,now))}
 catch(e){return empty(c,unavailable(c.candidate),id.monitor,"local",now,safeFailure(e))}
 const secondary=[],gaps=[];
 const mapped=!!s.secondary?.mappingVerified&&s.secondary.predicate===s.predicate;
 let secondaryVerified=mapped;
 if(s.secondary&&!mapped)gaps.push({sourceId:id.monitor,reason:"secondary_scope_not_equivalent"});
 if(mapped){
  try{for(const w of s.secondary.windows)secondary.push(await readMonitor(w,now))}
  catch(e){secondary.length=0;secondaryVerified=false;gaps.push({sourceId:id.monitor,reason:safeFailure(e)})}
 }
 const windows=primary.map(({answer,...w})=>w);
 const input={scope:c.scope,policy:c.policy,windows,
   ...(s.secondary&&{secondary:{mappingVerified:secondaryVerified,predicate:s.predicate,windows:secondary.map(({answer,...w})=>w)}})};
 const decision=evaluatePerformance(c.candidate,input);
 const b=decision.metrics.beforeBoundsSeconds,a=decision.metrics.afterBoundsSeconds;
 const partial=!b||!a||b[0]!==b[1]||a[0]!==a[1]||gaps.length>0;
 if(b&&a&&(b[0]!==b[1]||a[0]!==a[1]))gaps.push({sourceId:id.monitor,reason:"unobserved_or_incomplete_intervals"});
 if(decision.reason==="conflicting_observations")gaps.push({sourceId:id.monitor,reason:decision.reason});
 return {decision,coverage:partial?"partial":"complete",gaps,
   evidence:[evidence(id.monitor,"local",now,{scope:c.scope,predicate:s.predicate,primary,secondary},partial?"partial":"complete")],
   details:{kind:"availability",predicate:s.predicate,primary:primary.map(monitorDetail),secondary:secondary.map(monitorDetail)}};
}
async function collectLatency(c,now,signal,deps){
 const s=c.source,mode=s.mode==="aws"?"direct":"local";
 if(!s.mappingVerified)return empty(c,unavailable(c.candidate),id.metric,mode,now,"unverified_scope_mapping");
 if(!s.basisVerified||s.basis==="unknown"||!s.calendarVerified){
  const decision=evaluatePerformance(c.candidate,{scope:c.scope,coverageComplete:true,
    metric:{basisVerified:s.basisVerified&&s.basis!=="unknown"},calendarVerified:s.calendarVerified});
  return empty(c,decision,id.metric,mode,now,decision.reason);
 }
 const rows=[],gaps=[];
 try{
  const io=s.mode==="aws"?await prepareConnection(id.metric,s.connection,deps)(now,signal):{now,...s.connection};
  for(const start of [s.currentStart,...s.referenceStarts]){
   signal.throwIfAborted();
   const opts=metric.config.parse(metricOptions(s,start));
   const a=metric.answer.parse(await metric.collect(opts,io));
   if(a.rejected.length)throw new CollectionFailure("invalid_response");
   rows.push({start,points:a.used.map(p=>({at:p.at,n:p.samples,meanMs:p.average})).sort((a,b)=>a.at-b.at),missing:a.missing});
  }
 }catch(e){return empty(c,unavailable(c.candidate),id.metric,mode,now,signal.aborted?"timeout":safeFailure(e))}
 const [current,...references]=rows;
 const input={scope:c.scope,policy:c.policy,metric:{namespace:s.metric.Namespace,name:s.metric.MetricName,
   dimensions:s.metric.Dimensions.map(d=>[d.Name,d.Value]),unit:"Milliseconds",periodSeconds:s.period,
   basis:s.basis,basisVerified:true},currentStart:s.currentStart,periods:s.periods,current:current.points,
   references:references.map(({missing,...r})=>r),calendarVerified:true,coverageComplete:true};
 const decision=evaluatePerformance(c.candidate,input),partial=rows.some(r=>r.missing.length);
 if(partial)gaps.push({sourceId:id.metric,reason:"missing_periods"});
 if(decision.state==="invalid"||decision.state==="indeterminate")gaps.push({sourceId:id.metric,reason:decision.reason});
 return {decision,gaps,coverage:partial||gaps.length?"partial":"complete",
   evidence:[evidence(id.metric,mode,now,{scope:c.scope,connection:s.connection,metric:s.metric,rows},partial?"partial":"complete")],
   details:{kind:"latency",periodSeconds:s.period,basis:s.basis,windows:rows.map(r=>({start:r.start,
     points:r.points.map(p=>[p.at,p.n,p.meanMs]),missing:r.missing})),
     support:current.points.map(p=>({at:p.at,eligibleStarts:references.filter(ref=>{
       const q=ref.points.find(v=>v.at===ref.start+p.at-s.currentStart);
       return q&&p.n>=c.policy.minSamples&&q.n>=c.policy.minSamples&&
        BigInt(Math.abs(q.n-p.n))*1000000n<=BigInt(c.policy.loadTolerancePpm)*BigInt(p.n);
     }).map(ref=>ref.start).sort((a,b)=>a-b)}))}};
}
async function collectRecovery(c,now,signal,deps){
 const s=c.source,end=s.start+60*s.periods;
 if(!s.mappingVerified||!s.serviceMonitor.mappingVerified)
  return empty(c,{state:"indeterminate",reason:"service_monitor_scope_unverified",action:"verify_monitor_mapping",metrics:{}},id.monitor,"local",now,"unverified_scope_mapping");
 if(now-end>s.maxAgeSeconds)return empty(c,{state:"indeterminate",reason:"stale_evidence",action:"restore_observation",metrics:{}},id.ec2,"direct",now,"stale_evidence");
 let mon,raw,answer;
 try{mon=await readMonitor({start:s.start,end,observations:s.serviceMonitor.observations},now)}
 catch(e){return empty(c,unavailable(c.candidate),id.monitor,"local",now,safeFailure(e))}
 try{
  const io=await prepareConnection(id.ec2,s.connection,deps)(now,signal);
  raw=ec2Decision.source.parse(await health.collect(health.config.parse(healthOptions(c)),io));
  answer=ec2Decision.answer.parse(ec2Decision.analyze({group:s.group,start:s.start,end},raw));
 }catch(e){return empty(c,unavailable(c.candidate),id.ec2,"direct",now,signal.aborted?"timeout":safeFailure(e))}
 const inventory={complete:true,kind:"historical",selectedAt:s.inventory.selectedAt,
   members:s.inventory.members.map(m=>({instance:m.alias,intervals:m.intervals}))};
 const lines=answer.lines.map(l=>({instance:l.instance,check:l.check,timeline:l.timeline}));
 const healthCoverage=["complete","empty"].includes(answer.status)?"complete":"partial";
 const input={scope:c.scope,group:s.group,gridStart:s.start,periodSeconds:60,periods:s.periods,checks:s.checks,
   policy:c.policy,inventory,health:lines,healthCoverage,serviceMonitor:{mappingVerified:true,observations:mon.observations}};
 const decision=evaluatePerformance(c.candidate,input),gaps=[];
 if(healthCoverage!=="complete")gaps.push({sourceId:id.ec2,reason:"incomplete_check_grid"});
 if(!mon.answer.interruptionsComplete||mon.answer.gaps.length)gaps.push({sourceId:id.monitor,reason:"unobserved_or_incomplete_intervals"});
 if(decision.state==="invalid"||decision.state==="indeterminate")gaps.push({sourceId:decision.reason.includes("monitor")?id.monitor:id.ec2,reason:decision.reason});
 return {decision,gaps,coverage:gaps.length?"partial":"complete",
   evidence:[evidence(id.ec2,"direct",now,{scope:c.scope,connection:s.connection,raw},healthCoverage),
     evidence(id.monitor,"local",now,{scope:c.scope,mon},mon.answer.interruptionsComplete&&!mon.answer.gaps.length?"complete":"partial")],
   details:{kind:"recovery",gridStart:s.start,gridEnd:end,selectedAt:s.inventory.selectedAt,
     members:inventory.members,checks:lines,monitor:monitorDetail(mon)},validThrough:end+s.maxAgeSeconds};
}
function auditJobIdentity(s){
 const jobs=new Map();let invalidChronology=false;
 for(const p of s.sources)for(const k of ["before","after"])for(const e of p[k].events){
  const r=jobs.get(e.job)??{partitions:new Set(),arrivals:[],terminals:[]};
  r.partitions.add(p.partition);(e.kind==="admitted"?r.arrivals:r.terminals).push(e.at);jobs.set(e.job,r);
 }
 let duplicateTerminals=0,crossPartition=0;
 for(const r of jobs.values()){
  if(r.terminals.length>1)duplicateTerminals++;
  if(r.partitions.size>1)crossPartition++;
  if(r.arrivals.length>1||r.arrivals.length&&r.terminals.some(t=>t<r.arrivals[0]))invalidChronology=true;
 }
 return {duplicateTerminals,crossPartition,invalidChronology};
}
async function collectQueue(c,now){
 const s=c.source,identity=auditJobIdentity(s),complete=s.manifest.complete&&s.manifest.disjoint&&
   same(s.manifest.partitions,s.sources.map(p=>p.partition))&&s.sources.every(p=>p.before.complete&&p.after.complete);
 if(!s.mappingVerified)return empty(c,unavailable(c.candidate),id.jobs,"local",now,"unverified_scope_mapping");
 const summary={scope:c.scope,queue:s.queue,sources:s.sources,manifest:s.manifest};
 // An intra-window duplicate is rejected by the original analyzer before it can
 // return counts. Preserve the verified global contradiction without raw IDs.
 if(!complete||identity.duplicateTerminals||identity.invalidChronology||identity.crossPartition||!s.manifest.identityAttested){
  const decision=!complete?{state:"indeterminate",reason:"incomplete_ledger",action:"collect_complete_job_ledger",metrics:{}}:
    identity.duplicateTerminals?{state:"reconcile",reason:"duplicate_terminal",action:"reconcile_job_ledger",metrics:{}}:
    {state:"indeterminate",reason:"unverified_job_identity",action:"collect_complete_job_ledger",metrics:{}};
  return {decision,coverage:"partial",evidence:[evidence(id.jobs,"local",now,summary,"partial")],
   gaps:[{sourceId:id.jobs,reason:decision.reason}],details:{kind:"queue",identity,partitions:[]}};
 }
 let answer;
 try{answer=work.answer.parse(await work.collect(work.config.parse({scope:c.scope.accountAlias,sources:s.sources}),{now}))}
 catch(e){return empty(c,unavailable(c.candidate),id.jobs,"local",now,safeFailure(e))}
 const pairs=answer.rows.map(r=>({id:r.id,before:r.before,after:r.after,identityCheck:r.identityCheck,duplicateTerminalCount:r.duplicateTerminalCount}));
 const manifest={...s.manifest,globalIdentityVerified:true,globalDuplicateTerminalCount:0};
 const decision=evaluatePerformance(c.candidate,{scope:c.scope,queue:s.queue,policy:c.policy,manifest,pairs});
 const partial=["invalid","indeterminate","reconcile"].includes(decision.state);
 const hasMetrics=Object.hasOwn(decision.metrics,"growthBefore");
 return {decision,coverage:partial?"partial":"complete",gaps:partial?[{sourceId:id.jobs,reason:decision.reason}]:[],
  evidence:[evidence(id.jobs,"local",now,{...summary,answer},partial?"partial":"complete")],
  details:{kind:"queue",identity,partitions:answer.rows.map(r=>({partition:r.before.partition,
    beforeResidual:r.beforeResidual,afterResidual:r.afterResidual,boundaryDifference:r.boundaryDifference,
    identityCheck:r.identityCheck,duplicateTerminalCount:r.duplicateTerminalCount,
    ...(hasMetrics&&{scenario:queueWitness(r)})}))}};
}

// The original observation adapter validates and atomically caps the envelope.
const pairNumbers=z.tuple([z.number(),z.number()]);
const flows=obj({arrivals:z.number(),completions:z.number(),otherTerminal:z.number()});
const scenarios=obj({restoreArrivals:z.number().nullable(),restoreCompletions:z.number().nullable(),restoreOtherTerminal:z.number().nullable()});
const metrics=z.union([obj({}),obj({beforeBoundsSeconds:pairNumbers,afterBoundsSeconds:pairNumbers,
 deltaBoundsSeconds:pairNumbers,ignoredSecondary:z.literal(true).optional()}),
 obj({boundsSampleMs:z.array(z.tuple([time,z.number(),z.number()])).max(24),possibleLeaders:z.array(time).max(24)}),
 obj({tail:pairNumbers,healthyMemberMinutes:count,failedExits:z.array(short).max(6)}),
 obj({growthBefore:z.number(),growthAfter:z.number(),contributions:flows,counterfactualGrowth:scenarios})]);
const evidenceRow=obj({sourceId:z.string(),sourceName:z.string(),mode:z.enum(["direct","local"]),
  observedAt:time,sourceSha256:z.string().regex(/^[a-f0-9]{64}$/).nullable(),coverage:z.enum(["complete","partial","unavailable"]),
  paths:z.array(z.string()).max(6)});
const compactObservation=obj({monitor:short,interruptionsComplete:z.boolean(),coverage:z.array(pairNumbers).max(64),interruptions:z.array(pairNumbers).max(64)});
const monitorWitness=obj({start:time,end:time,observations:compactObservation,gaps:z.array(pairNumbers).max(65),outsideCoverageMinutes:z.number()});
const queueScenario=obj({partition:short,growthBefore:z.number(),growthAfter:z.number(),contributions:flows,counterfactualGrowth:scenarios});
const detailSchema=z.union([
 obj({kind:z.literal("availability"),predicate:alias,primary:z.array(monitorWitness).length(2),secondary:z.array(monitorWitness).max(2)}),
 obj({kind:z.literal("latency"),periodSeconds:count,basis:alias,windows:z.array(obj({start:time,points:z.array(z.tuple([time,count,z.number()])).max(24),missing:z.array(time).max(24)})).max(7),
   support:z.array(obj({at:time,eligibleStarts:z.array(time).max(6)})).max(24)}),
 obj({kind:z.literal("recovery"),gridStart:time,gridEnd:time,selectedAt:time,members:z.array(obj({instance:short,intervals:z.array(window).max(6)})).max(6),
   checks:z.array(obj({instance:short,check:checkName,timeline:z.array(z.enum(["ok","failed","stopped","outside_group","missing","unknown","conflict"])).max(12)})).max(18),monitor:monitorWitness}),
 obj({kind:z.literal("queue"),identity:obj({duplicateTerminals:count,crossPartition:count,invalidChronology:z.boolean()}),
  partitions:z.array(obj({partition:short,beforeResidual:z.number().nullable(),afterResidual:z.number().nullable(),boundaryDifference:z.number().nullable(),identityCheck:alias,duplicateTerminalCount:count.nullable(),scenario:queueScenario.optional()})).max(20)})
]).nullable();
const findings=obj({version:z.literal(1),kind:z.literal("perf-decision"),candidate:z.enum(Object.keys(names)),
  scope,synthetic:z.boolean(),observedAt:time,window,validThrough:time.nullable(),state:alias,reason:alias,action:alias.nullable(),metrics,
  review:z.union([obj({kind:z.literal("availability_margin"),unknownBeforeSeconds:count,unknownAfterSeconds:count,
    secondsForStrictImprovement:count,secondsForStrictWorsening:count,improvementEvidencePossible:z.boolean(),worseningEvidencePossible:z.boolean()}),
    obj({kind:z.literal("queue_sufficiency"),restoredArrivalsAllPartitions:z.boolean().nullable(),
      restoredCompletionsAllPartitions:z.boolean().nullable(),restoredOtherTerminalAllPartitions:z.boolean().nullable()})]).nullable(),
  coverage:z.enum(["complete","partial"]),evidence:z.array(evidenceRow).max(3),
  gaps:z.array(obj({sourceId:z.string(),reason:alias})).max(12),details:detailSchema,
  policy: z.union([availabilityPolicy,latency.shape.policy,recovery.shape.policy,queue.shape.policy]),
  hypotheses:z.array(z.string()).max(4),limitations:z.array(z.string()).max(4),nextCheck:z.string(),
  causality:z.literal("not_established")});
const interpretation={
 "PERF-01":{hypotheses:["The selected service improved.","Blind intervals or a different monitor predicate can reverse the conclusion."],
  limitations:["Bounds concern observed monitor time, not customer requests, SLA or revenue.","Equivalent monitoring and coverage are host attestations."]},
 "PERF-03":{hypotheses:["A high-exposure interval may dominate a visually higher peak.","Calendar, sampling or request mix may differ within matched volume."],
  limitations:["Sample-ms is modeled positive net excess of a mean, not p95 or causal delay.","References are selected scenarios, not a confidence interval. Decimal precision is bounded; unsupported values abstain."]},
 "PERF-08":{hypotheses:["The selected service and members recovered in the observed tail.","A failing member may have left; a current healthy sample may hide gaps."],
  limitations:["EC2 checks are sampled; the service monitor measures its own predicate.","Candidate closure is a recommendation only, not proof of continuous uptime or capacity."]},
 "PERF-02":{hypotheses:["Observed admissions, completions or noncompletion exits can explain accounting growth.","Aggregated flows may hide partition growth, duplicates or an existing imbalance."],
  limitations:["Counterfactuals are accounting scenarios, not causal forecasts or processing capacity.","Nonnegative closing stock is necessary, not sufficient for intrawindow feasibility."]},
};
function selectedWindow(c){
 const s=c.source;
 if(c.candidate==="PERF-01")return {start:s.windows[0].start,end:s.windows[1].end};
 if(c.candidate==="PERF-03")return {start:s.currentStart,end:s.currentStart+s.period*s.periods};
 if(c.candidate==="PERF-08")return {start:s.start,end:s.start+60*s.periods};
 return {start:s.sources[0].before.start,end:s.sources[0].after.end};
}
function reviewDecision(c,data,decision){
 const m=decision.metrics;
 if(c.candidate==="PERF-01"&&m.beforeBoundsSeconds&&m.afterBoundsSeconds){
  const [bl,bu]=m.beforeBoundsSeconds,[al,au]=m.afterBoundsSeconds,M=c.policy.minimumImprovementSeconds;
  const up=Math.max(0,au-bl+M+1),down=Math.max(0,bu-al+M+1),unknown=bu-bl+au-al;
  return {kind:"availability_margin",unknownBeforeSeconds:bu-bl,unknownAfterSeconds:au-al,
   secondsForStrictImprovement:up,secondsForStrictWorsening:down,improvementEvidencePossible:up<=unknown,worseningEvidencePossible:down<=unknown};
 }
 if(c.candidate==="PERF-02"&&Object.hasOwn(m,"growthAfter")&&data.details?.partitions.length){
  const all=k=>data.details.partitions.some(r=>r.scenario?.counterfactualGrowth[k]==null)?null:
    data.details.partitions.every(r=>r.scenario.counterfactualGrowth[k]<=0);
  return {kind:"queue_sufficiency",restoredArrivalsAllPartitions:all("restoreArrivals"),
    restoredCompletionsAllPartitions:all("restoreCompletions"),restoredOtherTerminalAllPartitions:all("restoreOtherTerminal")};
 }
 return null;
}
const checks={
 report_bounded_improvement:"Report the bounded improvement, not full recovery. Review the remaining unknown intervals before claiming availability.",
 continue_incident_review:"Keep investigating the measured worsening in the selected window; check affected service traces.",
 report_no_material_change:"Report that every permitted delta lies inside the configured materiality band; do not call this full recovery.",
 restore_observation:"Restore the missing required evidence in the selected interval before claiming improvement or recovery.",
 reconcile_monitors:"Inspect overlapping timestamps and the equivalent monitor predicate; do not impute conflicting observations.",
 inspect_ranked_interval:"Review traces and instrumentation in the leading interval; the modeled mean excess is not a root cause.",
 inspect_shortlist:"Inspect all possible leaders or collect additional comparable evidence; do not manufacture a unique leader.",
 no_priority_from_this_metric:"Do not prioritize by this metric alone; inspect tail latency, errors and measurement support separately.",
 collect_comparable_windows:"Collect the missing aligned metric periods and comparable reference windows before ranking.",
 verify_measurement_contract:"Verify the measurement population and sample-count basis before comparing exposure.",
 verify_reference_calendar:"Verify the preselected calendar, equivalent service periods and exclusions.",
 continue_mitigation:"Continue mitigation review and inspect the confirmed failure in the selected tail; do not close the incident.",
 candidate_close_review:"Review incident closure with the selected healthy tail and explicit scope; do not close automatically.",
 verify_exit_before_close:"Verify the historical failed member's exit or replacement before closing; healthy survivors do not prove its recovery.",
 report_stability_only:"Report observed stability only: no preceding failure was established in this window.",
 collect_membership_history:"Collect the effective historical membership, not only today's tags or instances.",
 verify_capacity_and_membership:"Verify membership and the configured minimum-member policy before a closure review.",
 verify_monitor_mapping:"Verify the service monitor's identity and predicate before using its up or down observations.",
 inspect_ingress:"Inspect admissions and backpressure; the modeled accounting contribution is not a directive to throttle.",
 inspect_processing:"Inspect observed completions, available work and dependencies; do not infer processing capacity from counts.",
 inspect_ingress_and_processing:"Inspect admissions and completions together; isolated scenarios do not establish a unique cause.",
 reconcile_non_completion_outcomes:"Reconcile noncompletion exits with their actual job outcomes; do not treat discarded work as recovered.",
 reconcile_job_ledger:"Reconcile event identities, independent opening and closing balances and the boundary before attribution.",
 collect_complete_job_ledger:"Collect complete, globally unique work events and all disjoint partitions before attributing growth.",
 monitor_without_capacity_claim:"No current growth in the observed aggregate; continue monitoring without a capacity claim.",
 inspect_feasible_flow_scenarios:"Reject negative-stock scenarios and review work availability and event ordering.",
 inspect_growing_partitions:"Inspect each growing partition; draining partitions cannot compensate for their accumulation.",
 inspect_existing_imbalance:"Inspect the existing flow imbalance; no new adverse aggregate flow was established.",
 inspect_ingress_and_existing_imbalance:"Inspect the admissions increment and the imbalance already present before it.",
 inspect_processing_and_existing_imbalance:"Inspect the completion decrease and the imbalance already present before it.",
 review_terminal_policy_and_outcomes:"Review fewer noncompletion exits and their outcomes; do not restore discards to zero a queue.",
};
function nextCheck(decision,review){
 const base=checks[decision.action]??"Correct the scoped host selection or inspect the explicit evidence gap.";
 if(review?.kind==="availability_margin"&&decision.reason==="overlapping_bounds"){
  const up=review.improvementEvidencePossible?review.secondsForStrictImprovement+" additional confirmed up seconds in the recent window or down seconds in the earlier window":"no attainable improvement proof from the remaining unknown time";
  const down=review.worseningEvidencePossible?review.secondsForStrictWorsening+" additional confirmed down seconds in the recent window or up seconds in the earlier window":"no attainable worsening proof from the remaining unknown time";
  return base+" Strict improvement needs "+up+"; strict worsening needs "+down+".";
 }
 return base;
}
export async function createPerformanceRegistry(raw,dependencies={}){
 const now=nowOf(dependencies),c=parse(raw,now),limit=AbortSignal.timeout(180000);
 const signal=dependencies.signal?AbortSignal.any([limit,dependencies.signal]):limit;
 const selected=c.candidate;
 const data=selected==="PERF-01"?await collectAvailability(c,now):
   selected==="PERF-03"?await collectLatency(c,now,signal,dependencies):
   selected==="PERF-08"?await collectRecovery(c,now,signal,dependencies):await collectQueue(c,now);
 const name=names[selected],tool=defineObservationTool({id:"investigations/"+name,name,
   description:(c.synthetic?"Synthetic data. ":"")+labels[selected]+" Experimental PERF/1, host-scoped read-only snapshot. No causal verdict or remediation.",
   input:obj({detail:z.enum(["summary","evidence"]).default("summary")}),findings,
   async run({detail}){
     const clock=nowOf(dependencies);
     const stale=clock<now||data.validThrough!==undefined&&clock>data.validThrough;
     const decision=stale?{state:"indeterminate",reason:"stale_evidence",action:"restore_observation",metrics:{}}:data.decision;
     const review=stale?null:reviewDecision(c,data,decision);
     return {version:1,kind:"perf-decision",candidate:selected,scope:c.scope,synthetic:!!c.synthetic,observedAt:now,
       window:selectedWindow(c),validThrough:data.validThrough??null,review,
       ...decision,coverage:stale?"partial":data.coverage,policy:c.policy,
       evidence:stale?[]:data.evidence,gaps:stale?[{sourceId:collectionPlan(c)[0].sourceId,reason:"stale_evidence"}]:data.gaps,
       details:!stale&&detail==="evidence"?data.details:null,...interpretation[selected],
       nextCheck:nextCheck(decision,review),causality:"not_established"};
   }});
 return new Map([[name,tool]]);
}
