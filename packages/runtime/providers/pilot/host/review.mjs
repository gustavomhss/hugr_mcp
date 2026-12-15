import {z} from 'zod';
import {compare} from '../../composition/v2.mjs';
import {measurement} from '../catalog/measurements.mjs';
import {name} from '../planner/inputs.mjs';

const magnitude=z.number().min(Number.MIN_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER);
const operand=z.union([magnitude,z.strictObject({input:name,negate:z.literal(true).optional()})]);
export const expectations=z.array(z.strictObject({
  metric:z.string().min(1).max(80),op:z.enum(['lt','eq','gt']),value:operand,
})).max(38*16);
const symbol={lt:'<',gt:'>',eq:'='};
const label=v=>typeof v==='object'?(v.negate?'-':'')+'$'+v.input:JSON.stringify(v);
const resolve=(v,x)=>typeof v==='object'?(v.negate?-x:x):v;
const flip=op=>({gt:'lt',lt:'gt',eq:'eq'})[op];
const scalar=x=>x===0?0:x;
const bounds=(value,inputs)=>typeof value==='object'?
  [...new Set([inputs[value.input].min,inputs[value.input].max])]:[value];

// Evaluate the same three-valued comparison used on real rows. Probe both
// edges, equality, the mirror image, zero and absent evidence without I/O.
function probes(rule,factor,inputs,expected){
  const out=[];
  for(const at of bounds(rule.value,inputs)){
    const raw=resolve(rule.value,at),target=expected?resolve(expected.value,at):raw*factor;
    const points=new Set([target-1,target,target+1,-target,raw*factor,0,null]);
    for(const x of points){
      if(x!==null&&(!Number.isFinite(x)||Math.abs(x)>Number.MAX_SAFE_INTEGER))continue;
      const value=x===null?null:scalar(factor*x);
      const matched=compare(value,rule.op,raw);
      const wanted=expected&&compare(x,expected.op,target);
      out.push({...typeof rule.value==='object'?{at}:{},metricValue:x,raw:value,matched,
        ...expected?{wanted}:{}});
    }
  }
  return out;
}

function* conditions(intent){
  for(const {as,source,where=[],require=[]} of intent.from){
    for(const [kind,rules] of [['require',require],['where',where]])for(const rule of rules){
      const def=measurement(source,rule.field);
      yield {kind,rule,field:as+'.'+rule.field,def,metric:def?.metric&&as+'.'+def.metric};
    }
  }
}

// Operates only on validated saved intents. No options, credentials, argument
// values from the private binding, or provider results enter the preview.
export function reviewIntent({intent,digest}){
  const filters=[];
  for(const {kind,rule,field,def,metric} of conditions(intent)){
    const {op,value}=rule;
    const test=field+' '+symbol[op]+' '+label(value);
    const numeric=typeof value==='number'||(typeof value==='object'&&intent.inputs[value.input].min!==undefined);
    const factor=def?.factor??1;
    const rhs=typeof value==='number'?scalar(value*factor):factor===1?value:{...value,negate:true};
    filters.push({kind,test,...def?{unit:def.unit,formula:def.formula}:{},
      ...metric?{metric,meaning:metric+' '+symbol[factor===1?op:flip(op)]+' '+label(rhs),
        positive:def.positive,negative:def.negative}:{},
      ...numeric?{examples:probes(rule,factor,intent.inputs)}:{}});
  }
  return {digest,sources:intent.from.map(({as,source,on})=>({as,source,...on?{on}:{}})),
    filters,join:intent.join??{mode:'unique'},select:intent.select,
    output:{pageSize:intent.limit,coverage:'complete',...intent.output}};
}

// Expectations come from the question or an independent operator. Never
// infer them from the predicate itself. Compare the complete multiset so a
// dropped condition or a second bound on the same metric cannot pass.
export function checkIntent({intent},raw){
  const remaining=[...expectations.parse(raw)];
  const rules=[...conditions(intent)].filter(r=>r.metric);
  const needed=Object.groupBy(rules,r=>r.metric);
  const provided=Object.groupBy(remaining,r=>r.metric);
  for(const [metric,group] of Object.entries(needed)){
    if((provided[metric]?.length??0)<group.length)return {error:'missing_expectation',metric};
  }
  for(const {rule,metric,def} of rules){
    const factor=def.factor;
    const op=factor===1?rule.op:flip(rule.op);
    const matches=v=>typeof rule.value==='number'?v===rule.value*factor:
      v.input===rule.value.input&&!!v.negate===(factor===-1);
    const i=remaining.findIndex(e=>e.metric===metric&&e.op===op&&matches(e.value));
    const expected=i>=0?remaining[i]:remaining.find(e=>e.metric===metric);
    if(!expected)return {error:'missing_expectation',metric};
    const comparable=typeof expected.value==='number'||expected.value.input===rule.value.input;
    const mismatch=comparable&&probes(rule,factor,intent.inputs,expected).find(p=>p.matched!==p.wanted);
    if(i<0||mismatch)return {error:'intent_mismatch',metric,...mismatch?{counterexample:mismatch}:{},
      hint:'Compare the requested direction and threshold with the raw formula. Correct the declaration before saving.'};
    remaining.splice(i,1);
  }
  if(remaining.length)return {error:'unexpected_expectation'};
}
