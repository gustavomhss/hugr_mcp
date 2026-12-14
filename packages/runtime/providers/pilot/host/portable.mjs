import { z } from 'zod';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { loadBytes } from '../../files.mjs';
import { MAX_BYTES } from '../../candidates/01-data/cohort.mjs';
import { planRecipe, snapshot } from '../../recipes.mjs';
import { selectedHost, projectCheckout } from '../../recipe-checkout.mjs';
import { prepareLive } from '../../checkout-live.mjs';
import { portable } from '../catalog/portable.mjs';
import { digest } from '../planner/index.mjs';

const profiles=z.enum(['focus','work','payments','checkout']);
const record=z.record(z.string(),z.unknown());
export const measurements=z.partialRecord(profiles,record);
const ensure=(ok,code)=>{if (!ok) throw TypeError(code);};

// A capability can be resolved only inside one private scope. Choose once
// before I/O. Never retry another provider because its result looks better.
function choose(spec,group) {
  const {role,providers}=spec;
  const raw=group.sources?.[role];
  const candidates=role ? (raw===undefined?[]:Array.isArray(raw)?raw:[raw]) :
    Object.entries(group.sources??{}).map(([provider,s])=>({...s,provider}));
  ensure(candidates.every(c=>providers.includes(c.provider)) &&
    new Set(candidates.map(c=>c.provider)).size===candidates.length,'invalid_provider');
  const preference=role?group.prefer?.[role]:group.prefer;
  ensure(preference===undefined || providers.includes(preference),'invalid_preference');
  const orders=role==='revenue'?group.ledger?.orders:spec.profile==='payments'?group.orders:null;
  const eligible=candidates.filter(c=>c.coverage==='complete' &&
    (!orders || orders.every(order=>order.ids?.[c.provider])));
  if (!eligible.length) return {issue:'no_complete_provider'};
  const selected=eligible.length===1?eligible[0]:eligible.find(c=>c.provider===preference);
  if (!selected) return {issue:'ambiguous_provider'};
  return {selected};
}

// Count the actual transport boundary, including pagination and AWS identity
// reads. The adapter still owns endpoint selection, validation and timeouts.
function metered(deps,signal,reserveRead) {
  const options=opts=>{
    const active=opts.signal?AbortSignal.any([signal,opts.signal]):signal;
    active.throwIfAborted();
    reserveRead();
    return {...opts,signal:active};
  };
  return {env:deps.env,
    fetchImpl:(url,opts={})=>(deps.fetchImpl??fetch)(url,options(opts)),
    run:(bin,args,opts={})=>(deps.run??promisify(execFile))(bin,args,options(opts))};
}

export function resolveMeasurement(spec,group,now) {
  if (!group) return {issue:'missing_profile'};
  const {selected,issue}=choose(spec,group);
  if (issue) return {issue};
  const {provider}=selected, {source,role,profile,unit}=spec;
  const {prefer,...selection}=structuredClone(group);
  ensure(!Object.hasOwn(group,'bindings') && (group.profile??'work')===profile,'invalid_measurement_host');
  let host,online,read;
  if (role) {
    selection.sources={[role]:structuredClone(selected)};
    if (role!=='revenue') delete selection.ledger;
    const plan=selectedHost(selection,now);
    ({host,online}=plan);
    read=async (directory,io)=>{
      const bytes=online?await prepareLive(plan,io)(role):
        await loadBytes(resolve(directory,host.sources[role].file),MAX_BYTES);
      const o=await projectCheckout(plan,role,bytes);
      ensure(o.unit===unit && o.capability===source && o.provider===provider,'semantic_mismatch');
      // Terminal failures are counts in the adapter. Publish shares only
      // with both denominators, and retain counts for interpretation.
      const amount=period=>role!=='failures'?o[period]:
        o.gap || !o[period+'Count']?null:o[period]/o[period+'Count'];
      return {evidence:o.evidence,values:{before:amount('before'),after:amount('after'),
        beforeCount:o.beforeCount,afterCount:o.afterCount,environment:host.environment,route:host.route,
        ...(role==='revenue'?{currency:'BRL'}:{})}};
    };
  } else {
    selection.sources={[provider]:selection.sources[provider]};
    selection.bindings={before:[provider,'before'],after:[provider,'after']};
    const recipe={version:1,id:'measure',inputs:{before:source,after:source},
      steps:[{op:'compare',left:'before',right:'after',as:'change'}],output:'change'};
    const plan=planRecipe(recipe,selection,now);
    ({host,online}=plan);
    read=async (directory,io,signal)=>{
      const tool=await snapshot(recipe,selection,directory,io,now);
      const reply=await tool.invoke({},signal);
      const f=reply.structuredContent?.findings;
      ensure(f?.capability===source && f.unit===unit,'semantic_mismatch');
      const known=f.status==='equal'||f.status==='different';
      const value=role=>known?f.inputs.find(i=>i.role===role).value:null;
      return {evidence:digest(f),values:{before:value('before'),after:value('after'),
        ...(f.currency?{currency:f.currency}:{})}};
    };
  }
  const [start,split]=host.before,end=host.after[1];
  ensure(end<=now,'invalid_window');
  const binding={source,provider,unit,start,split,end,synthetic:host.synthetic,
    ...(profile==='focus'?{currency:host.currency}:{}),online};
  return {binding,async collect(deps,signal,reserveRead) {
    signal.throwIfAborted();
    const io=online?metered(deps,signal,reserveRead):undefined;
    const {evidence,values}=await read(deps.directory??process.cwd(),io,signal);
    signal.throwIfAborted();
    const answer={...values,scope:host.scope,start,split,end,synthetic:host.synthetic,unit,provider,
      complete:values.before!=null && values.after!=null};
    return {answer,provider,unit,synthetic:host.synthetic,startedAt:now,sourceSha256:digest({source,evidence}),resultSha256:digest(answer)};
  }};
}

export function resolveAll(config,ids,steps,now) {
  const issues=[],selected=new Map();
  for (const id of ids) {
    const spec=portable.get(id);
    if (!spec) continue;
    const resource=resolveMeasurement(spec,config.measurements?.[spec.profile],now);
    if (resource.issue) { issues.push({source:id,reason:resource.issue}); continue; }
    if (spec.profile==='focus' && steps.some(step=>step.source===id &&
        step.require.some(g=>g.field==='currency' && g.value!==resource.binding.currency)))
      throw TypeError('incompatible_currency');
    selected.set(id,resource);
  }
  return {issues,selected};
}

// A failed wave invalidates the snapshot. Never switch providers after I/O.
export async function readMeasurements(resolved,deps,signal,reserveRead) {
  const entries=[...resolved], results=new Map();
  const stop=new AbortController(), active=AbortSignal.any([signal,stop.signal]);
  for (let i=0;i<entries.length;i+=3) {
    const jobs=entries.slice(i,i+3).map(async ([id,resource])=>{
      results.set(id,await resource.collect(deps,active,reserveRead));
    });
    try { await Promise.all(jobs); }
    catch (error) {
      stop.abort();
      await Promise.allSettled(jobs);
      throw error;
    }
  }
  return results;
}
