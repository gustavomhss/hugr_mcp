import { z } from 'zod';
import { relation, queryStreams } from '../catalog/relations.mjs';
import { correlationSpec, matches } from '../correlation.mjs';
import { pagedReport } from './index.mjs';

const alias=z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/);
const at=z.int().min(0).max(4102444799);
const shape=(keys,make)=>Object.fromEntries(keys.map(k=>[k,make(k)]));
const compare=(a,b)=>a<b?-1:a>b?1:0;

function compileEvidence(by,contract) {
  const {events,mapping}=contract;
  const {population,dimensions}=mapping;
  const streams=Object.keys(events);
  const fields={ref:alias,...shape(dimensions,()=>alias)};
  const scope=z.strictObject({
    start:at,end:at,environment:z.literal('production'),
    complete:z.strictObject(shape(streams,()=>z.boolean())),
  }).refine(s=>s.start<s.end && s.end-s.start<=31*86400);
  const evidence=z.strictObject({
    scope,[population]:z.array(z.strictObject(fields)).min(mapping.identity==='mapping'?1:0).max(1000),
    ...shape(streams,k=>{
      const {field,values,sameRevision}=events[k];
      return z.array(z.strictObject({[by]:alias,ref:alias,at,[field]:z.enum(values),...(sameRevision?{revision:alias}:{})})).max(20000);
    }),
  }).superRefine((data,ctx)=>{
    const keys=new Set(data[population].map(s=>s.ref));
    const refs=new Set(keys);
    if (keys.size!==data[population].length) ctx.addIssue({code:'custom',message:'duplicate_entity'});
    for (const stream of streams) for (const row of data[stream]) {
      if (!keys.has(row[by]) || refs.has(row.ref) || row.at<data.scope.start || row.at>=data.scope.end) {
        ctx.addIssue({code:'custom',message:'invalid_entity_event'});
        return;
      }
      refs.add(row.ref);
    }
  });
  return {scope,evidence,fields};
}
const schemas=new Map();
export function mappedSchemas(by,names) {
  const contract=relation(by,names);
  if (!contract.mapping) throw TypeError('unknown_binding');
  const key=[by,...Object.keys(contract.events)].join('/');
  if (!schemas.has(key)) schemas.set(key,compileEvidence(by,contract));
  return schemas.get(key);
}

export function openMappedReport(input,match) {
  const spec=correlationSpec(match), names=queryStreams(spec);
  const {events,mapping,fields,limits}=relation(spec.by,names);
  const {population,selected,matched}=mapping;
  const streams=Object.keys(events);
  const data=mappedSchemas(spec.by,names).evidence.parse({
    [population]:input[population],...shape(streams,k=>input[k]),
    scope:{...input.scope,complete:shape(streams,k=>input.scope.complete[k])},
  });
  const {scope}=data;
  const records=new Map(data[population].sort((a,b)=>compare(a.ref,b.ref)).map(entity=>
    [entity.ref,{entity,...entity,...shape(streams,()=>[])}]));
  for (const stream of streams) {
    data[stream].sort((a,b)=>a.at-b.at || compare(a.ref,b.ref));
    for (const event of data[stream]) records.get(event[spec.by])[stream].push(event);
  }
  const gaps=streams.filter(key=>!scope.complete[key]).map(key=>'incomplete_'+key);
  const complete=!gaps.length, counts=new Map(), rows=[];
  if (complete) for (const {record,trace,key} of matches(spec,records.values(),scope)) {
    rows.push({...record.entity,trace});
    counts.set(key,(counts.get(key)??0)+1);
  }
  const groups=[...counts].map(([key,count])=>({key,[population]:count}))
    .sort((a,b)=>b[population]-a[population] || compare(a.key,b.key)).slice(0,12);
  const summary={status:complete?'observed':'inconclusive',scope,match:spec,gaps,
    [selected]:records.size,[matched]:complete?rows.length:null,
    groups,omittedGroups:counts.size-groups.length,limits};
  return pagedReport({summary,rows,complete},fields);
}
