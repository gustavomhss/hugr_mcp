import { z } from 'zod';
import { diagnosticContracts } from '../../composition/contracts.mjs';
import { catalogEntry } from '../catalog/diagnostics.mjs';
import { portable } from '../catalog/portable.mjs';
import { digest } from './index.mjs';
import { name, reference, definitions, compileInputs } from './inputs.mjs';

const field=z.string().min(1).max(96);
const value=z.union([z.number(),z.boolean(),z.string().max(160)]);
const predicates=operand=>z.array(z.strictObject({field,op:z.enum(['eq','lt','gt']),value:operand})).min(1).max(8);
const input=z.strictObject({
  as:name,source:z.string().max(100),
  args:z.record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/),z.union([value,z.array(value).max(64),reference])).optional(),
  where:predicates(z.union([value,reference])).optional(),require:predicates(value).optional(),
  on:z.array(field).min(1).max(8).optional(),
});
const declaration=z.strictObject({
  operation:z.literal('compose'),inputs:definitions.optional(),from:z.array(input).min(1).max(38),
  join:z.strictObject({mode:z.literal('many_to_many'),maxRows:z.int().min(1).max(1_000_000)}).optional(),
  select:z.record(name,z.string().max(129)),limit:z.int().min(1).max(100),
});
const need=(ok,code)=>{if (!ok) throw TypeError(code);};
const hash=z.string().regex(/^[a-f0-9]{64}$/);
const pin=z.strictObject({version:z.literal(1),intent:declaration,contracts:hash,digest:hash});

// Never reflect host data or input values in a repair hint.
const keyHint='Declare an on list for every joined array source including the first. Each on lists only local field paths from that source. Positions match across sources. For one shared key each source lists exactly one local path.';
const hints=new Map([
  ['unknown_key_field',keyHint],['explicit_key_required',keyHint],['unpaired_key',keyHint],
  ['incompatible_key',keyHint+' Key types must match and cannot be boolean.'],
  ['ambiguous_rows','Use one row collection per alias. Add another alias for a second array.'],
  ['invalid_guard','Use scalar answer fields for require and row fields for where.'],
  ['unknown_field','Check each path against the source field list. Prefix paths with the alias only in select.'],
  ['invalid_predicate','Check operand types. Only numeric fields support gt and lt.'],
]);
export function projectionIssue(error) {
  if (!(error instanceof TypeError) || !hints.has(error.message)) return undefined;
  return {error:error.message,hint:hints.get(error.message)};
}

// One array per alias avoids implicit products. Resolve every path and type
// before collection. Identity fields have no defaults inferred from names.
export function compileProjection(raw) {
  const pinned=Object.hasOwn(raw,'contracts') ? pin.parse(raw) : null;
  const intent=pinned?.intent??declaration.parse(raw);
  need(intent.from.length>=2 || portable.has(intent.from[0].source),'missing_input');
  const slots=compileInputs(intent.inputs);
  const columns=Object.entries(intent.select);
  need(!Object.hasOwn(intent.select,'trace') && columns.length>0 && columns.length<=24,'projection_size');
  const contracts=diagnosticContracts(), inputs=new Map();
  const ids=[...new Set(intent.from.map(s=>s.source))];
  const used=new Set();
  function resolve(alias,path) {
    const item=inputs.get(alias);
    need(item && Object.hasOwn(item.fields,path),'unknown_field');
    const type=item.fields[path];
    if (path.includes('[].')) {
      const rows=path.split('[]')[0];
      need(!item.rows || item.rows===rows,'ambiguous_rows');
      item.rows=rows;
    }
    used.add(alias);
    return type;
  }
  let keyTypes;
  for (const step of intent.from) {
    const {as,source,args={},where=[],require:guards=[],on}=step;
    need(!inputs.has(as),'duplicate_alias');
    const {input,fields}=catalogEntry(source);
    // The host may bind required scope arguments. The actual bound tool
    // validates the complete invocation before it can return an answer.
    const literals={};
    for (const [key,v] of Object.entries(args)) {
      need(Object.hasOwn(input.properties,key),'invalid_arguments');
      if (typeof v==='object' && !Array.isArray(v)) slots.checkArgument(v.input,input.properties[key]);
      else literals[key]=v;
    }
    need(z.fromJSONSchema({...input,required:[]}).safeParse(literals).success,'invalid_arguments');
    if (portable.get(source)?.profile==='focus')
      need(guards.some(g=>g.field==='currency' && g.op==='eq' && /^[A-Z]{3}$/.test(g.value)),'currency_required');
    inputs.set(as,{...step,fields});
    need(guards.every(g=>!g.field.includes('[]')),'invalid_guard');
    for (const rule of [...where,...guards]) {
      const type=resolve(as,rule.field);
      need(type===slots.predicateType(rule.value) && (rule.op==='eq'||type==='number'),'invalid_predicate');
    }
    if (on) {
      need(on.every(path=>Object.hasOwn(fields,path)),'unknown_key_field');
      const types=on.map(path=>resolve(as,path));
      need(new Set(on).size===on.length && !types.includes('boolean') &&
        (!keyTypes || keyTypes.join()===types.join()),'incompatible_key');
      keyTypes=types;
    }
  }
  const projection=columns.map(([name,ref])=>{
    const i=ref.indexOf('.'),as=ref.slice(0,i),path=ref.slice(i+1);
    need(i>0,'invalid_projection');
    return {name,as,path,type:resolve(as,path)};
  });
  const steps=[...inputs.values()], keyed=steps.filter(s=>s.on);
  need(used.size===steps.length,'unused_source');
  need(keyed.length!==1,'unpaired_key');
  const arrays=steps.filter(s=>s.rows);
  if (intent.join) need(arrays.length>=2 && keyed.length>=2,'many_requires_keyed_arrays');
  need(keyed.length ? arrays.every(s=>s.on) : arrays.length<=1,'explicit_key_required');
  const body={version:1,intent,contracts:digest(ids.map(id=>[id,contracts.get(id)??portable.get(id)]))};
  const saved={...body,digest:digest(body)};
  if (pinned) {
    need(pinned.contracts===body.contracts,'changed_contract');
    need(pinned.digest===saved.digest,'saved_digest_mismatch');
  }
  need(Buffer.byteLength(JSON.stringify(saved,null,2))+1<=32768,'saved_query_too_large');
  return {ids,steps,projection,saved,input:slots.finish()};
}
