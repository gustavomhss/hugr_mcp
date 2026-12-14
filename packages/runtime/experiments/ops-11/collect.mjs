// Host-only experimental adapter for OPS-11. It is not registered by the CLI,
// investigations registry, package builder or a public MCP tool.
import { z } from "zod";
import { collectBatch, preflight } from "../../providers/session.mjs";
import { analyzeFrontier, validCore, validBinding } from "./analyze.mjs";

const label = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,23}$/);
const epoch = z.int().min(0).max(253402300799);
const window = z.strictObject({ start: epoch, end: epoch }).refine(v => v.start < v.end);
const unique = v => new Set(v).size === v.length;
const labels = (min,max) => z.array(label).min(min).max(max).refine(unique);
const operation = label.refine(v => v === v.toLowerCase());
const errorCode = z.string().regex(/^[A-Za-z0-9_-]{1,16}$/);
const scope = z.strictObject({
  tenant: label, environment: label, service: label, policyId: label,
  start: epoch, end: epoch, authorizedAccounts: labels(1,8), authorizedTechnicalServices: labels(1,12),
}).refine(x => x.start < x.end);
const log = z.strictObject({
  service: label, account: label, logGroupAlias: label,
  logGroupName: z.string().regex(/^[.\-_/#A-Za-z0-9]{1,512}$/),
  connection: z.strictObject({
    accountId: z.string().regex(/^\d{12}$/),
    region: z.string().regex(/^(us|eu|ap|af|il|mx|ca|me|sa)-(north|south|east|west|central|northeast|northwest|southeast|southwest)-[1-9]$/),
  }),
  operations: z.array(operation).min(1).max(40).refine(unique),
  codes: z.array(errorCode).min(1).max(40).refine(unique),
  emissionAttested: z.boolean(),
});
const schema = z.strictObject({
  version: z.literal(1), scope, window,
  signature: z.strictObject({operation,code:errorCode}),
  policy: z.strictObject({maxGraphAgeSeconds:z.int().min(1).max(3600),minAfter:z.int().min(1).max(40)}),
  origins: labels(1,4), checkServices: labels(1,12),
  topology: z.strictObject({
    account:label, region:z.enum(["us","eu"]),
    services:z.array(z.strictObject({service:label,id:z.string().regex(/^[A-Za-z0-9_-]{1,40}$/)})).min(1).max(12),
  }),
  logBindings:z.array(log).max(12),
});
const graphId="pagerduty/service_topology_snapshot";
const logsId="aws-cloudwatch/log_error_investigation";
const safeCodes=new Set(["access_denied","rate_limited","timeout","scope_mismatch","invalid_observation",
  "invalid_response","upstream_failed","read_limit","response_too_large","not_configured","not_found","evidence_stale","invalid_config"]);
const codeOf=e=>safeCodes.has(e?.code)?e.code:"invalid_observation";
const invalid=(reason="invalid_config")=>({
  version:1,candidate:"OPS-11",state:"invalid",reason,action:null,metrics:{},witnesses:[],gaps:[],
  causality:"not_established",limitations:["Invalid host configuration; no provider reads were started."],
});
const digest=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const same=(a,b)=>a.length===b.length&&a.every(v=>b.includes(v));

function normalizeBinding(b){
  return {service:b.service,account:b.account,logGroupAlias:b.logGroupAlias,mode:"explicit",
    operations:b.operations,codes:b.codes,normalization:"operation_code_v1",emissionAttested:b.emissionAttested};
}
function plan(raw,now){
  const parsed=schema.safeParse(raw);
  if(!parsed.success)return null;
  const h=parsed.data, width=h.window.end-h.window.start, allowed=h.scope.authorizedTechnicalServices;
  const services=h.topology.services.map(s=>s.service);
  if(!h.scope.authorizedAccounts.includes(h.topology.account)||!unique(services)||
    !unique(h.topology.services.map(s=>s.id))||!same(services,allowed)||
    !h.origins.every(s=>h.checkServices.includes(s))||
    !h.checkServices.every(s=>allowed.includes(s))||!unique(h.logBindings.map(b=>b.service))||
    !unique(h.logBindings.map(b=>b.logGroupAlias))||
    !unique(h.logBindings.map(b=>b.connection.accountId+"/"+b.connection.region+"/"+b.logGroupName))||
    h.logBindings.some(b=>!allowed.includes(b.service)||!h.scope.authorizedAccounts.includes(b.account)||
      !b.operations.includes(h.signature.operation)||!b.codes.includes(h.signature.code))||
    !h.checkServices.every(s=>h.logBindings.some(b=>b.service===s&&b.emissionAttested))||
    new Set(h.logBindings.map(b=>b.connection.accountId)).size!==1||
    new Set(h.logBindings.map(b=>b.account)).size!==1||
    h.window.start-width<h.scope.start||width>43200||now<h.scope.end) return null;
  const logBindings=h.logBindings.map(normalizeBinding);
  const base={scope:h.scope,asOf:now,policy:h.policy,window:h.window,signature:h.signature,origins:h.origins,
    logBindings,sourceStatus:{topology:"complete",originChecks:"complete"},checks:[]};
  if(!validCore(base)||!logBindings.every(validBinding))return null;
  const pd={id:graphId,connection:{region:h.topology.region},options:{
    services:h.topology.services.map(s=>s.id),
    focus:h.origins.map(s=>h.topology.services.find(x=>x.service===s).id)}};
  const reads=h.checkServices.map(service=>{
    const b=h.logBindings.find(x=>x.service===service);
    return {service,account:b.account,source:{id:logsId,connection:b.connection,options:{
      scopeAlias:b.account,service,logGroupName:b.logGroupName,changeAt:h.window.start,
      secondsPerWindow:width,operations:b.operations,codes:b.codes}}};
  });
  // Mandatory origin reads precede optional, explicitly selected previous checks.
  reads.sort((a,b)=>Number(!h.origins.includes(a.service))-Number(!h.origins.includes(b.service))||
    (a.service<b.service?-1:a.service>b.service?1:0));
  return {h,base,pd,reads};
}

function selection(source){return {version:1,bindScope:true,sources:[source]};}
async function read(source,deps,clock,signal){
  signal.throwIfAborted();
  const startedAt=clock();
  const {registry}=await collectBatch(selection(source),{...deps,signal,maxWorkers:1});
  signal.throwIfAborted();
  const tools=[...registry.values()];
  if(tools.length!==1||tools[0].id!==source.id)throw Error("unexpected diagnostic");
  const tool=tools[0];
  const result=await tool.invoke({},signal);
  if(result.isError)throw Error("analysis failed");
  const f=result.structuredContent?.findings;
  const finishedAt=clock();
  if(!f||!digest(f.sourceSha256)||!tool.snapshot||tool.snapshot.startedAt<startedAt||
     tool.snapshot.startedAt>finishedAt||finishedAt<startedAt)throw Error("invalid observation");
  return {answer:f.answer,query:f.query,digest:f.sourceSha256,startedAt:tool.snapshot.startedAt,finishedAt};
}

function graphProjection(h,r){
  const map=new Map(h.topology.services.map(s=>[s.id,s.service]));
  const rows=r.answer?.graph;
  if(!Array.isArray(rows)||rows.length!==map.size||!unique(rows.map(s=>s.service))||
     rows.some(s=>!map.has(s.service)||s.dependsOn.some(id=>!map.has(id))))throw Object.assign(Error("scope mismatch"),{code:"scope_mismatch"});
  const ones=new Set((r.answer.oneSidedEdges??[]).map(e=>e.dependent+"/"+e.supporting));
  const edges=rows.flatMap(row=>row.dependsOn.map(id=>({from:map.get(row.service),to:map.get(id),
    bilateral:!ones.has(row.service+"/"+id)}))).sort((a,b)=>a.from<b.from?-1:a.from>b.from?1:a.to<b.to?-1:a.to>b.to?1:0)
    .map((e,i)=>({id:"edge"+(i+1),...e}));
  const outsideSelection=rows.reduce((n,s)=>n+s.outsideSelection,0);
  return {account:h.topology.account,nodes:[...map.values()].sort(),edges,outsideSelection,
    complete:outsideSelection===0&&ones.size===0,observedAt:r.startedAt,
    collectionStartedAt:r.startedAt,collectionFinishedAt:r.finishedAt};
}
function checkProjection(h,b,r){
  if(r.query?.service!==b.service||r.query?.changeAt!==h.window.start)throw Object.assign(Error("scope mismatch"),{code:"scope_mismatch"});
  const a=r.answer,width=h.window.end-h.window.start;
  if(!a||a.normalization!=="operation_code_v1"||a.secondsPerWindow!==width||
    a.status==="outside_export"||a.status==="service_mismatch")throw Object.assign(Error("window mismatch"),{code:"scope_mismatch"});
  const complete=a.status==="complete"&&a.beforeComplete&&a.afterComplete&&
    !a.conflicts.length&&!a.unresolved.length;
  const matches=a.groups.filter(g=>g.operation===h.signature.operation&&g.code===h.signature.code);
  if(matches.length>1)throw Error("ambiguous signature");
  if(!complete)return null; // No invented zero for a failed or partial observation.
  const before=matches[0]?.before??0,after=matches[0]?.after??0;
  return {id:"log-"+b.service,service:b.service,account:b.account,window:h.window,signature:h.signature,
    before,after,state:after>=h.policy.minAfter?"match":"no_match",complete:true,emissionAttested:true,
    normalization:"operation_code_v1",identityMode:"explicit"};
}

// The caller is the trusted host, never an MCP client. No automatic frontier
// collection, query override, source registration or network transport is added.
export async function collectFrontier(raw,dependencies={}){
  const clock=()=>Math.floor((dependencies.clock??Date.now)()/1000);
  const p=plan(raw,clock());
  if(!p)return invalid();
  const {h,base,pd,reads}=p;
  const limit=AbortSignal.timeout(180000);
  const signal=dependencies.signal?AbortSignal.any([dependencies.signal,limit]):limit;
  const evidence=[],missing=[];
  const report=()=>{
    base.asOf=clock();
    const decision=analyzeFrontier(base);
    const next=decision.state==="supported"&&decision.action==="inspect_next"?{
      service:decision.metrics.next,window:h.window,signature:h.signature,mode:"human_review_only"
    }:null;
    const result={...decision,scope:{tenant:h.scope.tenant,service:h.scope.service,environment:h.scope.environment,
      policyId:h.scope.policyId,window:h.window,asOf:base.asOf},evidence,missing,nextCheck:next,
      accountIdentity:{pagerduty:"host_attested",aws:"verified_by_existing_sts_when_collected"}};
    if(Buffer.byteLength(JSON.stringify(result))>20000)
      return {...invalid("report_size_limit"),state:"inconclusive",action:"verify_required_source",
        limitations:["Report exceeds the fixed evidence budget; no ranking is released."]};
    return result;
  };
  // All config and credentials are checked without provider reads before any
  // collection. The same reviewed engine validates each source and its limits.
  const skipped=new Set();
  for(const item of [{source:pd},...reads]){
    try{signal.throwIfAborted();await preflight(selection(item.source),dependencies);}
    catch(e){
      const reason=signal.aborted?"timeout":codeOf(e);
      if(item.source.id===graphId||h.origins.includes(item.service)||signal.aborted){
        base.sourceStatus[item.source.id===graphId?"topology":"originChecks"]=reason;
        return report();
      }
      skipped.add(item.service);
      missing.push({service:item.service,reason});
    }
  }
  try{
    const r=await read(pd,dependencies,clock,signal);
    base.graph=graphProjection(h,r);
    evidence.push({diagnosticId:graphId,sourceSha256:r.digest,account:h.topology.account,
      startedAt:r.startedAt,finishedAt:r.finishedAt,kind:"observed_graph"});
  }catch(e){base.sourceStatus.topology=signal.aborted?"timeout":codeOf(e);return report();}
  for(const b of reads){
    if(skipped.has(b.service))continue;
    const mandatory=h.origins.includes(b.service);
    try{
      const r=await read(b.source,dependencies,clock,signal);
      const c=checkProjection(h,b,r);
      evidence.push({diagnosticId:logsId,service:b.service,account:b.account,sourceSha256:r.digest,
        startedAt:r.startedAt,finishedAt:r.finishedAt,kind:c?"verified_signature_window":"partial_signature_window"});
      if(c)base.checks.push(c);
      else{
        missing.push({service:b.service,reason:"partial_signature_window"});
        if(mandatory){base.sourceStatus.originChecks="partial";return report();}
      }
    }catch(e){
      const reason=signal.aborted?"timeout":codeOf(e);
      missing.push({service:b.service,reason});
      if(mandatory){base.sourceStatus.originChecks=reason;return report();}
    }
    if(signal.aborted){base.sourceStatus.originChecks="timeout";return report();}
  }
  return report();
}

// Host-only opt-in launcher: expose the exact configuration schema and a
// credential-free semantic preview. Never return the private source plan.
export const hostConfigSchema=schema;
export function inspectHostConfig(raw,now){
 const p=plan(raw,now);
 if(!p)throw Error("invalid_config");
 const reason=p.domainError?.reason??(p.domainError===true?"invalid_evidence":p.historyFailure?"required_source_"+p.historyFailure:null);
 return {status:reason?"evidence_incomplete":"configuration_valid",reason:reason??null};
}
