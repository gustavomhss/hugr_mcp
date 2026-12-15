import { diagnoseProjection } from './diagnose.mjs';
import { inferKeys as completeKeys } from './keys.mjs';
import {expandMetrics} from './shorthand.mjs';
import { z } from 'zod';
import { diagnosticContracts } from '../../composition/contracts.mjs';
import { catalogEntry } from '../catalog/diagnostics.mjs';
import { portable } from '../catalog/portable.mjs';
import { invalid, compositionError } from './diagnostics.mjs';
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
export const maxColumns=24;
const pageSize=z.int().min(1).max(100);
export const outputContract=z.strictObject({
  pageSize,coverage:z.enum(['complete','verified']).optional(),auditKeys:z.boolean().optional(),
  maxRows:z.int().min(1).max(1_000_000).optional(),
  fields:z.record(name,z.enum(['string','number','boolean'])).optional(),
});
export const declaration=z.strictObject({
  operation:z.literal('compose'),inputs:definitions.optional(),from:z.array(input).min(1).max(38),
  join:z.strictObject({mode:z.literal('many_to_many'),maxRows:z.int().min(1).max(1_000_000)}).optional(),
  select:z.record(name,z.string().max(129)),limit:pageSize.optional(),output:outputContract.optional(),
});
const need=(ok,code,path,expected,hint=hints.get(code))=>{
  if (!ok) throw invalid(code,path,expected,hint);
};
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

// Apply only explicitly advertised currency contracts to the parsed copy.
// An input can also feed a different field, so its enum must already match.
function currencyPredicate(rule,format,definitions,path) {
  const canonical=code=>{
    if(!/^[A-Za-z]{3}$/.test(code)) return;
    const result=format==='lowercase'?code.toLowerCase():code.toUpperCase();
    if(format!=='BRL'||result==='BRL') return result;
  };
  const expected=format==='BRL'?'BRL':'three '+format+' ASCII letters';
  if(typeof rule.value==='string') {
    const code=canonical(rule.value);
    need(code!==undefined,'invalid_currency',path,expected,'Use the currency format published for this source.');
    rule.value=code;
  } else {
    const options=definitions[rule.value.input].enum;
    need(options.every(code=>canonical(code)===code),'invalid_currency',path+'.input',expected,
      'Declare the string input enum in this source’s currency format.');
  }
}

// Reproduce the pre-normalization plan digests in 0f1a976 benchmark receipts.
export function historicalProjection(raw) {
  return compile(raw,false);
}

// One array per alias avoids implicit products. Resolve every path and type
// before collection. Identity fields have no defaults inferred from names.
export function compileProjection(raw,{inferOutput=false,inferKeys=false,keyRelations=[]}={}) {
  const spec=inferKeys===true?completeKeys(raw,keyRelations):raw;
  try {
    return compile(expandMetrics(spec),true,inferOutput);
  } catch (error) {
    throw diagnoseProjection(error,spec,inspect);
  }
}

// Invalid declarations get an isolated pass through the same validators.
// In this mode independent failures accumulate and the pass stops before
// saving, hashing or constructing the invocation schema.
function inspect(raw,diagnosis) {
  compile(raw,true,false,diagnosis);
}

function compile(raw,normalize,inferOutput=false,diagnosis) {
  const check=(ok,code,path,expected,hint=hints.get(code))=>{
    if(!ok){
      const failure=invalid(code,path,expected,hint);
      if(!diagnosis)throw failure;
      diagnosis.record(failure);
    }
    return ok;
  };
  function attempt(validate) {
    try{return validate();}catch(error){
      if(!diagnosis)throw error;
      diagnosis.record(error);
    }
  }
  const savedInput=Object.hasOwn(raw,'contracts');
  const parsed=(savedInput?pin:declaration).safeParse(raw);
  if (!parsed.success) {
    if(!diagnosis)throw compositionError(parsed.error);
    for(const issue of parsed.error.issues)diagnosis.record(compositionError(parsed.error,issue));
    return;
  }
  const pinned=savedInput?parsed.data:null;
  const intent=pinned?.intent??parsed.data;
  check(intent.from.length>=2 || portable.has(intent.from[0].source),'missing_input','from',
    'at least two diagnostic sources or one portable capability','Add another diagnostic or use a portable capability.');
  const slots=compileInputs(intent.inputs);
  const columns=Object.entries(intent.select);
  check(!Object.hasOwn(intent.select,'trace') && columns.length>0 && columns.length<=maxColumns,'projection_size','select',
    '1 to '+maxColumns+' columns','Choose distinct column names. The name trace is reserved.');
  const contracts=diagnosticContracts(), inputs=new Map();
  const ids=[...new Set(intent.from.map(s=>s.source))];
  const used=new Set();
  function resolve(alias,path,location) {
    const item=inputs.get(alias);
    if(!check(item && Object.hasOwn(item.fields,path),'unknown_field',location,
      location.startsWith('select')?'alias.field from a declared source':'a local catalog field'))return;
    const type=item.fields[path];
    if (path.includes('[].')) {
      const rows=path.split('[]')[0];
      check(!item.rows || item.rows===rows,'ambiguous_rows',location,'one array per alias');
      item.rows=rows;
    }
    used.add(alias);
    return type;
  }
  let keyTypes;
  for (const [index,step] of intent.from.entries()) {
    const at='from['+index+']';
    const {as,source,args={},where=[],require:guards=[],on}=step;
    if(!check(!inputs.has(as),'duplicate_alias',at+'.as','a unique alias','Rename this alias and update its references in select.'))continue;
    if(!check(contracts.has(source)||portable.has(source),'unknown_source',at+'.source','a catalog ID','Copy the source ID from the catalog.'))continue;
    const {input,fields,currencyFormat}=catalogEntry(source);
    // The host may bind required scope arguments. The actual bound tool
    // validates the complete invocation before it can return an answer.
    const argumentsValid=ok=>check(ok,'invalid_arguments',at+'.args','arguments matching the source schema',
      'Check the published argument names, types, ranges and allowed values.');
    const literals={};
    for (const [key,v] of Object.entries(args)) {
      if(!argumentsValid(Object.hasOwn(input.properties,key)))continue;
      if (typeof v==='object' && !Array.isArray(v)) attempt(()=>slots.checkArgument(v.input,input.properties[key],at+'.args'));
      else literals[key]=v;
    }
    argumentsValid(z.fromJSONSchema({...input,required:[]}).safeParse(literals).success);
    inputs.set(as,{...step,fields});
    const guard=guards.findIndex(g=>g.field.includes('[]'));
    check(guard<0,'invalid_guard',at+'.require['+guard+'].field','a scalar field');
    for (const [kind,rules] of [['where',where],['require',guards]]) {
      for (const [i,rule] of rules.entries()) {
        const location=at+'.'+kind+'['+i+']';
        if(diagnosis?.rejected.has(location))continue;
        if(diagnosis&&kind==='require'&&rule.field.includes('[]')){
          check(false,'invalid_guard',location+'.field','a scalar field');
          continue;
        }
        const type=resolve(as,rule.field,location+'.field');
        if(!type)continue;
        const operand=attempt(()=>slots.predicateType(rule.value,location+'.value.input'));
        if(!operand||!check(type===operand,'invalid_predicate',location+'.value',type))continue;
        check(rule.op==='eq'||type==='number','invalid_predicate',location+'.op','eq');
        // Existing pins retain their exact original predicates and digest.
        if(normalize && !pinned && currencyFormat && rule.field==='currency')
          attempt(()=>currencyPredicate(rule,currencyFormat,intent.inputs,location+'.value'));
      }
    }
    if (portable.get(source)?.profile==='focus')
      check(guards.some(g=>g.field==='currency' && g.op==='eq' && /^[A-Z]{3}$/.test(g.value)),'currency_required',
        at+'.require','a currency guard','Require currency with op: eq and a three-letter uppercase code.');
    if (on) {
      const bad=on.findIndex(path=>!Object.hasOwn(fields,path));
      if(!check(bad<0,'unknown_key_field',at+'.on['+bad+']','a local catalog field'))continue;
      const types=on.map((path,i)=>resolve(as,path,at+'.on['+i+']'));
      if(!check(new Set(on).size===on.length && !types.includes('boolean') &&
        (!keyTypes || keyTypes.join()===types.join()),'incompatible_key',at+'.on',
        keyTypes?'distinct fields with types in order: '+keyTypes.join(', '):'distinct string or number fields'))continue;
      keyTypes=types;
    }
  }
  const projection=columns.map(([name,ref],index)=>{
    const location='select['+index+']';
    const i=ref.indexOf('.'),as=ref.slice(0,i),path=ref.slice(i+1);
    if(!check(i>0,'invalid_projection',location,'alias.field','Prefix the field with the source alias and a dot.'))return {};
    return {name,as,path,type:resolve(as,path,location)};
  });
  if(intent.output) {
    const {pageSize,maxRows,fields}=intent.output;
    check((!pinned&&intent.limit===undefined)||intent.limit===pageSize,'output_page_size','limit',
      'output.pageSize','Remove limit or match output.pageSize. join.maxRows bounds expansion across all pages.');
    check(maxRows===undefined||intent.join?.maxRows===maxRows,'output_expansion','join.maxRows',
      'output.maxRows','Use the requested expansion cap on the many-to-many join.');
    check(!fields||(diagnosis&&projection.some(c=>!c.type))||(Object.keys(fields).length===projection.length&&projection.every(c=>fields[c.name]===c.type)),
      'output_fields','select','the exact output.fields names and scalar types','Match the requested projection. Omit the automatic trace.');
    check(!intent.output.auditKeys||intent.output.coverage==='verified','output_audit_keys','output.auditKeys',
      'verified coverage','Use verified coverage to audit projected join keys or omit auditKeys.');
    if(inferOutput&&!pinned){
      // Only fill omissions after validating every explicitly supplied value.
      intent.output.fields??=Object.fromEntries(projection.map(c=>[c.name,c.type]));
      if(intent.join)intent.output.maxRows??=intent.join.maxRows;
    }
    intent.limit=pageSize;
  }
  check(intent.limit!==undefined,'invalid_composition','limit','integer from 1 to 100','Set output.pageSize or limit.');
  const steps=[...inputs.values()], keyed=steps.filter(s=>s.on);
  if(diagnosis) {
    const arrays=steps.filter(s=>s.rows);
    for(const [index,step] of intent.from.entries()){
      const item=inputs.get(step.as);
      if(item?.rows&&!item.on&&(keyed.length||arrays.length>1))
        check(false,keyed.length===1?'unpaired_key':'explicit_key_required','from['+index+'].on',
          'an on list for each joined array');
    }
    return;
  }
  const unused=steps.findIndex(s=>!used.has(s.as));
  need(unused<0,'unused_source','from['+unused+']','a referenced source','Select a field, apply a predicate or use a join key.');
  const arrays=steps.filter(s=>s.rows);
  const missing=arrays.find(s=>!s.on);
  const keyPath='from['+steps.indexOf(missing??keyed[0])+'].on';
  need(keyed.length!==1,'unpaired_key',keyPath,'matching key lists on two or more sources');
  if (intent.join) need(arrays.length>=2 && keyed.length>=2,'many_requires_keyed_arrays','join',
    'at least two keyed array sources','Use array fields with matching on lists or omit join.');
  need(keyed.length ? !missing : arrays.length<=1,'explicit_key_required',keyPath,'an on list for each joined array');
  const body={version:1,intent,contracts:digest(ids.map(id=>[id,contracts.get(id)??portable.get(id)]))};
  const saved={...body,digest:digest(body)};
  if (pinned) {
    need(pinned.contracts===body.contracts,'changed_contract','contracts','the original saved contract','Recompile the original declaration.');
    need(pinned.digest===saved.digest,'saved_digest_mismatch','digest','the original saved contract','Recompile the original declaration.');
  }
  need(Buffer.byteLength(JSON.stringify(saved,null,2))+1<=32768,'saved_query_too_large','$',
    'a saved query of at most 32768 bytes','Reduce the number of fields or inputs.');
  return {ids,steps,projection,saved,input:slots.finish()};
}
