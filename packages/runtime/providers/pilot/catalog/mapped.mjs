// A relation can combine existing event readers only on a key they both
// supply. This is a trusted catalog, never a query-supplied schema or endpoint.
import { z } from 'zod';
import { definitions } from './definitions.mjs';

const streams = {
  deployments:{measure:'deployment_outcome',keys:['mapping','revision'],field:'outcome',values:['succeeded','failed']},
  incidents:{measure:'service_impact',keys:['mapping'],field:'event',values:['opened']},
  payments:{measure:'payment_outcome',keys:['mapping'],field:'state',values:['failed','captured']},
  traffic:{measure:'release_exposure',keys:['revision','mapping'],field:'result',values:['error','ok']},
};
const name = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/).refine(k=>!Object.hasOwn(Object.prototype,k));
const schema = z.strictObject({
  population:name,identity:z.enum(['mapping','revision']),
  dimensions:z.array(name).min(1).max(6),
  streams:z.array(z.enum(Object.keys(streams))).min(2).max(4),
  minimumStreams:z.int().min(3).max(4).optional(),
  questions:z.array(name).min(1).max(6),
  total:z.string().min(1).max(512),limits:z.string().min(1).max(512),
});
export function mappedRelation(by,raw) {
  name.parse(by);
  const binding=schema.parse(raw);
  const {population,dimensions,identity,questions,total,limits}=binding;
  const names=[by,population,...dimensions,...binding.streams,'scope','entity','ref','trace','at','outcome','event','result','organization','orders','attempts','requests'];
  if (new Set(names).size!==names.length || (identity==='revision' && !dimensions.includes('project')))
    throw TypeError('invalid_relation_fields');
  const minimum=binding.minimumStreams??binding.streams.length;
  if (minimum>binding.streams.length) throw TypeError('invalid_minimum');
  const events={};
  const capabilities=binding.streams.map((key,index)=>{
    const {measure,keys,field,values}=streams[key];
    if (!keys.includes(identity)) throw TypeError('incompatible_identity');
    const source=definitions.find(d=>d.id===measure)?.source;
    if (!source) throw TypeError('unknown_measure');
    events[key]={field,values};
    if (identity==='mapping' && keys.includes('revision') && binding.streams.includes('traffic'))
      events[key].sameRevision=true;
    return {source,measure,requires:index===0?[population,key]:[key]};
  });
  const providers=capabilities.map(c=>c.source.split('/')[0]);
  if (new Set(providers).size!==providers.length) throw TypeError('duplicate_provider');
  const suffix=population[0].toUpperCase()+population.slice(1);
  return {hostEvents:true,questions,capabilities,events,outcome:['any'],groupBy:dimensions,
    fields:['ref',...dimensions,'trace'],total,limits,
    mapping:{population,identity,dimensions,providers,minimum,selected:'selected'+suffix,matched:'matched'+suffix}};
}
