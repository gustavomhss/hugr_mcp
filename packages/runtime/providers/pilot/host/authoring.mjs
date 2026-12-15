import {describeMeasurements} from '../catalog/measurements.mjs';
// Source-only authoring grammar. Planning still checks field ownership, types,
// bindings, coverage and budgets. Generating a schema never opens a provider.
import { z } from 'zod';
import { correlationSchema, correlationContract } from '../correlation.mjs';
import { relation } from '../catalog/relations.mjs';
import { portable } from '../catalog/portable.mjs';
import { declaration, maxColumns } from '../planner/compose.mjs';
import { maxInputs,reference } from '../planner/inputs.mjs';
import { outputLimits } from '../planner/core.mjs';
import { authoringSelection } from './registry.mjs';

const json = schema => z.toJSONSchema(schema,{target:'draft-7',io:'input'});

function correlate(by,streams) {
  const {fields,questions,capabilities}=relation(by,streams);
  const [min,max]=correlationContract(by,streams).sequence.steps;
  if (streams.length<min) throw TypeError('missing_capabilities');
  const cards=capabilities.map(c=>c.measure);
  const output=z.union([
    z.strictObject({view:z.literal('summary')}),
    z.strictObject({view:z.literal('rows'),fields:z.array(z.enum(fields)).min(1).max(outputLimits.fields),
      limit:z.int().min(1).max(outputLimits.limit)}),
  ]);
  const schema=json(correlationSchema(by,streams).extend({
    operation:z.literal('correlate'),question:z.enum(questions),
    use:z.array(z.enum(cards)).min(min).max(cards.length),output:output.optional(),
  }));
  const p=schema.properties;
  p.use.uniqueItems=true;
  p.output.anyOf[1].properties.fields.uniqueItems=true;
  // Zod emits [first,later] plus an identical later schema for the rest.
  // Draft 7 can state the latter only once using additionalItems.
  p.sequence.items.length=1;
  Object.assign(p.sequence,{minItems:min,maxItems:max,
    description:'First event has no withinSeconds. Every later event requires it, relative to its predecessor.'});
  // Every distinct stream needs exactly its own card, including when the
  // host allows a subset. Retrying a stream does not add another card.
  schema.allOf=capabilities.map(({measure,requires})=>{
    const from=streams.find(key=>requires.includes(key));
    const event={properties:{sequence:{contains:{properties:{from:{const:from}}}}}};
    if (min===cards.length) return event;
    return {if:{properties:{use:{contains:{const:measure}}}},then:event,else:{not:event}};
  });
  return schema;
}

function compose(sources,historical,compact) {
  if (!sources.length) throw TypeError('missing_capabilities');
  const schema=json(declaration);
  if(historical) {
    delete schema.properties.output;
    schema.required.push('limit');
  } else {
    schema.anyOf=[{required:['limit']},{required:['output']}];
    schema.properties.output.description='Prefer pageSize for rows per page. maxRows checks join.maxRows across pages. fields checks exact column types. verified permits a verified subset for unknown row filters. Default complete. auditKeys includes selected row join keys even for exclusions.';
    schema.properties.limit.description='Legacy page size. If given must equal output.pageSize.';
  }
  const {from,inputs,select,join}=schema.properties;
  const step=from.items.properties;
  step.source.enum=sources;
  const single=sources.filter(id=>portable.has(id));
  if (!single.length) from.minItems=2;
  else if (single.length<sources.length) from.anyOf=[
    {minItems:2},{items:{properties:{source:{enum:single}}}},
  ];
  from.description='Use unique aliases. See catalog SOURCE for args and local paths. One row array per alias. Only numeric fields allow gt or lt.';
  step.require.description='Scalar fields only. All guards must pass.';
  step.require.items.properties.field.not={pattern:'\\[\\]'};
  step.where.description='All filters must match the same row.';
  if(compact){
    // As with field paths, the compiler checks membership on the actual alias.
    const metrics=sources.flatMap(source=>Object.entries(describeMeasurements({source}).measurements??{}))
      .filter(([,m])=>m.metric);
    for(const kind of ['where','require']){
      const names=metrics.filter(([field])=>kind==='where'||!field.includes('[]')).map(([,m])=>m.metric);
      if(!names.length)continue;
      const raw=step[kind].items;
      const value=kind==='require'?{type:'number'}:{anyOf:[{type:'number'},json(reference)]};
      step[kind].items={oneOf:[raw,{type:'object',additionalProperties:false,required:['metric','op','value'],
        properties:{metric:{enum:[...new Set(names)]},op:raw.properties.op,value}}]};
    }
  }
  Object.assign(step.on,{uniqueItems:true,
    description:'List local key paths on every joined array, including the first. Match by position and type. No booleans.'});
  join.description='Optional expansion for multiple matching rows on both sides. Requires keyed arrays.';
  Object.assign(select,{minProperties:1,maxProperties:maxColumns,
    description:'Map each output name to alias.path, keeping [] in row paths. trace is reserved.'});
  select.propertyNames.not={const:'trace'};
  select.additionalProperties.pattern='^[a-z][a-zA-Z0-9_]{0,31}\\..+$';
  Object.assign(inputs,{minProperties:1,maxProperties:maxInputs,
    description:'Reference each input in args or where.value. Numeric min must be at most max.'});
  for (const variant of inputs.additionalProperties.oneOf) {
    if (variant.properties.enum) variant.properties.enum.uniqueItems=true;
  }
  return schema;
}

export function authoringSchema(raw,operation,{historical=false,compact=false}={}) {
  const {entity,streams,sources}=authoringSelection(raw);
  if (operation==='correlate' && entity) return correlate(entity,streams);
  if (operation==='compose' && sources) return compose(sources,historical,compact);
  throw TypeError('wrong_host_kind');
}
