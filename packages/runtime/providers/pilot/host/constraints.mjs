import {authoringEntry as catalogEntry} from '../catalog/diagnostics.mjs';
import {portable} from '../catalog/portable.mjs';

// Only consult explicitly authorized configuration facts. No evidence reads,
// inferred defaults, provider selection or disclosure of configured values.
function scopedValue(config,source,field) {
  const mode=field==='live'||field==='synthetic';
  if(!(mode?config.publishDataModes===true:field==='currency'&&config.publishCurrency===true)) return;
  const profile=portable.get(source)?.profile;
  const options=profile?config.host.measurements?.[profile]:
    config.host.sources?.find(s=>s.id===source)?.options;
  if(mode) return typeof options?.[field]==='boolean'?options[field]:undefined;
  // These contracts expressly copy the scope currency into the answer.
  if(profile==='focus'||source.startsWith('stripe/')) {
    if(typeof options?.currency==='string') return options.currency;
  }
}

// Each predicate must hold for the same value. For a variable threshold use
// its most permissive bound. Only reject if no allowed choice could match.
function impossible(rules,inputs,allowed) {
  let min=-Infinity,max=Infinity,gt=-Infinity,lt=Infinity,integer=false;
  const refs=new Map();
  for(const {op,value} of rules) {
    const name=typeof value==='object'?value.input:undefined;
    const def=name?inputs[name]:undefined;
    if(name) {
      if(refs.has(name)&&refs.get(name)!==op) return true;
      refs.set(name,op);
    }
    if(op==='gt') gt=Math.max(gt,def?.min??value);
    else if(op==='lt') lt=Math.min(lt,def?.max??value);
    else if(typeof value==='number'||def?.min!==undefined) {
      min=Math.max(min,def?.min??value);
      max=Math.min(max,def?.max??value);
      if(def?.type==='integer') integer=true;
    } else {
      const domain=def?(def.enum??[true,false]):[value];
      allowed=allowed?allowed.filter(v=>domain.includes(v)):domain;
      if(!allowed.length) return true;
    }
  }
  if(integer) return Math.max(Math.ceil(min),Math.floor(gt)+1)>Math.min(Math.floor(max),Math.ceil(lt)-1);
  return min>max||gt>=lt||gt>=max||lt<=min;
}

// Expects a compiled, normalized declaration. Separate aliases can filter
// distinct rows of the same source, so never conflate them by source ID.
export function checkConstraints(config,intent) {
  if(intent.operation!=='compose') return;
  for(const {source,as,require=[],where=[]} of intent.from) {
    if(!require.length&&!where.length) continue;
    const {allowedValues}=catalogEntry(source);
    for(const [field,rules] of Object.entries(Object.groupBy([...require,...where],r=>r.field))) {
      if(impossible(rules,intent.inputs,allowedValues?.[field]))
        return {error:'incompatible_predicates',as,field,
          hint:'No value satisfies these predicates together. Check require, where, allowed values and input ranges. Stop if all conditions are mandatory.'};
      const known=scopedValue(config,source,field);
      if(known!==undefined&&impossible(rules,intent.inputs,[known]))
        return {error:field==='currency'?'unavailable_currency':'unavailable_data_mode',as,field,
          hint:'The authorized scope cannot supply the requested value. Stop if this condition is mandatory.'};
    }
  }
}
