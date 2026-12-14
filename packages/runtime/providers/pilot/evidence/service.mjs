import { z } from 'zod';
import { correlationContract, correlationSpec, matches } from '../correlation.mjs';
import { pagedReport } from './index.mjs';

const alias = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/);
const at = z.int().min(0).max(4102444799);
const event = {service:alias,ref:alias,at};
export const serviceFields = {ref:alias,team:alias,tier:alias};
export const serviceScope = z.strictObject({
  start:at,end:at,environment:z.literal('production'),
  complete:z.strictObject({deployments:z.boolean(),incidents:z.boolean()}),
}).refine(s=>s.start<s.end && s.end-s.start<=31*86400);

export const serviceEvidence = z.strictObject({
  scope:serviceScope,
  services:z.array(z.strictObject(serviceFields)).min(1).max(1000),
  deployments:z.array(z.strictObject({...event,outcome:z.enum(['succeeded','failed'])})).max(20000),
  incidents:z.array(z.strictObject({...event,event:z.literal('opened')})).max(20000),
}).superRefine((data,ctx)=>{
  const keys=new Set(data.services.map(s=>s.ref));
  const refs=new Set(keys);
  if (keys.size!==data.services.length) ctx.addIssue({code:'custom',message:'duplicate_service'});
  for (const rows of [data.deployments,data.incidents]) for (const row of rows) {
    if (!keys.has(row.service) || refs.has(row.ref) || row.at<data.scope.start || row.at>=data.scope.end) {
      ctx.addIssue({code:'custom',message:'invalid_service_event'});
      return;
    }
    refs.add(row.ref);
  }
});

const compare = (a,b)=>a<b?-1:a>b?1:0;
export function openServiceReport(input,match) {
  if (match?.by!=='service') throw TypeError('invalid_correlation');
  const spec=correlationSpec(match);
  const {scope,services,deployments,incidents}=serviceEvidence.parse(input);
  const records=new Map(services.sort((a,b)=>compare(a.ref,b.ref)).map(service=>
    [service.ref,{...service,deployments:[],incidents:[]}]));
  for (const [key,events] of Object.entries({deployments,incidents})) {
    events.sort((a,b)=>a.at-b.at || compare(a.ref,b.ref));
    for (const event of events) records.get(event.service)[key].push(event);
  }
  const gaps=Object.keys(scope.complete).filter(key=>!scope.complete[key]).map(key=>'incomplete_'+key);
  const complete=!gaps.length, counts=new Map(), rows=[];
  if (complete) for (const {record,trace,key} of matches(spec,records.values(),scope)) {
    const {ref,team,tier}=record;
    rows.push({ref,team,tier,trace});
    counts.set(key,(counts.get(key)??0)+1);
  }
  const groups=[...counts].map(([key,services])=>({key,services}))
    .sort((a,b)=>b.services-a.services || compare(a.key,b.key)).slice(0,12);
  const summary={status:complete?'observed':'inconclusive',scope,match:spec,gaps,
    selectedServices:services.length,matchedServices:complete?rows.length:null,
    groups,omittedGroups:counts.size-groups.length,
    limits:'One match per mapped service. Only events inside the selected interval with increasing UTC seconds count. An incident after deployment does not establish causality or customer impact.'};
  return pagedReport({summary,rows,complete},correlationContract(spec.by).fields);
}
