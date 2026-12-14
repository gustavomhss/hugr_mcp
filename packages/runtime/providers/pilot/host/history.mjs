import { z } from 'zod';
import { relation } from '../catalog/relations.mjs';
import { mappedSchemas } from '../evidence/mapped.mjs';
import { digest } from '../planner/index.mjs';
import { collectors, revisionAlias } from '../../vercel.mjs';
import { incidentOpenings } from '../../pagerduty.mjs';
import { logs } from '../../sentry.mjs';
import { connectionSchema } from '../../transport.mjs';
import { collection } from './collection.mjs';
import { paymentEvents } from './checkout.mjs';

// Each reader owns a fixed provider API, scope checks and normalization.
// A catalog entry can select a reader but cannot change the request.
const slug=z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/);
const booleanTag=z.enum(['true','false']);
const readers={
  deployments:{
    fields:{teamId:z.string().regex(/^team_[A-Za-z0-9_-]{1,123}$/),
      projectId:z.string().regex(/^prj_[A-Za-z0-9_-]{1,124}$/)},
    identity:m=>m.projectId,
    async read(io,source,{teamId,projectId},scope) {
      const reader=collectors[source];
      const options=reader.config.parse({teamId,projectId,project:'mapped',from:scope.start});
      const result=await reader.collect(options,io);
      let complete=result.coverage==='complete';
      const events=[];
      for (const {id,at,outcome,revision} of result.attempts) {
        if (outcome==='pending'||outcome==='unknown') { complete=false; continue; }
        if (at<scope.end) events.push({ref:id,at,outcome,revision});
      }
      return {complete,events};
    },
  },
  incidents:{
    fields:{serviceId:z.string().regex(/^[A-Za-z0-9_-]{1,64}$/)},
    identity:m=>m.serviceId,
    async read(io,source,{serviceId},scope) {
      const rows=await incidentOpenings(io,serviceId,scope.start,scope.end,500);
      const events=rows.map(r=>({ref:'i_'+digest(r.id).slice(0,24),
        at:Math.floor(Date.parse(r.created_at)/1000),event:'opened'})).filter(r=>r.at!==scope.end);
      return {complete:true,events};
    },
  },
  payments:{
    fields:{stripe:connectionSchema('stripe').extend({live:z.literal(true),
      dedicatedCheckout:z.literal(true),currency:z.string().regex(/^[A-Z]{3}$/)})},
    identity:m=>m.stripe.connectedAccount??'direct',
    connection:m=>m.stripe.connectedAccount?{connectedAccount:m.stripe.connectedAccount}:{},
    validateTime(scope,t) {
      if (scope.start<t-30*86400 || scope.end-scope.start>14*86400) throw Error('invalid_window');
    },
    async read(io,source,{stripe},scope) {
      const events=await paymentEvents(io,stripe,scope);
      return {events,complete:true};
    },
  },
  traffic:{
    fields:{organization:slug,sentryProjectId:z.string().regex(/^[1-9]\d{0,19}$/),projectSlug:slug},
    identity:m=>m.organization+'/'+m.sentryProjectId,
    alternate:m=>m.organization+'/'+m.projectSlug,
    async read(io,source,{organization,sentryProjectId,projectSlug},scope) {
      const rows=await logs({organization,projectId:sentryProjectId,projectSlug,
        environment:scope.environment,start:scope.start,end:scope.end,
        marker:'release_event',value:'served',
        fields:{request:'request_id',revision:'revision',error:'with_error'}},io,800);
      const events=rows.map(r=>({
        ref:'q_'+digest([organization,sentryProjectId,r.request]).slice(0,24),
        at:r.at,revision:revisionAlias(r.revision),
        result:booleanTag.parse(r.error)==='true'?'error':'ok',
      }));
      return {complete:true,events};
    },
  },
};
const distinct=(rows,key)=>new Set(rows.map(key)).size===rows.length;
const entries=(by,streams)=>{
  const {capabilities,events,mapping}=relation(by,streams);
  return Object.keys(events).map((stream,i)=>({
    stream,reader:readers[stream],source:capabilities[i].source,provider:mapping.providers[i],
  }));
};
export function historyConfig(by,raw) {
  const name=by+'History';
  const streams=Object.keys(raw[name]?.scope?.complete??{});
  const {mapping}=relation(by,streams);
  const {scope,fields}=mappedSchemas(by,streams);
  const inputs=entries(by,streams);
  const columns={...fields};
  if (mapping.identity!=='mapping') delete columns.ref;
  const connections={};
  for (const {reader,provider} of inputs) {
    Object.assign(columns,reader.fields);
    if (!reader.connection && provider!=='vercel') connections[provider]=connectionSchema(provider);
  }
  const mappings=z.array(z.strictObject(columns)).min(1).max(8).refine(rows=>
    distinct(rows,row=>mapping.identity==='mapping'?row.ref:row.project) &&
    inputs.every(({reader})=>distinct(rows,reader.identity) && (!reader.alternate || distinct(rows,reader.alternate))));
  return z.strictObject({[name]:z.strictObject({scope,mappings,...connections})}).parse(raw)[name];
}

export function historyCollector(by,config,maxReads,deps,streams) {
  const {mappings}=config;
  const {mapping,events:definitions}=relation(by,streams);
  const inputs=entries(by,streams);
  const complete=Object.fromEntries(inputs.map(({stream})=>[stream,config.scope.complete[stream]]));
  const scope={...config.scope,complete};
  return collection({scope,minimum:mappings.length*inputs.length,
    validateTime(t) {
      if (scope.end>t) throw Error('invalid_window');
      for (const {reader} of inputs) reader.validateTime?.(scope,t);
    },
    branches:inputs.map(({source,provider,reader})=>({
      source,connection:config[provider]??{},
      connections:reader.connection?mappings.map(reader.connection):undefined,
      async read(io) {
        const batches=[];
        for (const [i,m] of mappings.entries()) {
          const client=reader.connection?await io(i):io;
          batches.push(await reader.read(client,source,m,scope));
        }
        return batches;
      },
    })),
    assemble(...results) {
      const complete={...scope.complete}, population=new Map();
      const evidence={scope:{...scope,complete}};
      function link(m,identity) {
        const mapped=mapping.identity==='mapping';
        if (!mapped && !identity) throw Error('missing_identity');
        const ref=mapped ? m.ref : 'v_'+digest([m.projectId,identity]).slice(0,32);
        if (!population.has(ref)) population.set(ref,{ref,...Object.fromEntries(mapping.dimensions.map(k=>[k,m[k]]))});
        return ref;
      }
      if (mapping.identity==='mapping') for (const m of mappings) link(m);
      inputs.forEach(({stream},i)=>{
        evidence[stream]=results[i].flatMap(({complete:covered,events},j)=>{
          if (!covered) complete[stream]=false;
          return events.map(({revision,...event})=>({...event,[by]:link(mappings[j],revision),
            ...(definitions[stream].sameRevision?{revision}:{})}));
        });
      });
      evidence[mapping.population]=[...population.values()];
      return mappedSchemas(by,streams).evidence.parse(evidence);
    },
  },maxReads,deps);
}
