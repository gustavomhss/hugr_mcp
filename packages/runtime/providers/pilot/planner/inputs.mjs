import { z } from 'zod';
import { invalid } from './diagnostics.mjs';

export const name=z.string().regex(/^[a-z][a-zA-Z0-9_]{0,31}$/).refine(k=>!Object.hasOwn(Object.prototype,k));
export const reference=z.strictObject({input:name});
const description=z.string().trim().min(1).max(160).optional();
const numeric=(type,bound)=>z.strictObject({type:z.literal(type),min:bound,max:bound,description})
  .refine(d=>d.min<=d.max);
const number=z.number().min(Number.MIN_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER);
const definition=z.discriminatedUnion('type',[
  numeric('integer',z.int()),numeric('number',number),
  z.strictObject({type:z.literal('boolean'),description}),
  z.strictObject({type:z.literal('string'),description,
    enum:z.array(z.string().min(1).max(160)).min(1).max(32).refine(a=>new Set(a).size===a.length)}),
]);
export const maxInputs=16;
export const definitions=z.record(name,definition).refine(d=>Object.keys(d).length>0 && Object.keys(d).length<=maxInputs);

function schema(d) {
  if (d.type==='string') return z.enum(d.enum);
  if (d.type==='boolean') return z.boolean();
  return (d.type==='integer'?z.int():z.number()).min(d.min).max(d.max);
}

// Slots are whole scalar values. Only the compiler's two explicit call sites
// can use them. A string never becomes a path, expression or nested object.
export function compileInputs(declared={}) {
  const used=new Set();
  const input=z.strictObject(Object.fromEntries(Object.entries(declared).map(([key,d])=>{
    const type=schema(d);
    return [key,d.description?type.describe(d.description):type];
  })));
  function use(key,path) {
    if (!Object.hasOwn(declared,key)) throw invalid('unknown_input',path,'a declared input','Reference a name declared under inputs.');
    used.add(key);
    return declared[key];
  }
  function predicateType(value,path) {
    if (typeof value!=='object') return typeof value;
    const {type}=use(value.input,path);
    return type==='integer'?'number':type;
  }
  function checkArgument(key,property,path) {
    const d=use(key,path);
    const incompatible=()=>invalid('incompatible_argument',path,'a compatible input',
      'Match the argument type and restrict every input value to its published domain.');
    // For ranges accept simple numeric bounds only. Enumerated strings
    // and booleans can be checked exhaustively against the diagnostic.
    if (d.type==='integer' || d.type==='number') {
      if (!(property.type==='number' || (property.type==='integer' && d.type==='integer')) ||
          Object.keys(property).some(k=>!['type','description','title','minimum','maximum','exclusiveMinimum','exclusiveMaximum'].includes(k)))
        throw incompatible();
    }
    const values=d.enum??(d.type==='boolean'?[true,false]:[d.min,d.max]);
    const validator=z.fromJSONSchema(property);
    if (!values.every(v=>validator.safeParse(v).success)) throw incompatible();
  }
  function finish() {
    if (used.size!==Object.keys(declared).length) throw invalid('unused_input','inputs','only referenced inputs','Use each input in args or where, or remove it.');
    return input;
  }
  return {predicateType,checkArgument,finish};
}

export function bindInputs(steps,values) {
  const scalar=v=>typeof v==='object' && !Array.isArray(v)?values[v.input]:v;
  return steps.map(step=>({...step,
    args:Object.fromEntries(Object.entries(step.args??{}).map(([k,v])=>[k,scalar(v)])),
    where:step.where?.map(rule=>({...rule,value:scalar(rule.value)})),
  }));
}
