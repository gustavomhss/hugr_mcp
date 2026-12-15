// Inspect only the compiled public declaration. An independently supplied
// mapping binds an alias (or every use of one source) to ordered local paths.
// It never rewrites a key or reads records to guess a relationship.
import {z} from 'zod';
import {catalogEntry} from '../catalog/diagnostics.mjs';
import {measurement} from '../catalog/measurements.mjs';

export const keyExpectations=z.record(z.string().min(1).max(100),
  z.array(z.string().min(1).max(96)).max(8)).refine(k=>Object.keys(k).length<=76);

const row=path=>path.includes('[].');
const same=(a,b)=>a.length===b.length&&a.every((p,i)=>p===b[i]);
const invalid=()=>[{code:'invalid_join_expectation',
  hint:'Provide ordered local key paths for selected aliases or source IDs. Use [] for unkeyed context.'}];

function usesRows({as,on,where=[]},columns){
  return on.some(row)||where.some(r=>row(r.field))||
    columns.some(ref=>ref.startsWith(as+'.')&&row(ref));
}

// Only a narrow grouping request can explain a whole-source join. Merely
// mentioning a project or scope in the question does not specify a join key.
function groupRequest(question){
  if(typeof question!=='string'||question.length>16384)return ()=>false;
  const names={project:'projeto',scope:'escopo',report:'relatorio',account:'conta',
    environment:'ambiente',region:'regiao',currency:'moeda'};
  const text=question.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
  const requested=text.matchAll(/\b(?:join|match|pair|combine|group|cruze|junte|agrupe|correlacione)\b[^.;!?\n]{0,56}?\b(?:on|by|por|pelo|pela)\s+(?:the |o |a )?([a-z0-9_]+)\b/gu);
  const groups=new Set();
  for(const m of requested){
    if(/\b(?:not|never|nao|sem)\s*$/u.test(text.slice(0,m.index)))continue;
    if(/^\s+(?:and|e|mais|plus|with)\b/u.test(text.slice(m.index+m[0].length)))continue;
    groups.add(m[1]);
  }
  return field=>groups.has(field.toLowerCase())||groups.has(names[field]);
}

function unit(entry,path){
  const known=measurement(entry.source,path)?.unit;
  if(known)return known==='source units'?undefined:known;
  if(entry.fields[path]!=='number')return;
  if(/(?:^|\.)at$|At$/.test(path))return 'instant';
  if(path.endsWith('Seconds'))return 'seconds';
  if(path.endsWith('Bytes'))return 'bytes';
  if(path.endsWith('Minor'))return 'currency minor units';
}

function domainIssue(steps,index,contract){
  const units=new Set();
  let shared;
  for(const {as,source,on} of steps){
    const field=on[index],entry=contract(source);
    const dimension=unit(entry,field);
    if(dimension)units.add(dimension);
    if(field==='currency'&&entry.currencyFormat)
      units.add(entry.currencyFormat==='lowercase'?'lowercase currency':'uppercase currency');
    const allowed=entry.allowedValues?.[field];
    if(allowed)shared=shared?shared.filter(v=>allowed.includes(v)):allowed;
    if(units.size>1||shared?.length===0)return {code:'join_domain_mismatch',as,
      field,position:index+1,hint:'This key position compares different units or disjoint value sets. Use a shared identifier or a compatible quantity.'};
  }
}

export function joinIssues(saved,{question,keys={}}={}){
  const intent=saved?.intent;
  if(intent?.operation!=='compose')return [];
  const {from,select}=intent;
  if(!keyExpectations.safeParse(keys).success)return invalid();
  const entries=new Map();
  function contract(source){
    if(!entries.has(source))entries.set(source,catalogEntry(source));
    return entries.get(source);
  }
  const expected=new Map(),issues=[];
  for(const [name,paths] of Object.entries(keys)){
    const steps=from.filter(s=>s.as===name||s.source===name);
    if(!steps.length||new Set(paths).size!==paths.length)return invalid();
    for(const step of steps){
      const {fields}=contract(step.source);
      if(paths.some(p=>!['number','string'].includes(fields[p]))||
        (expected.has(step)&&!same(expected.get(step),paths)))return invalid();
      expected.set(step,paths);
    }
  }
  for(const [step,paths] of expected){
    const actual=step.on??[];
    if(!same(actual,paths))issues.push({code:'join_key_mismatch',as:step.as,
      field:actual.find((p,i)=>p!==paths[i])??'on',
      hint:'Match the independently requested key list in order. Leave context unkeyed when the requested list is empty.'});
  }

  const joined=from.filter(s=>s.on);
  if(joined.length<2)return issues;
  const columns=Object.values(select);
  const repeated=joined.filter(s=>usesRows(s,columns));
  if(repeated.length>1){
    const requested=groupRequest(question);
    for(const step of repeated){
      if(expected.has(step)||step.on.some(row))continue;
      if(step.on.every(requested))continue;
      issues.push({code:'join_grain_mismatch',as:step.as,field:step.on[0],
        hint:'Every row shares this key. Include a local row identifier in on, or confirm that all pairs within the group are intended.'});
    }
    // A scalar position paired with a row identifier often means a
    // composite key was reversed. Scalar contexts have no row positions.
    const mixed=repeated.filter(s=>s.on.some(row));
    for(const step of mixed){
      if(expected.has(step))continue;
      const field=step.on.find((p,i)=>!row(p)&&mixed.some(s=>row(s.on[i])));
      if(field)issues.push({code:'join_position_mismatch',as:step.as,field,
        hint:'This scalar key aligns with a row field. Check the order of the composite keys against the requested relationship.'});
    }
  }
  for(const i of joined[0].on.keys()){
    const issue=domainIssue(joined,i,contract);
    if(issue)issues.push(issue);
  }
  return issues;
}
