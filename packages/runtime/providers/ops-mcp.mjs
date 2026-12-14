// Host-bound opt-in OPS lane. No public stable registry or additional MCP server.
import { z } from "zod";
import { createHash } from "node:crypto";
import { defineObservationTool } from "../src/observation-tool.ts";
import { errorResult } from "../src/registry.ts";
import catalog from "../../../catalog/ops-intelligence.json" with { type:"json" };
import demos from "../examples/ops-intelligence.json" with { type:"json" };
import { analyzeClosure } from "../experiments/ops-01/analyze.mjs";
import { collectClosure, hostConfigSchema as c01, inspectHostConfig as p01 } from "../experiments/ops-01/collect.mjs";
import { analyzeCadence } from "../experiments/ops-04/analyze.mjs";
import { collectCadence, hostConfigSchema as c04, inspectHostConfig as p04 } from "../experiments/ops-04/collect.mjs";
import { analyzeHandoff } from "../experiments/ops-10/analyze.mjs";
import { collectHandoff, hostConfigSchema as c10, inspectHostConfig as p10 } from "../experiments/ops-10/collect.mjs";
import { analyzeFrontier } from "../experiments/ops-11/analyze.mjs";
import { collectFrontier, hostConfigSchema as c11, inspectHostConfig as p11 } from "../experiments/ops-11/collect.mjs";
import { analyzeRecurrence } from "../experiments/ops-12/analyze.mjs";
import { collectRecurrence, hostConfigSchema as c12, inspectHostConfig as p12 } from "../experiments/ops-12/collect.mjs";

const obj=z.strictObject;
const alias=z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$/);
const name=z.string().regex(/^[A-Za-z0-9_:/.-]{1,128}$/);
const text=z.string().min(1).max(512);
const digest=z.string().regex(/^[a-f0-9]{64}$/);
const count=z.int().nonnegative(), stamp=count.max(4102444799), number=count.nullable();
const list=(max=48)=>z.array(name).max(max);
const bool=z.boolean();
const opt=x=>x.optional();
const interval=obj({start:stamp,end:stamp});
const signature=obj({operation:alias,code:name});
const selectedRule=obj({rule:alias,channel:alias,stage:z.int().min(0).max(99),version:alias});
const scope=obj({tenant:alias,service:alias,environment:alias,policyId:alias,start:stamp,end:stamp,
 incidentId:opt(alias),shiftId:opt(alias)});
const definitions={
 "OPS-01":{schema:c01,inspect:p01,analyze:analyzeClosure,collect:collectClosure},
 "OPS-04":{schema:c04,inspect:p04,analyze:analyzeCadence,collect:collectCadence},
 "OPS-10":{schema:c10,inspect:p10,analyze:analyzeHandoff,collect:collectHandoff},
 "OPS-11":{schema:c11,inspect:p11,analyze:analyzeFrontier,collect:collectFrontier},
 "OPS-12":{schema:c12,inspect:p12,analyze:analyzeRecurrence,collect:collectRecurrence},
};
const byId=new Map(catalog.queries.map(q=>[q.candidate,q]));
if(byId.size!==5||Object.keys(definitions).some(k=>!byId.has(k))||new Set(catalog.queries.map(q=>q.name)).size!==5)
 throw Error("invalid OPS catalog");
const wrapper=(candidate,config)=>obj({version:z.literal(1),candidate:z.literal(candidate),config});
export const opsPlanSchema=z.discriminatedUnion("candidate",[
 wrapper("OPS-01",c01),wrapper("OPS-04",c04),wrapper("OPS-10",c10),wrapper("OPS-11",c11),wrapper("OPS-12",c12)
]);
export function opsCatalog(){return structuredClone(catalog);}
const sha=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
function publicScope(raw){
 const s=raw.scope;
 return scope.parse({tenant:s.tenant,service:s.service,environment:s.environment,policyId:s.policyId,start:s.start,end:s.end,
  ...(raw.incidentId&&{incidentId:raw.incidentId}),...(raw.shiftId&&{shiftId:raw.shiftId})});
}
function prepare(raw,now){
 const parsed=opsPlanSchema.safeParse(raw);
 if(!parsed.success)throw Error("invalid_config");
 const p=parsed.data,definition=definitions[p.candidate],question=byId.get(p.candidate);
 return {p,definition,question,preview:definition.inspect(p.config,now)};
}
export function opsPlan(raw,{clock=Date.now}={}){
 const {p,question,preview}=prepare(raw,Math.floor(clock()/1000));
 const c=p.config;
 const sources=p.candidate==="OPS-01"?[{id:"pagerduty/incident_health_snapshot",mode:"hybrid",count:1},
  ...(c.monitorRequired?[{id:"cloudflare/incident_triage",mode:"local",count:1}]:[]),
  ...(c.handoff?[{id:"pagerduty/escalation_resolver",mode:"local",count:1}]:[])]:
 p.candidate==="OPS-04"?[{id:"sentry/alert_noise_audit",mode:"collector",count:1},{id:"pagerduty/alert_grouping_diagnosis",mode:"collector",count:1}]:
 p.candidate==="OPS-10"?[{id:"pagerduty/escalation_resolver",mode:"local",count:1},{id:"pagerduty/status_post_ready",mode:"hybrid",count:1},
  ...((c.deliveryRequired??[]).length?[{id:"cloudflare/sre_alert_investigation",mode:"hybrid",count:1}]:[])]:
 p.candidate==="OPS-11"?[{id:"pagerduty/service_topology_snapshot",mode:"collector",count:1},
  {id:"aws-cloudwatch/log_error_investigation",mode:"collector",count:c.checkServices.length}]:
 [{id:"pagerduty/incident_health_snapshot",mode:"hybrid",count:1},
  {id:"aws-cloudwatch/log_error_investigation",mode:"collector",countUpperBound:Math.min(6,c.episodes.length)}];
 return {version:1,candidate:p.candidate,name:question.name,scope:publicScope(c),...preview,
  providerAccess:"not_checked",collection:sources,prerequisites:question.prerequisites,
  execution:"read_only_host_bound",published:false,liveAccountAcceptance:"NOT_RUN"};
}

const evidence=obj({diagnosticId:name,account:opt(alias),sourceSha256:digest,kind:name,startedAt:opt(stamp),finishedAt:opt(stamp),
 observedAt:opt(stamp),cutoff:opt(stamp),historySha256:opt(digest),ledgerSha256:opt(digest),identityProjectionSha256:opt(digest),
 reviewLedgerSha256:opt(digest),service:opt(alias),episode:opt(name),
 window:opt(interval.extend({changeAt:stamp})),currentPointUsed:opt(z.literal(false))});
const gate=obj({gate:name,suffixSeconds:number,observedOperationalSince:stamp.nullable(),terminalState:z.enum(["operational","impacted","unknown"]),
 priorImpact:bool,knownImpact:bool,witnessIds:list(257),blocker:obj({start:stamp,end:stamp,state:name,reason:name.nullable(),refs:list(257)}).nullable()});
const point=obj({kind:z.literal("business_service"),account:alias,incidentId:alias,observedAt:stamp,collectionFinishedAt:opt(stamp),
 count:count.max(8),serviceIds:list(8),rows:z.array(obj({service:alias,state:z.enum(["impacted","not_impacted"])})).max(8),coverage:z.enum(["complete","partial"])});
const frontierWitness=obj({origin:alias,path:list(12),edgeIds:list(11),checkId:name,verifiedCheckIds:list(12)});
const cadenceWitness=obj({incident:alias,groupState:z.enum(["mixed","homogeneous"]),previous:name,later:name,
 elapsedSeconds:count,elapsedNanos:count.max(999999999),thresholdSeconds:count,policyVersion:alias,groupingRevision:alias,parentageAt:stamp});
const groupSummary=obj({incident:alias,state:z.enum(["mixed","homogeneous"]),sendCount:count,earlySendCount:count,parentageAt:stamp});
const obligation=obj({kind:z.enum(["transfer","publication"]),id:name,key:name,due:stamp,state:name,requestedAt:opt(stamp),
 acknowledgedAt:opt(stamp.nullable()),commitment:opt(alias),channel:opt(alias),firstObservedPublicationAt:opt(stamp.nullable()),
 publicationObserved:opt(bool),lateSeconds:number,witnessIds:list(2)});
const confirmed=obj({key:name,trigger:alias,attempt:alias,receipt:alias,destination:alias,observedReceiptAt:stamp,witnessIds:list(3),state:z.literal("received")});
const episode=obj({id:name,start:stamp,end:stamp,sourceIds:list(32)});
const hit=obj({episode:name,start:stamp,end:stamp,before:count,after:count,delta:z.int(),pairId:name,observationId:name});
const ranked=obj({signature:name,episodes:count,associatedImpactSeconds:count,latestEpisodeStart:stamp,hits:z.array(hit).max(6)});
const metricShape={
 provenSuffixSeconds:opt(number),requiredSeconds:opt(count),reportedCurrentImpactCount:opt(count),handoff:opt(name),
 handoffAgeSeconds:opt(count),ackElapsedSeconds:opt(count),lateSeconds:opt(count),handoffWitnessIds:opt(list(2)),
 overdueBySeconds:opt(count),confirmedBlocker:opt(bool),conditionalReviewAt:opt(stamp.nullable()),missingPriorImpact:opt(list(8)),shortfallSeconds:opt(count),
 earlySendCount:opt(count),eligibleHomogeneousGroups:opt(count),homogeneousGroupsWithEarly:opt(count),mixedGroupsWithEarly:opt(count),
 earlyGroupShare:opt(z.number().min(0).max(1).nullable()),selectedSendCount:opt(count),eligibleGroupCount:opt(count),omittedWitnesses:opt(count),
 publicationObserved:opt(bool),openDueCount:opt(count),overdueCount:opt(count),upcomingWithinShiftCount:opt(count),lateCompletedCount:opt(count),
 confirmedDeliveryCount:opt(count),beyondShiftCount:opt(count),unusedPublicationRecords:opt(count),unknownDueCount:opt(count),first:opt(name),firstKey:opt(name),firstKind:opt(name),
 next:opt(name.nullable()),distinctOrigins:opt(count),rank:opt(list(12)),candidateCounts:opt(z.array(obj({service:alias,distinctOrigins:count})).max(12)),
 observedOrigins:opt(count),topologicalCandidate:opt(name),
 selectedEpisodeCount:opt(count),completePairCount:opt(count),omittedCandidates:opt(count),signature:opt(name),episodes:opt(count),associatedImpactSeconds:opt(count)
};
const common={version:z.literal(1),candidate:z.enum(Object.keys(definitions)),scope,asOf:stamp,evaluatedAt:stamp,
 state:z.enum(["supported","inconclusive","invalid"]),reason:name,action:name.nullable(),metrics:obj(metricShape),
 gaps:list(257),limitations:z.array(text).max(12),evidence:z.array(evidence).max(13),missing:opt(z.array(obj({
   source:opt(name),service:opt(alias),episode:opt(name),reason:name})).max(48)),
 causality:z.literal("not_established"),operationalActionExecuted:z.literal(false),synthetic:bool,
 syntheticFixtureSha256:opt(digest),validUntil:opt(stamp),
 accountIdentity:opt(z.union([name,obj({pagerduty:name,aws:name})]))
};
const shapes={
 "OPS-01":obj({...common,candidate:z.literal("OPS-01"),gates:z.array(gate).max(9),point:opt(point.nullable())}),
 "OPS-04":obj({...common,candidate:z.literal("OPS-04"),witnesses:z.array(cadenceWitness).max(12),groups:z.array(groupSummary).max(26),ruleKey:selectedRule,groupingRevision:alias}),
 "OPS-10":obj({...common,candidate:z.literal("OPS-10"),obligations:z.array(obligation).max(41),confirmedDeliveries:z.array(confirmed).max(32),nextShiftAt:stamp}),
 "OPS-11":obj({...common,candidate:z.literal("OPS-11"),witnesses:z.array(frontierWitness).max(4),nextCheck:opt(obj({service:alias,window:interval,signature,mode:z.literal("human_review_only")}).nullable()),window:interval}),
 "OPS-12":obj({...common,candidate:z.literal("OPS-12"),episodes:z.array(episode).max(6),ranked:z.array(ranked).max(5)})
};
// Only typed, normalized results produced by these five analyzers are
// served. Do not expose provider configuration, raw data, or arbitrary JSON.
function publish(raw,config,{synthetic=false,fixtureSha256,clock=Date.now}={}){
 const candidate=raw.candidate;
 if(!shapes[candidate]||raw.state==="invalid")throw Error("invalid_config");
 const evaluatedAt=raw.evaluatedAt??(synthetic?config.asOf:Math.floor(clock()/1000));
 const asOf=raw.asOf??config.asOf??config.scope.end;
 let validUntil=Math.min(4102444799,evaluatedAt+120);
 if(!synthetic&&raw.state==="supported"&&candidate==="OPS-01")
  validUntil=Math.min(validUntil,asOf+config.policy.maxSnapshotAgeSeconds+1);
 if(!synthetic&&raw.state==="supported"&&candidate==="OPS-11"){
   const graph=raw.evidence?.find(e=>e.diagnosticId==="pagerduty/service_topology_snapshot");
   if(graph?.startedAt!==undefined)validUntil=Math.min(validUntil,graph.startedAt+config.policy.maxGraphAgeSeconds+1);
 }
 const v={...raw,scope:publicScope(config),asOf,evaluatedAt,evidence:raw.evidence??[],
   operationalActionExecuted:false,synthetic,...(synthetic?{syntheticFixtureSha256:fixtureSha256}:{validUntil})};
 if(candidate==="OPS-11")v.window=config.window;
 if(candidate==="OPS-04"){v.ruleKey=config.ruleKey;v.groupingRevision=config.groupingRevision??config.grouping.revision;}
 if(candidate==="OPS-10")v.nextShiftAt=config.nextShiftAt;
 const report=shapes[candidate].parse(v);
 // Include overhead of the actual observation envelope in the size check.
 if(Buffer.byteLength(JSON.stringify({protocol:"hugr/observation/1",tool:byId.get(candidate).name,findings:report}))>20000)
  throw Error("report_size_limit");
 return report;
}
export function namedOpsDemo(id){
 const row=byId.get(id),fixture=demos.cases.find(c=>c.candidate===id&&c.scenario===row?.demo);
 if(!row||!fixture||demos.synthetic!==true)throw Error("unknown synthetic demo");
 const input=fixture.input;
 return publish(definitions[id].analyze(input),input,{synthetic:true,fixtureSha256:sha(input)});
}
export async function collectOps(raw,dependencies={}){
 const {p,definition}=prepare(raw,Math.floor((dependencies.clock??Date.now)()/1000));
 const report=await definition.collect(p.config,dependencies);
 if(report.candidate!==p.candidate)throw Error("candidate mismatch");
 return publish(report,p.config,{clock:dependencies.clock??Date.now});
}
export function opsRegistry(raw,{clock=Date.now}={}){
 const c=byId.get(raw.candidate);
 if(!c)throw Error("unknown candidate");
 const report=shapes[c.candidate].parse(raw);
 const tool=defineObservationTool({
  id:c.id,name:c.name,description:(report.synthetic?"Synthetic demo; not production evidence. ":"")+c.question+
   " Host-bound read-only evidence snapshot. Never executes an operational action.",
  input:obj({}),findings:shapes[c.candidate],async run(){return report;}
 });
 return new Map([[c.name,{...tool,descriptor:{...tool.descriptor,annotations:{...tool.descriptor.annotations,openWorldHint:false}},
  async invoke(args,signal){
   const now=Math.floor(clock()/1000);
   if(!report.synthetic&&(now<report.evaluatedAt||now>=report.validUntil))return errorResult("snapshot_expired");
   return tool.invoke(args,signal);
  }
 }]]);
}
