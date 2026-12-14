import { z } from 'zod';
import { sourcesFor } from '../catalog/relations.mjs';
import { serviceEvidence, serviceFields, serviceScope } from '../evidence/service.mjs';
import { digest } from '../planner/index.mjs';
import { collectors } from '../../vercel.mjs';
import { incidentOpenings } from '../../pagerduty.mjs';
import { connectionSchema } from '../../transport.mjs';
import { collection } from './collection.mjs';

const [deployment,incident] = sourcesFor('service');
const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const mapping = z.strictObject({...serviceFields,serviceId:id,
  teamId:z.string().regex(/^team_[A-Za-z0-9_-]{1,123}$/),
  projectId:z.string().regex(/^prj_[A-Za-z0-9_-]{1,124}$/)});
const history = z.strictObject({scope:serviceScope,pagerduty:connectionSchema('pagerduty'),
  mappings:z.array(mapping).min(1).max(8).refine(rows=>['ref','projectId','serviceId'].every(k=>
    new Set(rows.map(row=>row[k])).size===rows.length))});
export function serviceConfig(raw) {
  return z.strictObject({serviceHistory:history}).parse(raw).serviceHistory;
}

async function readDeployments(io,{scope,mappings}) {
  const events=[];
  let complete=true;
  const reader=collectors[deployment];
  for (const {ref,projectId,teamId} of mappings) {
    const options=reader.config.parse({teamId,projectId,project:'mapped',from:scope.start});
    const result=await reader.collect(options,io);
    if (result.coverage!=='complete') complete=false;
    for (const {id,at,outcome} of result.attempts) {
      if (outcome==='pending' || outcome==='unknown') { complete=false; continue; }
      if (at<scope.end) events.push({ref:id,at,service:ref,outcome});
    }
  }
  return {events,complete};
}

async function readIncidents(io,{scope,mappings}) {
  const events=[];
  for (const {ref,serviceId} of mappings) {
    const rows=await incidentOpenings(io,serviceId,scope.start,scope.end,500);
    for (const row of rows) {
      const at=Math.floor(Date.parse(row.created_at)/1000);
      if (at===scope.end) continue;
      events.push({ref:'i_'+digest(row.id).slice(0,24),at,service:ref,event:'opened'});
    }
  }
  return events;
}

export function serviceCollector(config,maxReads,deps) {
  const {scope,mappings,pagerduty}=config;
  return collection({scope,minimum:mappings.length*2,
    validateTime(t) { if (scope.end>t) throw Error('invalid_window'); },
    branches:[
      {source:deployment,connection:{},read:io=>readDeployments(io,config)},
      {source:incident,connection:pagerduty,read:io=>readIncidents(io,config)},
    ],
    assemble({events,complete},incidents) {
      const services=mappings.map(({ref,team,tier})=>({ref,team,tier}));
      return serviceEvidence.parse({
        scope:{...scope,complete:{...scope.complete,deployments:scope.complete.deployments && complete}},
        services,deployments:events,incidents,
      });
    },
  },maxReads,deps);
}
