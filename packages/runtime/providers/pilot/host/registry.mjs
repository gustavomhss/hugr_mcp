import { z } from 'zod';
import { defineObservationTool } from '../../../src/observation-tool.ts';
import { compositionFindings } from '../../composition/index.mjs';
import { demandSelection, planner } from '../../composition/planner.mjs';
import { checkoutSources, checkoutConfig, checkoutCollector } from './checkout.mjs';
import { correlationContract, entities, relation, sourcesFor, mappedEntities, evidenceEntity, queryStreams } from '../catalog/relations.mjs';
import { mappedSchemas } from '../evidence/mapped.mjs';
import { historyConfig, historyCollector } from './history.mjs';
import { measurements } from './portable.mjs';
import { portable } from '../catalog/portable.mjs';
import { validateKeyRelations } from '../planner/keys.mjs';
import { prepareComposition } from './compose.mjs';
import { findDiagnostics } from '../catalog/diagnostics.mjs';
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
function matchSchema(by,names) {
  const {events,outcome,groupBy} = relation(by,names);
  const [min,max]=correlationContract(by,names).sequence.steps;
  const step = z.union(Object.entries(events).map(([from,{field,values}])=>
    object({from:z.literal(from),[field]:z.enum(values),withinSeconds:count.optional()})));
  return object({by:z.literal(by),sequence:z.array(step).min(min).max(max),
    outcome:z.enum(outcome),groupBy:z.enum(groupBy)});
}
function mappedSummary(by,names) {
  const {mapping:{population,selected,matched}}=relation(by);
  return object({
    status:z.enum(['observed','inconclusive']),scope:mappedSchemas(by,names).scope,match:matchSchema(by,names),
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

function mappedReceipt(by,names) {
  const {events,mapping:{population,providers}}=relation(by,names);
  const counts=names=>Object.fromEntries(names.map(k=>[k,count]));
  return object({providerReads:count,byProvider:object(counts(providers)),
    [population]:count,...counts(Object.keys(events)),evidenceSha256:receipt.shape.evidenceSha256});
}

function reportRegistry(host,saved,collect) {
  const correlate = saved.intent.operation === "correlate";
  const entity = saved.intent.by ?? 'order';
  const mapped = mappedEntities.includes(entity);
  const names = queryStreams(saved.intent);
  const schema = mapped ? mappedSummary(entity,names) : correlate ? correlated : summary;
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
    object({}),collect ? schema.extend({collection:mapped?mappedReceipt(entity,names):receipt}) : schema, async (_,signal) => {
      if (!report && !started && !lifetime.signal.aborted) {
        started = true;
        const active = AbortSignal.any([signal,lifetime.signal]);
        const batch = await collect(active);
        active.throwIfAborted();
        attach(bindPilot({selected:sourcesFor(entity,names),evidence:batch.evidence,entity}).open(saved));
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
    const {sequence}=correlationContract(entity,names);
    const trace=sequence.minimumSources ? object({ref:text,at:count,
      from:z.enum(sequence.availableSources),revision:text.optional()}) : object({ref:text,at:count});
    const types = {...(mapped ? mappedSchemas(entity,names).fields : {ref:text,amountMinor:count,currency:text,revision:text,route:text}),
      trace:z.array(trace).min(sequence.steps[0]).max(sequence.steps[1])};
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
  if (Object.hasOwn(raw,'keyRelations')) {
    const {keyRelations,...base}=raw;
    const binding=bindSelection(base);
    if (binding.linked) throw TypeError('wrong_host_kind');
    return {...binding,keyRelations:validateKeyRelations(keyRelations,binding.config.sources)};
  }
  if (raw.version===2 && raw.profile==='checkout')
    return bindSelection({version:1,measurements:{checkout:raw}});
  if (Object.hasOwn(raw,'measurements')) {
    const {measurements:groups,...rest}=raw;
    const config=rest.sources===undefined || (Array.isArray(rest.sources) && rest.sources.length===0) ?
      object({version:z.literal(1),sources:z.tuple([]).default([]),bindScope:z.boolean().optional()}).parse(rest) :
      demandSelection(rest);
    config.measurements=measurements.parse(groups);
    return {linked:false,host:bindPilot({selected:config.sources.map(s=>s.id)}),config};
  }
  const entity=mappedEntities.find(by=>Object.hasOwn(raw,by+'History'));
  if (entity) {
    const config=historyConfig(entity,raw);
    const streams=Object.keys(config.scope.complete);
    const host=bindPilot({selected:sourcesFor(entity,streams),deferred:true,entity,streams});
    return {linked:true,deferred:historyCollector.bind(null,entity),host,config,entity,streams};
  }
  if (Object.hasOwn(raw,'checkout')) {
    const config = checkoutConfig(raw);
    const host = bindPilot({selected:checkoutSources,deferred:true});
    return {linked:true,deferred:checkoutCollector,host,config};
  }
  const snapshot=evidenceEntity(raw.evidence);
  if (mappedEntities.includes(snapshot)) {
    const streams=Object.keys(raw.evidence.scope?.complete??{});
    const config=object({selected:z.array(z.string()).min(1).max(38),evidence:mappedSchemas(snapshot,streams).evidence}).parse(raw);
    return {linked:true,host:bindPilot(config),config,entity:snapshot,streams};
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

function selectedMeasurements(config) {
  return [...portable.values()].filter(s=>config.measurements?.[s.profile] &&
    (!s.role || config.measurements[s.profile].sources?.[s.role])).map(s=>s.source);
}

// Project only public catalog IDs. No provider bindings, values or evidence.
export function authoringSelection(raw) {
  const {linked,config,entity='order',streams}=bindSelection(raw);
  if (!linked) return {sources:[...config.sources.map(s=>s.id),...selectedMeasurements(config)]};
  const {events,capabilities}=relation(entity,streams);
  const available=Object.keys(events).filter(key=>capabilities.some(c=>
    c.requires.includes(key) && (!config.selected || config.selected.includes(c.source))));
  return {entity,streams:available};
}

export function findCapabilities(raw, text) {
  const {host,entity,streams,config} = bindSelection(raw);
  const found = host.discover(text);
  if (config.sources) {
    if (config.measurements) found.capabilities=selectedMeasurements(config);
    found.diagnostics=findDiagnostics(config.sources,text);
    if (found.diagnostics.length) found.missing=found.missing.filter(m=>m!=='no_matching_capability' && m!=='no_matching_selected_capability');
  }
  const contracts=[];
  for (const by of entity?[entity]:entities) {
    const catalog=relation(by,streams);
    let authorized=streams;
    if (catalog.mapping?.minimum>=3) {
      const selected=config.selected??config.sources?.map(s=>s.id);
      authorized=Object.keys(catalog.events).filter((_,i)=>
        !selected || selected.includes(catalog.capabilities[i].source));
      if (authorized.length<catalog.mapping.minimum) continue;
    }
    const {capabilities,questions,mapping}=relation(by,authorized);
    const foundCount=capabilities.filter(c=>found.cards.some(card=>
      card.measure===c.measure && card.source===c.source)).length;
    if (foundCount<(mapping?.minimum??capabilities.length)) continue;
    contracts.push({...correlationContract(by,authorized),questions,requiresHost:capabilities});
    if (mapping?.minimum>=3) {
      contracts.at(-1).limits=catalog.limits;
      // Order-level evidence is a separate contract from application history.
      if (entity===by) found.missing=found.missing.filter(gap=>gap!=='requires_host_evidence:checkout_linkage');
    }
  }
  if (contracts.length===1) found.correlation=contracts[0];
  if (contracts.length>1) found.correlations=contracts;
  return found;
}

export function preparePilot(raw, declaration, maxReads = 0, deps = {}) {
  const { linked, deferred, host, config, keyRelations } = bindSelection(raw);
  if (declaration.operation==='compose' || declaration.intent?.operation==='compose') {
    if (linked) throw TypeError('wrong_host_kind');
    return prepareComposition(config,declaration,maxReads,deps,keyRelations);
  }
  if (config.measurements) throw TypeError('wrong_host_kind');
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
      const {plan,collect} = deferred(config,maxReads,deps,queryStreams(saved.intent));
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
