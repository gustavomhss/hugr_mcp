// Experimental host-only OPS-01. Uses reviewed read-only collectors and their
// binding/analyzers; not imported by stable launcher, registry or packaging.
import { z } from "zod";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { collectors as pd } from "../../providers/pagerduty.mjs";
import { collectors as pdTasks } from "../../providers/tasks/pagerduty.mjs";
import { collectors as cfTasks } from "../../providers/tasks/cloudflare.mjs";
import { prepareConnection, CollectionFailure } from "../../providers/transport.mjs";
import { bindDecisions } from "../../src/candidates/operational-decisions.ts";
import * as recovery from "@hugr/pagerduty/decision/incident_health_snapshot";
import { analyzeClosure, validCore, validHistory, handoffMetrics } from "./analyze.mjs";

const alias=z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$/);
const recordId=z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/);
const providerId=z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const time=z.int().min(0).max(4102444799);
const span=z.strictObject({start:time,end:time}).refine(r=>r.start<r.end);
const row=z.strictObject({id:recordId,start:time,end:time,state:z.enum(["operational","impacted","unknown"])}).refine(r=>r.start<r.end);
const unique=a=>new Set(a).size===a.length;
const aliases=(min,max)=>z.array(alias).min(min).max(max).refine(unique);
const sources=z.enum(["complete","partial","unavailable","access_denied","evidence_stale","invalid_observation"]);
const scope=z.strictObject({tenant:alias,environment:alias,service:alias,policyId:alias,start:time,end:time,
  authorizedAccounts:aliases(1,8),authorizedBusinessServices:aliases(1,8)}).refine(x=>x.start<x.end);
const policy=z.strictObject({minimumStableSeconds:z.int().min(60).max(43200*60).multipleOf(60),
  maxSnapshotAgeSeconds:z.int().min(1).max(3600),requirePriorImpact:z.boolean()});
const monitor=z.strictObject({binding:z.strictObject({monitor:alias,service:alias,account:alias,environment:alias}),
  interruptionsComplete:z.boolean(),coverage:z.array(span).max(64),interruptions:z.array(span).max(64)});
const handoff=z.strictObject({binding:z.strictObject({incidentId:alias,shiftId:alias,transfer:alias}),
  shift:z.strictObject({id:alias,start:time,end:time,cutoff:time}),deadlineMinutes:z.int().min(1).max(1440),
  coverage:z.enum(["complete","partial"]),events:z.array(z.strictObject({id:recordId,transfer:alias,type:z.enum(["request","ack"]),at:time})).max(48)});
const config=z.strictObject({
  version:z.literal(1),scope,policy,incidentId:alias,openedAt:time,
  pagerduty:z.strictObject({account:alias,region:z.enum(["us","eu"]),incident:providerId,technicalServiceId:providerId,
    members:z.array(z.strictObject({service:alias,id:providerId})).min(1).max(8)}),
  servicesComplete:z.boolean(),historyComplete:z.boolean(),historyStatus:sources,
  historyBasis:z.literal("certified_intervals"),history:z.record(alias,z.array(row).max(32)),
  monitorRequired:z.boolean(),monitorStatus:sources.optional(),monitor:monitor.optional(),handoff:handoff.optional(),
});
const pdId="pagerduty/incident_health_snapshot",cfId="cloudflare/incident_triage",handoffId="pagerduty/escalation_resolver";
const digest=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
const codes=new Set(["access_denied","rate_limited","timeout","scope_mismatch","invalid_observation","invalid_response",
  "upstream_failed","read_limit","response_too_large","not_configured","not_found","evidence_stale","invalid_config","partial","unavailable"]);
const codeOf=e=>codes.has(e?.code)?e.code:"invalid_observation";
const failScope=()=>new CollectionFailure("scope_mismatch");
const invalid=()=>({version:1,candidate:"OPS-01",state:"invalid",reason:"invalid_config",action:null,metrics:{},gates:[],
  gaps:[],evidence:[],causality:"not_established",limitations:["Invalid host configuration; no provider reads started."]});
function prepare(raw,now){
  const p=config.safeParse(raw);if(!p.success)return null;
  const h=p.data,requiredServices=h.pagerduty.members.map(m=>m.service),accounts=h.scope.authorizedAccounts,cutoff=h.scope.end;
  if(!unique(requiredServices)||!unique(h.pagerduty.members.map(m=>m.id))||
    requiredServices.length!==h.scope.authorizedBusinessServices.length||
    !requiredServices.every(s=>h.scope.authorizedBusinessServices.includes(s))||
    !accounts.includes(h.pagerduty.account)||cutoff>now||
    (h.historyStatus==="complete"&&!h.historyComplete)||(h.historyStatus!=="complete"&&h.historyComplete))return null;
  const base={scope:h.scope,asOf:cutoff,policy:h.policy,incidentId:h.incidentId,openedAt:h.openedAt,
    requiredServices,servicesComplete:h.servicesComplete,historyComplete:h.historyComplete,
    historyBasis:h.historyBasis,history:h.history,monitorRequired:h.monitorRequired,
    sourceStatus:{pd:"unavailable",history:h.historyStatus,...(h.monitorRequired?{monitor:h.monitorStatus??"unavailable"}:{})}};
  if(!validCore(base)||!validHistory(base))return null;
  if(h.monitor){
    const b=h.monitor.binding;
    if(!h.monitorRequired||!accounts.includes(b.account)||b.service!==h.scope.service||b.environment!==h.scope.environment||
      [...h.monitor.coverage,...h.monitor.interruptions].some(s=>s.start<h.scope.start||s.end>cutoff))return null;
  }
  if(h.monitorRequired&&h.monitorStatus==="complete"&&!h.monitor)return null;
  const rawId=new Map(h.pagerduty.members.map(m=>[m.service,m.id]));
  const options={incidentId:h.incidentId,incident:h.pagerduty.incident,serviceId:h.pagerduty.technicalServiceId,
    cutoff,historicalServiceIds:h.pagerduty.members.map(m=>m.id),servicesComplete:h.servicesComplete,
    historyComplete:h.historyComplete,intervals:Object.entries(h.history).flatMap(([service,rows])=>
      rows.map(r=>({serviceId:rawId.get(service),start:r.start,end:r.end,state:r.state})))};
  const o=pd[pdId].config.safeParse(options);if(!o.success)return null;
  return {h,base,options:o.data};
}
function projectMonitor(h,a){
  // The existing diagnostic intersects disruptions with certified coverage.
  // Gaps remain absent from the interval ledger; no interval is synthesized
  // as operational unless all interruptions in its covered window are known.
  if(a.window.start!==h.openedAt||a.window.end!==h.scope.end||a.monitor!==h.monitor.binding.monitor)throw failScope();
  const points=[...new Set([a.window.start,a.window.end,...a.gaps.flatMap(g=>[g.start,g.end]),
    ...a.observedInterruptions.flatMap(g=>[g.start,g.end])])].sort((a,b)=>a-b);
  const history=[];
  for(let i=1;i<points.length;i++){
    const start=points[i-1],end=points[i];
    const gap=a.gaps.some(g=>g.start<=start&&end<=g.end);
    if(gap)continue;
    const impacted=a.observedInterruptions.some(g=>g.start<=start&&end<=g.end);
    history.push({id:"monitor-"+i,start,end,state:impacted?"impacted":a.interruptionsComplete?"operational":"unknown"});
  }
  return {binding:h.monitor.binding,coverage:"complete",interruptionsComplete:a.interruptionsComplete,history};
}
function projectPoint(h,data,finishedAt){
  // The reviewed collector constructs businessN aliases by sorting the union
  // of the host's historical IDs and currently impacted IDs. It does not
  // expose original provider IDs. Require exact membership cardinality and
  // verify alias domain before using that deterministic mapping. Any new
  // impacted ID enlarges the union: fail closed, do not guess its identity.
  if(data.incidentId!==h.incidentId||data.openedAt!==h.openedAt||data.cutoff!==h.scope.end||!data.current)throw failScope();
  const ordered=[...h.pagerduty.members].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  const names=new Map(ordered.map((m,i)=>["business"+(i+1),m.service]));
  if(data.services.length!==ordered.length||!unique(data.services.map(s=>s.serviceId))||
     data.services.some(s=>!names.has(s.serviceId))||data.current.rows.some(s=>!names.has(s.serviceId)))throw failScope();
  const rows=data.current.rows.map(s=>({service:names.get(s.serviceId),state:s.status})).sort((a,b)=>a.service<b.service?-1:a.service>b.service?1:0);
  const serviceIds=rows.filter(s=>s.state==="impacted").map(s=>s.service);
  return {kind:"business_service",account:h.pagerduty.account,incidentId:h.incidentId,
    observedAt:data.current.observedAt,collectionFinishedAt:finishedAt,count:serviceIds.length,serviceIds,rows,coverage:"complete"};
}
export async function collectClosure(raw,dependencies={}){
  const clock=()=>Math.floor((dependencies.clock??Date.now)()/1000),p=prepare(raw,clock());
  if(!p)return invalid();
  const {h,base,options}=p;
  const limit=AbortSignal.timeout(180000),signal=dependencies.signal?AbortSignal.any([dependencies.signal,limit]):limit;
  const evidence=[],missing=[];
  function report(){
    let result=analyzeClosure(base);
    const evaluatedAt=clock();
    if(result.action==="eligible_for_human_review"&&(evaluatedAt<base.asOf||evaluatedAt-base.asOf>h.policy.maxSnapshotAgeSeconds)){
      result={...result,state:"inconclusive",reason:"snapshot_stale",action:"refresh_required",
        metrics:{...result.metrics,conditionalReviewAt:null},gaps:[...result.gaps,"evaluation_clock"]};
    }
    const full={...result,scope:{tenant:h.scope.tenant,service:h.scope.service,environment:h.scope.environment,
      policyId:h.scope.policyId,start:h.scope.start,end:h.scope.end,incidentId:h.incidentId},asOf:base.asOf,evaluatedAt,evidence,missing,
      point:base.point??null,accountIdentity:"host_attested_pagerduty"};
    if(Buffer.byteLength(JSON.stringify(full))>20000)return {...invalid(),state:"inconclusive",reason:"report_size_limit",action:"verify_required_source"};
    return full;
  }
  // Reuse the exact transport and collector. The host selects credentials
  // and fixed IDs; no endpoint or action is supplied by a client.
  try{
    signal.throwIfAborted();
    const open=prepareConnection(pdId,{region:h.pagerduty.region},dependencies);
    const startedAt=clock(),io=await open(startedAt,signal);
    const rawData=await pd[pdId].collect(options,io);
    const finishedAt=clock();signal.throwIfAborted();
    const data=recovery.source.parse(rawData);
    if(!isDeepStrictEqual(data,rawData)||finishedAt<startedAt)throw Error("invalid observation");
    base.point=projectPoint(h,data,finishedAt);
    const tool=bindDecisions({version:1,sources:[{id:pdId,data}]}).values().next().value;
    const observed=await tool.invoke({incidentId:h.incidentId,minimumStableMinutes:h.policy.minimumStableSeconds/60},signal);
    if(observed.isError)throw Error("diagnostic failure");
    const f=observed.structuredContent.findings;
    if(!f||typeof f.sourceSha256!=="string"||!recovery.answer.safeParse(f.answer).success)throw Error("invalid observation");
    evidence.push({diagnosticId:pdId,account:h.pagerduty.account,sourceSha256:f.sourceSha256,
      historySha256:digest(h.history),startedAt,finishedAt,observedAt:data.current.observedAt,cutoff:h.scope.end,
      kind:"historical_ledger_and_reported_point"});
    base.sourceStatus.pd="complete";
  }catch(e){base.sourceStatus.pd=signal.aborted?"timeout":codeOf(e);delete base.point;return report();}
  if(h.monitorRequired&&base.sourceStatus.monitor==="complete"){
    try{
      signal.throwIfAborted();const entry=cfTasks[cfId];
      const opts=entry.config.parse({monitor:h.monitor.binding.monitor,window:{start:h.openedAt,end:h.scope.end},
        observations:{monitor:h.monitor.binding.monitor,coverage:h.monitor.coverage,interruptions:h.monitor.interruptions,
          interruptionsComplete:h.monitor.interruptionsComplete}});
      const answer=entry.answer.parse(await entry.collect(opts,{now:clock()}));
      base.monitor=projectMonitor(h,answer);
      evidence.push({diagnosticId:cfId,sourceSha256:digest({opts,answer}),account:h.monitor.binding.account,kind:"local_monitor_ledger"});
    }catch(e){base.sourceStatus.monitor=signal.aborted?"timeout":codeOf(e);}
  }
  if(h.handoff){
    try{
      signal.throwIfAborted();const entry=pdTasks[handoffId],v=h.handoff;
      if(v.binding.incidentId!==h.incidentId||v.binding.shiftId!==v.shift.id||v.shift.cutoff!==h.scope.end||handoffMetrics({...base,handoff:v}).handoff==="unknown")throw Error("unverified binding or handoff");
      const opts=entry.config.parse({shift:v.shift.id,start:v.shift.start,end:v.shift.end,deadlineMinutes:v.deadlineMinutes,
        log:{shift:v.shift.id,cutoff:v.shift.cutoff,coverage:v.coverage,events:v.events.map(({transfer,type,at})=>({transfer,type,at}))}});
      const answer=entry.answer.parse(await entry.collect(opts,{now:clock()}));
      const hit=answer.transfers.find(t=>t.transfer===v.binding.transfer);
      const computed=handoffMetrics({...base,handoff:v});
      if(!hit||hit.state!==computed.handoff)throw Error("unverified handoff");
      base.handoff=v;
      evidence.push({diagnosticId:handoffId,sourceSha256:digest({opts,answer}),kind:"local_handoff_ledger"});
    }catch{missing.push({source:"handoff",reason:"unverified_optional_evidence"});}
  }
  if(signal.aborted){base.sourceStatus.pd="timeout";delete base.point;}
  return report();
}

// Host-only opt-in launcher: expose the exact configuration schema and a
// credential-free semantic preview. Never return the private source plan.
export const hostConfigSchema=config;
export function inspectHostConfig(raw,now){
 const p=prepare(raw,now);
 if(!p)throw Error("invalid_config");
 const reason=p.domainError?.reason??(p.domainError===true?"invalid_evidence":p.historyFailure?"required_source_"+p.historyFailure:null)??(p.h.historyStatus!=="complete"?"required_source_"+p.h.historyStatus:!p.h.servicesComplete?"membership_incomplete":p.h.monitorRequired&&p.h.monitorStatus!=="complete"?"required_monitor_unavailable":null);
 return {status:reason?"evidence_incomplete":"configuration_valid",reason:reason??null};
}
