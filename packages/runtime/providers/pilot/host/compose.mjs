import { z } from 'zod';
import { collectBatch } from '../../session.mjs';
import { remote } from '../../composition/planner.mjs';
import { compileProjection } from '../planner/compose.mjs';
import { portable } from '../catalog/portable.mjs';
import { resolveAll, readMeasurements } from './portable.mjs';
import { digest } from '../planner/index.mjs';
import { project } from '../evidence/projection.mjs';
import { defineObservationTool } from '../../../src/observation-tool.ts';

const object=z.strictObject, count=z.int().nonnegative(), hash=z.string().regex(/^[a-f0-9]{64}$/);
const summary=object({
  scope:z.literal('returned_answers'),context:z.array(z.string()),digest:hash,status:z.enum(['evaluated','inconclusive']),
  join:object({mode:z.literal('many_to_many'),maxRows:count}).optional(),
  providerReads:count,matchedRows:count.nullable(),gaps:z.array(z.string()),
  sources:z.array(object({as:z.string(),source:z.string(),provider:z.string().optional(),
    unit:z.string().optional(),synthetic:z.boolean().optional(),examined:count,qualified:count,
    sourceSha256:hash,resultSha256:hash,startedAt:count})).max(38),
});
const cursor=z.string().regex(/^[A-Za-z0-9_-]{48}$/);
function registry(compiled,collect) {
  const {projection,steps,saved:{intent:{limit}}}=compiled;
  const shape=Object.fromEntries(projection.map(({name,type})=>[name,z[type]().nullable()]));
  shape.trace=object(Object.fromEntries(steps.map(({as})=>[as,count.nullable()])));
  const fields=Object.keys(shape);
  let report,started=false,validUntil;
  const lifetime=new AbortController();
  const close=()=>{lifetime.abort();report?.close();};
  const tools=new Map();
  const add=(name,description,input,findings,run)=>tools.set(name,defineObservationTool({
    id:'pilot/'+name,name,description,input,findings,run,
  }));
  function active() {
    if (!report || lifetime.signal.aborted) throw Error('report_unavailable');
    if (Date.now()>=validUntil) { close(); throw Error('report_expired'); }
    return report;
  }
  add('smart_query_saved','Collect selected diagnostics once and summarize matches within returned answers.',
    object({}),summary,async (_,signal)=>{
      if (!started) {
        started=true;
        const linked=AbortSignal.any([signal,lifetime.signal]);
        linked.throwIfAborted();
        const result=await collect(linked);
        linked.throwIfAborted();
        report=result.report;
        validUntil=Math.min(result.validUntil*1000,report.expiresAt);
      }
      return active().summary;
    });
  add('smart_query_page','Read projected matches. Trace indexes refer to returned diagnostic rows, starting at zero.',
    object({cursor:cursor.optional()}),object({rows:z.array(object(shape)).max(limit),
      next:cursor.nullable(),returned:count,total:count.nullable(),complete:z.boolean()}),
    async args=>active().readPage({fields,limit,...args}));
  return {tools,close};
}

export function prepareComposition(config,raw,maxReads,deps) {
  const compiled=compileProjection(raw);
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
    const results=[];
    let validUntil=Infinity;
    for (const {source,args={}} of steps) {
      signal.throwIfAborted();
      if (resolved.has(source)) {
        results.push(observations.get(source));
        continue;
      }
      const tool=tools.get(source);
      if (!tool?.snapshot) throw Error('incomplete_selection');
      validUntil=Math.min(validUntil,tool.snapshot.validUntil);
      const {isError,structuredContent:reply}=await tool.invoke(args,signal);
      if (isError || reply?.tool!==tool.descriptor.name) throw Error('invalid_report');
      const {answer,sourceSha256}=reply.findings;
      results.push({answer,sourceSha256,startedAt:tool.snapshot.startedAt,resultSha256:digest(reply)});
    }
    signal.throwIfAborted();
    return {report:project(compiled,results,reads-before),validUntil};
  }
  return {plan,save:()=>structuredClone(saved),open:()=>registry(compiled,collect)};
}
