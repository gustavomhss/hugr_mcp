// Only adapters already sharing a reviewed measurement contract can be
// substituted. Matching property names on diagnostics grant no equivalence.
import { catalog } from '../../recipes.mjs';
import { signals } from '../../coincidence.mjs';

const profiles=new Map([
  ['work.completed.v1','work'],
  ['cost.selected_resource_usage_billed.v1','focus'],
  ['commerce.order.fully_paid_face_value.v1','payments'],
  ...Object.values(signals).map(s=>[s.capability,'checkout']),
]);
export const portable=new Map();
for (const [id,profile] of profiles) {
  const candidates=catalog.filter(item=>item.capability===id);
  const role=Object.keys(signals).find(k=>signals[k].capability===id);
  const semantics=({unit,grain,timeBasis,aggregation,currency})=>
    ({unit,grain,timeBasis,aggregation,currency});
  const contract=semantics(candidates[0]);
  if (candidates.length<2 || candidates.some(c=>JSON.stringify(semantics(c))!==JSON.stringify(contract)))
    throw TypeError('incompatible_provider_contracts');
  portable.set(id,{source:id,profile,role,...contract,
    providers:candidates.map(c=>c.provider),
    input:{type:'object',properties:{},additionalProperties:false},
    fields:{scope:'string',provider:'string',unit:'string',before:'number',after:'number',
      start:'number',split:'number',end:'number',synthetic:'boolean',
      ...(profile==='checkout'?{beforeCount:'number',afterCount:'number',environment:'string',route:'string'}:{}),
      ...(profile==='focus'||profile==='payments'||role==='revenue'?{currency:'string'}:{})}});
}
