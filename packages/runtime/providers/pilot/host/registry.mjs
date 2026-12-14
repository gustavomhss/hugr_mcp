import { z } from 'zod';
import { defineObservationTool } from '../../../src/observation-tool.ts';
import { compositionFindings } from '../../composition/index.mjs';
import { demandSelection, planner } from '../../composition/planner.mjs';
import { checkoutSources, checkoutConfig, checkoutCollector } from './checkout.mjs';
import { correlationContract, entities, relation, sourcesFor, mappedEntities, evidenceEntity } from '../catalog/relations.mjs';
import { mappedSchemas } from '../evidence/mapped.mjs';
import { historyConfig, historyCollector } from './history.mjs';
import { bindPilot } from './index.mjs';
import { LIMITS, validateEvidence } from '../evidence/index.mjs';

const object = z.strictObject, count = z.int().nonnegative(), text = z.string().max(512);
const nullable = count.nullable(), amount = z.number().nullable();
const route = object({ route:text, candidateOrders:count, candidateFailed:count,
  baselineOrders:count, baselineFailed:count, excessOrders:amount });
const metrics = object({
  failedOnly:nullable, recovered:nullable, unresolved:nullable, atRiskMinor:nullable,
  candidateFailed:nullable, baselineFailed:nullable, excessOrders:amount,
  currency:text, observedFailedOnly:count, observedRecovered:count, observedUnresolved:count,
  observedAtRiskMinor:nullable, unresolvedRemainingMinor:nullable, observedOrders:count,
  classifiedOrders:count, candidateOrders:nullable, baselineOrders:nullable,
  scope:object({service:text,environment:text,start:count,end:count,cutoff:count,baseline:text,candidate:text}),
  coverage:object({declared:object({orders:z.boolean(),attempts:z.boolean(),requests:z.boolean()}),
    financialComplete:z.boolean(),linkComplete:z.boolean()}),
  counters:z.record(z.string(),count),
  routes:object({count,matched:count,unmatched:count,omitted:count,leading:text.nullable(),rows:z.array(route).max(12)}),
  issuer:object({issuer:text,orders:count,failed:count,otherOrders:count,otherFailed:count,excessOrders:amount}).nullable(),
  issuerPopulation:count,issuerGroups:count,
});
const summary = object({
  status:z.enum(['observed','partial','inconclusive']), action:text, decision:text, metrics,
  against:z.array(text), gaps:z.array(text), refs:z.array(text).max(12),
});
function matchSchema(by) {
  const {events,outcome,groupBy} = relation(by);
  const step = z.union(Object.entries(events).map(([from,{field,values}])=>
    object({from:z.literal(from),[field]:z.enum(values),withinSeconds:count.optional()})));
  return object({by:z.literal(by),sequence:z.array(step).min(2).max(4),
    outcome:z.enum(outcome),groupBy:z.enum(groupBy)});
}
function mappedSummary(by) {
  const {mapping:{population,selected,matched}}=relation(by);
  return object({
    status:z.enum(['observed','inconclusive']),scope:mappedSchemas(by).scope,match:matchSchema(by),
    [selected]:count,[matched]:nullable,gaps:z.array(text),omittedGroups:count,
    groups:z.array(object({key:text,[population]:count})).max(12),limits:text,
  });
}
const correlated = object({
  status:summary.shape.status,scope:metrics.shape.scope,currency:text,coverage:metrics.shape.coverage,
  counters:metrics.shape.counters,gaps:z.array(text),observedOrders:count,matchedOrders:nullable,orderValueMinor:nullable,
  match:matchSchema('order'),
  groups:z.array(object({key:text,orders:count,orderValueMinor:nullable})).max(12),omittedGroups:count,limits:text,
});
const cursor = z.string().regex(/^[A-Za-z0-9_-]{48}$/);
function tool(name, description, input, findings, run) {
  return [name,defineObservationTool({id:'pilot/'+name,name,description,input,findings,run})];
}
const savedName = 'smart_query_saved';

const receipt = object({providerReads:count,byProvider:object({stripe:count,sentry:count}),orders:count,attempts:count,requests:count,
  evidenceSha256:z.string().regex(/^[a-f0-9]{64}$/)});

function mappedReceipt(by) {
  const {events,mapping:{population,providers}}=relation(by);
  const counts=names=>Object.fromEntries(names.map(k=>[k,count]));
  return object({providerReads:count,byProvider:object(counts(providers)),
    [population]:count,...counts(Object.keys(events)),evidenceSha256:receipt.shape.evidenceSha256});
}

function reportRegistry(host,saved,collect) {
  const correlate = saved.intent.operation === "correlate";
  const entity = saved.intent.by ?? 'order';
  const mapped = mappedEntities.includes(entity);
  const schema = mapped ? mappedSummary(entity) : correlate ? correlated : summary;
  let report, collection, expires, started = false;
  const lifetime = new AbortController();
  const close = () => { lifetime.abort(); report?.close?.(); };
  function attach(snapshot) {
    report = snapshot;
    expires = report.expiresAt ?? Date.now() + LIMITS.ttlMs;
  }
  if (!collect) attach(host.open(saved));
  const tools = new Map([tool(savedName,collect ?
    'Collect one linked snapshot on first use. Further calls reuse the same report until expiry.' :
    'Review the selected snapshot, coverage and decision.',
    object({}),collect ? schema.extend({collection:mapped?mappedReceipt(entity):receipt}) : schema, async (_,signal) => {
      if (!report && !started && !lifetime.signal.aborted) {
        started = true;
        const active = AbortSignal.any([signal,lifetime.signal]);
        const batch = await collect(active);
        active.throwIfAborted();
        attach(bindPilot({selected:sourcesFor(entity),evidence:batch.evidence,entity}).open(saved));
        collection = batch.collection;
      }
      if (!report) throw Error('report_unavailable');
      if (lifetime.signal.aborted || Date.now() >= expires || Date.now() < expires - LIMITS.ttlMs) {
        close();
        throw Error('report_expired');
      }
      return collection ? {...report.summary,collection} : report.summary;
    })]);
  if (saved.intent.output.view === 'rows') {
    const types = {...(mapped ? mappedSchemas(entity).fields : {ref:text,amountMinor:count,currency:text,revision:text,route:text}),
      trace:z.array(object({ref:text,at:count})).min(2).max(4)};
    const {fields,limit} = saved.intent.output;
    const row = object(Object.fromEntries(fields.map(k=>[k,types[k]])));
    tools.set(...tool('smart_query_page','Read matching entities from this snapshot. Omit cursor for the first page.',
      object({cursor:cursor.optional()}),object({rows:z.array(row).max(limit),next:cursor.nullable(),
        returned:count,total:nullable,complete:z.boolean()}),async args=>{
        if (!report) throw Error('summary_required');
        return report.page(args.cursor);
      }));
  }
  return { tools, close };
}

// Host input is private. A client invoking a reviewed declaration cannot edit
// the requested fields, provider selection, predicates or read allowance.
function bindSelection(raw) {
  const entity=mappedEntities.find(by=>Object.hasOwn(raw,by+'History'));
  if (entity) {
    const config=historyConfig(entity,raw);
    const host=bindPilot({selected:sourcesFor(entity),deferred:true,entity});
    return {linked:true,deferred:historyCollector.bind(null,entity),host,config};
  }
  if (Object.hasOwn(raw,'checkout')) {
    const config = checkoutConfig(raw);
    const host = bindPilot({selected:checkoutSources,deferred:true});
    return {linked:true,deferred:checkoutCollector,host,config};
  }
  const snapshot=evidenceEntity(raw.evidence);
  if (mappedEntities.includes(snapshot)) {
    const config=object({selected:z.array(z.string()).min(1).max(38),evidence:mappedSchemas(snapshot).evidence}).parse(raw);
    return {linked:true,host:bindPilot(config),config};
  }
  const linked = Object.hasOwn(raw,'evidence');
  const config = linked ? object({
    selected:z.array(z.string()).min(1).max(38), evidence:object({
      scope:z.unknown(), orders:z.array(z.unknown()).max(LIMITS.orders).optional(),
      attempts:z.array(z.unknown()).max(LIMITS.attempts).optional(),
      requests:z.array(z.unknown()).max(LIMITS.requests).optional(),
    }),
  }).parse(raw) : demandSelection(raw);
  const selected = linked ? config.selected : config.sources.map(s=>s.id);
  const host = bindPilot({selected,evidence:linked ? config.evidence : {}});
  return { linked, host, config };
}

export function findCapabilities(raw, text) {
  const {host} = bindSelection(raw);
  const found = host.discover(text);
  const compatible=entities.filter(by=>relation(by).capabilities.every(capability=>
    found.cards.some(card=>card.measure===capability.measure && card.source===capability.source)));
  const contracts=compatible.map(by=>{
    const {questions,capabilities}=relation(by);
    return {...correlationContract(by),questions,requiresHost:capabilities};
  });
  if (contracts.length===1) found.correlation=contracts[0];
  if (contracts.length>1) found.correlations=contracts;
  return found;
}

export function preparePilot(raw, declaration, maxReads = 0, deps = {}) {
  const { linked, deferred, host, config } = bindSelection(raw);
  const pinned = Object.hasOwn(declaration,'capabilities');
  const native = Object.hasOwn(declaration,'plan');
  const result = native ? {route:'composition',request:declaration,status:'ready'} :
    pinned ? host.reuse(declaration) : host.plan(declaration);
  if (result.status !== 'ready') return {plan:result};
  if (result.route === 'diagnostic') {
    return {plan:{route:'diagnostic',status:'direct',id:result.request.id}};
  }
  if (linked !== (result.route === 'linked')) throw TypeError('wrong_host_kind');
  const save = () => native || pinned ? structuredClone(declaration) : host.save(declaration);
  if (linked) {
    const saved = save();
    const match = result.request.match ? {match:structuredClone(result.request.match)} : {};
    if (deferred) {
      const {plan,collect} = deferred(config,maxReads,deps);
      const details = {route:'linked',...match,...plan,digest:saved.digest,output:structuredClone(saved.intent.output)};
      if (!plan.ready) return {plan:details};
      return {plan:details,save,open:()=>reportRegistry(host,saved,collect)};
    }
    if (!mappedEntities.includes(saved.intent.by)) validateEvidence({question:saved.intent.question,...config.evidence});
    return {
      plan:{route:'linked',...match,ready:true,providerReads:0,digest:saved.digest,output:structuredClone(saved.intent.output)},
      save, open:()=>reportRegistry(host,saved),
    };
  }
  const request = structuredClone(result.request);
  const api = planner(config,maxReads,{...deps,parallel:true});
  const plan = {route:'composition',...api.plan(request)};
  if (!plan.ready) return {plan};
  return {plan,save,open() {
    const tools = new Map([tool(savedName,
      'Run the fixed composition. Each invocation collects fresh observations within the remaining session read budget.',
      object({}),object({result:compositionFindings,collected:z.array(text).max(6),providerReads:count,remainingReads:count}),
      async (_,signal)=>{
        const receipt = api.plan(request,true).receipt;
        if (!receipt) throw Error('plan_required');
        return api.execute(receipt,signal);
      })]);
    return {tools,close(){}};
  }};
}
