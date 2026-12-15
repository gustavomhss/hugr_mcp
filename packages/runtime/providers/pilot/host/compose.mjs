import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { collectBatch } from '../../session.mjs';
import { remote } from '../../composition/planner.mjs';
import { bindInputs } from '../planner/inputs.mjs';
import { LIMITS } from '../evidence/index.mjs';
import { compileProjection } from '../planner/compose.mjs';
import { portable } from '../catalog/portable.mjs';
import { resolveAll, readMeasurements } from './portable.mjs';
import { digest } from '../planner/index.mjs';
import { project } from '../evidence/projection.mjs';
import { defineObservationTool } from '../../../src/observation-tool.ts';

const object=z.strictObject, count=z.int().nonnegative(), hash=z.string().regex(/^[a-f0-9]{64}$/);
const summary=object({
  scope:z.literal('returned_answers'),context:z.array(z.string()),digest:hash,status:z.enum(['evaluated','inconclusive','partial']),
  verifiedRows:count.optional(),auditRows:count.optional(),
  join:object({mode:z.literal('many_to_many'),maxRows:count}).optional(),
  providerReads:count,matchedRows:count.nullable(),gaps:z.array(z.string()),
  sources:z.array(object({as:z.string(),source:z.string(),provider:z.string().optional(),
    unit:z.string().optional(),synthetic:z.boolean().optional(),examined:count,qualified:count,
    classification:object({included:count,excluded:count,indeterminate:count}).optional(),
    sourceSha256:hash,resultSha256:hash,startedAt:count})).max(38),
});
const cursor=z.string().regex(/^[A-Za-z0-9_-]{48}$/);
function registry(compiled,collect,semanticReview) {
  const resultSchema=semanticReview?summary.extend({
    zeroIssues:z.array(object({code:z.literal('filter_emptied_population'),as:z.string(),
      field:z.string(),index:count,examined:count,otherwiseMatching:count,hint:z.string()})).max(8).optional(),
  }):summary;
  const {projection,steps,saved:{intent:{limit}}}=compiled;
  const shape=Object.fromEntries(projection.map(({name,type})=>[name,z[type]().nullable()]));
  shape.trace=object(Object.fromEntries(steps.map(({as})=>[as,count.nullable()])));
  const fields=Object.keys(shape);
  const dynamic=!!compiled.saved.intent.inputs;
  const reportId=z.uuid();
  const reference=dynamic?{reportId}:{};
  let report,started=false,snapshot,validUntil,opened,busy=false,lastKey;
  let currentId;
  const lifetime=new AbortController();
  const close=()=>{lifetime.abort();report?.close();snapshot=undefined;};
  const tools=new Map();
  const add=(name,description,input,findings,run)=>tools.set(name,defineObservationTool({
    id:'pilot/'+name,name,description,input,findings,run,
  }));
  function active() {
    if (!snapshot || lifetime.signal.aborted) throw Error('report_unavailable');
    const now=Date.now();
    if (now<opened || now>=validUntil) { close(); throw Error('report_expired'); }
  }
  const description=dynamic?
    'Run with the declared inputs against one snapshot. Changed inputs replace the active report. Pass its reportId to smart_query_page.':
    'Collect selected diagnostics once and summarize matches within returned answers.';
  const notice=compiled.saved.intent.output?.coverage==='verified'?
    ' Partial reports contain only verified combinations. Never claim an exhaustive total. Use smart_query_audit for source row decisions.':'';
  add('smart_query_saved',description+notice,compiled.input,dynamic?resultSchema.extend(reference):resultSchema,async (values,signal)=>{
    if (busy) throw Error('busy');
    busy=true;
    try {
      const key=digest(values);
      const linked=AbortSignal.any([signal,lifetime.signal]);
      linked.throwIfAborted();
      if (!started) {
        started=true;
        const collected=await collect(linked);
        linked.throwIfAborted();
        snapshot=collected;
        opened=Date.now();
        validUntil=Math.min(snapshot.validUntil*1000,opened+LIMITS.ttlMs);
      }
      active();
      if (key!==lastKey) {
        const bound=dynamic?{...compiled,steps:bindInputs(steps,values)}:compiled;
        const results=await snapshot.evaluate(bound.steps,linked);
        linked.throwIfAborted();
        active();
        const next=project(bound,results,snapshot.reads,semanticReview);
        report?.close();
        report=next;
        if (dynamic) currentId=randomUUID();
        lastKey=key;
      }
      return dynamic?{...report.summary,reportId:currentId}:report.summary;
    } finally { busy=false; }
  });
  add('smart_query_page','Read projected matches. Trace indexes refer to returned diagnostic rows, starting at zero.',
    object({...reference,cursor:cursor.optional()}),object({...reference,rows:z.array(object(shape)).max(limit),
      next:cursor.nullable(),returned:count,total:count.nullable(),complete:z.boolean()}),
    async ({reportId,...args})=>{
      active();
      if (!report || (dynamic && reportId!==currentId)) throw Error('report_unavailable');
      const page=report.readPage({fields,limit,...args});
      return dynamic?{...page,reportId}:page;
    });
  if(compiled.saved.intent.output?.coverage==='verified') {
    const auditKeys=compiled.saved.intent.output.auditKeys;
    const audit=object({as:z.string(),index:count,state:z.enum(['included','excluded','indeterminate']),
      reason:z.enum(['matched','predicate_false','unknown_filter','uncertain_partner','no_match']),
      field:z.string().nullable(),...auditKeys?{
        identity:z.record(z.string(),z.union([z.number(),z.string()]).nullable()).nullable(),
      }:{}});
    const auditFields=Object.keys(audit.shape);
    add('smart_query_audit','Trace each source row by alias and zero-based index. Counts refer to input rows, not joined combinations. Use the audit cursor only.',
      object({...reference,cursor:cursor.optional()}),object({...reference,rows:z.array(audit).max(limit),
        next:cursor.nullable(),returned:count,total:count,complete:z.literal(true)}),
      async ({reportId,...args})=>{
        active();
        if(!report?.readAudit||(dynamic&&reportId!==currentId)) throw Error('audit_unavailable');
        const page=report.readAudit({fields:auditFields,limit,...args});
        return dynamic?{...page,reportId}:page;
      });
  }
  return {tools,close};
}

export function prepareComposition(config,raw,maxReads,deps,keyRelations) {
  const compiled=compileProjection(raw,{inferOutput:deps.inferOutput===true,inferKeys:deps.inferKeys===true,keyRelations});
  const {ids,steps,projection,saved}=compiled;
  const now=Math.floor((deps.clock??Date.now)()/1000);
  const {selected:resolved,issues}=resolveAll(config,ids,steps,now);
  const bindings=[...resolved.values()].map(r=>r.binding);
  const selected=new Map(config.sources.map(s=>[s.id,s]));
  const missing=ids.filter(id=>!selected.has(id) && !resolved.has(id));
  const sources=ids.filter(id=>selected.has(id)).map(id=>structuredClone(selected.get(id)));
  const providerSources=sources.filter(remote).map(s=>s.id);
  for (const b of bindings) if (b.online) providerSources.push(b.source);
  const cap=Math.min(z.int().min(0).max(192).parse(maxReads),providerSources.length*32);
  const plan={route:'compose',digest:saved.digest,sources:ids,missing,providerSources,maxProviderReads:cap,
    ...(ids.some(id=>portable.has(id))?{bindings,issues}:{}),
    ...(saved.intent.output?{output:structuredClone(saved.intent.output)}:{}),
    ...(saved.intent.inputs?{inputSchema:z.toJSONSchema(compiled.input,{io:'input'})}:{}),
    ...(saved.intent.join?{expansion:{...saved.intent.join}}:{}),
    join:steps.filter(s=>s.on).map(({as,on})=>({as,on:[...on]})),
    context:steps.filter(s=>!s.on && !s.rows).map(s=>s.as),
    ready:!missing.length && (!providerSources.length || cap>0),
    fields:Object.fromEntries(projection.map(p=>[p.name,p.type]))};
  if (!plan.ready) return {plan};
  let reads=0;
  async function collect(signal) {
    const reserveRead=()=>{
      signal.throwIfAborted();
      if (reads>=cap) throw Error('read_limit');
      reads++;
    };
    const before=reads;
    const {measurements,...base}=config;
    const batch=sources.length?await collectBatch({...base,sources},{...deps,signal,reserveRead}):null;
    const tools=new Map([...(batch?.registry.values()??[])].map(t=>[t.id,t]));
    const observations=await readMeasurements(resolved,deps,signal,reserveRead);
    const validUntil=Math.min(...[...tools.values()].map(t=>t.snapshot.validUntil));
    // Cache only the last answer per alias. Changing a filter alone never
    // re-runs a diagnostic. Changing an argument uses the local snapshot.
    const previous=new Map();
    return {reads:reads-before,validUntil,async evaluate(bound,signal) {
      const results=[];
      for (const {as,source,args={}} of bound) {
        signal.throwIfAborted();
        if (resolved.has(source)) {
          results.push(observations.get(source));
          continue;
        }
        const key=digest(args);
        const last=previous.get(as);
        if (last?.key===key) {
          results.push(last.result);
          continue;
        }
        const tool=tools.get(source);
        if (!tool?.snapshot) throw Error('incomplete_selection');
        const {isError,structuredContent:reply}=await tool.invoke(args,signal);
        if (isError || reply?.tool!==tool.descriptor.name) throw Error('invalid_report');
        const {answer,sourceSha256}=reply.findings;
        const result={answer,sourceSha256,startedAt:tool.snapshot.startedAt,resultSha256:digest(reply)};
        previous.set(as,{key,result});
        results.push(result);
      }
      if (!saved.intent.inputs) {
        tools.clear();
        previous.clear();
        observations.clear();
      }
      return results;
    }};
  }
  return {plan,save:()=>structuredClone(saved),open:()=>registry(compiled,collect,deps.semanticReview===true)};
}
