// Authoring metadata only. A shared field name or overlapping values never
// establish identity. Different diagnostics need an operator-scoped relation.
import { definitions } from '../catalog/definitions.mjs';
import { catalogEntry } from '../catalog/diagnostics.mjs';
import { portable } from '../catalog/portable.mjs';
import { metricField } from '../catalog/measurements.mjs';

const local=new Map(definitions
  .filter(d=>d.keys.some(path=>path.includes('[]')) &&
    !['payment_outcome','release_exposure'].includes(d.id))
  .map(d=>[d.source,d.keys]));
// Payment intents and commercial orders have different grains. An exposure
// window additionally needs both bounds, even for a single route.
local.set('sentry/deploy_regression_report',['windows[].route','windows[].start','windows[].end']);
local.set('vercel/build_cache_health',['project','rows[].stage']);
local.set('vercel/artifact_storage_audit',['project','rows[].key']);
local.set('pagerduty/escalation_resolver',['transfers[].transfer']);
local.set('stripe/price_migration_verifier',['items[].item']);

export function identityKeys(source){
  if(portable.get(source)?.profile==='checkout')
    return [{identity:'checkout_window',on:['scope','environment','route','start','split','end']}];
  const paths=local.get(source);
  return paths?[{identity:source,on:[...paths]}]:[];
}

const row=path=>typeof path==='string'&&path.includes('[].')?path.split('[]')[0]:undefined;
const same=(a,b)=>Array.isArray(a)&&a.length===b.length&&a.every((p,i)=>p===b[i]);

// Local host configuration. Only the selected public diagnostic IDs and
// fields are accepted. No provider values, account names or credentials.
export function validateKeyRelations(raw,sources){
  const check=ok=>{if(!ok)throw TypeError('invalid_key_relations');};
  check(Array.isArray(raw)&&raw.length>0&&raw.length<=38);
  const selected=new Set(sources.map(s=>s.id));
  for(const relation of raw){
    check(relation&&typeof relation==='object'&&!Array.isArray(relation));
    check(Object.keys(relation).length>=2);
    let types;
    for(const [source,on] of Object.entries(relation)){
      check(selected.has(source)&&Array.isArray(on)&&on.length>0&&on.length<=8&&new Set(on).size===on.length);
      const {fields}=catalogEntry(source);
      check(on.every(p=>typeof p==='string'&&Object.hasOwn(fields,p)&&['string','number'].includes(fields[p])));
      check(new Set(on.map(row).filter(Boolean)).size===1);
      const signature=on.map(p=>fields[p]);
      check(!types||same(types,signature));
      types=signature;
    }
  }
  return structuredClone(raw);
}

function referenced(step,columns){
  const fields=columns.filter(v=>typeof v==='string'&&v.startsWith(step.as+'.')).map(v=>v.slice(step.as.length+1));
  if(Array.isArray(step.where))for(const rule of step.where)
    fields.push(rule?.field??metricField(step.source,rule?.metric)?.field);
  if(Array.isArray(step.on))fields.push(...step.on);
  return new Set(fields.map(row).filter(Boolean));
}

export function inferKeys(intent,relations=[]){
  if(intent?.operation!=='compose'||Object.hasOwn(intent,'contracts')||!Array.isArray(intent.from)||
    intent.from.length>38||!intent.from.every(s=>typeof s?.as==='string'&&typeof s.source==='string'))return intent;
  const columns=Object.values(intent.select??{});
  const rows=intent.from.map(s=>referenced(s,columns));
  // Only complete a scalar window if the author already supplied a
  // checkout key. Never convert an ordinary scalar context into a join.
  const checkout=intent.from.length===2&&intent.from.filter(s=>s.on).length===1&&
    intent.from.every(s=>portable.get(s.source)?.profile==='checkout'&&
      (s.on||s.where?.length||s.require?.length||columns.some(v=>typeof v==='string'&&v.startsWith(s.as+'.'))));
  const aliases=intent.from.flatMap((s,i)=>rows[i].size||Object.hasOwn(s,'on')||checkout?[i]:[]);
  if(aliases.length<2||!aliases.some(i=>!Object.hasOwn(intent.from[i],'on')))return intent;
  let matches;
  for(const i of aliases){
    const step=intent.from[i];
    const choices=[...identityKeys(step.source)];
    relations.forEach((r,n)=>{
      if(Object.hasOwn(r,step.source))choices.push({identity:n,on:r[step.source]});
    });
    const candidates=new Map(choices.filter(({on})=>
      (!Object.hasOwn(step,'on')||same(step.on,on))&&
      rows[i].size<=1&&on.every(p=>!row(p)||rows[i].has(row(p)))
    ).map(({identity,on})=>[identity,on]));
    if(!matches)matches=new Map([...candidates].map(([id,on])=>[id,[on]]));
    else for(const [id,paths] of matches){
      if(candidates.has(id))paths.push(candidates.get(id));
      else matches.delete(id);
    }
    if(!matches.size)return intent;
  }
  if(matches.size!==1)return intent;
  const [paths]=matches.values();
  const from=[...intent.from];
  aliases.forEach((i,n)=>{if(!Object.hasOwn(from[i],'on'))from[i]={...from[i],on:[...paths[n]]};});
  return {...intent,from};
}
