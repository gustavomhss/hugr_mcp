// Read-only review of a compiled plan. Neither question text, host bindings,
// literal operands nor provider rows belong in a finding.
import {z} from 'zod';
import {name,reference} from '../planner/inputs.mjs';
import {measurement} from '../catalog/measurements.mjs';
import {describeAvailability} from './availability.mjs';

export const filterExpectations=z.array(z.strictObject({
  as:name,kind:z.enum(['where','require']),field:z.string().min(1).max(96),
  op:z.enum(['eq','lt','gt']),value:z.union([z.string().max(160),z.number(),z.boolean(),reference]),
})).max(38*16);

const hints={
  extra_filter:'This predicate has no matching requested condition. Check its scope, direction and operand.',
  missing_filter:'A requested condition is missing. Check the indicated position in the independent filter list.',
  unrequested_identity_check:'Aggregate ledger comparisons can use totals alone. Requiring per-job identity checks excludes those rows.',
  conflicting_data_mode:'This restriction excludes a requested data mode. Check whether a mode filter belongs in the report.',
  required_optional_evidence:'This condition depends on an optional field. Missing optional evidence may exclude the population.',
  unrequested_threshold:'This numeric condition differs from the requested threshold. Check the field, units and direction.',
};

function* predicates(intent){
  for(const {as,source,where=[],require=[]} of intent.from)
    for(const [kind,rules] of [['where',where],['require',require]])
      for(const [index,rule] of rules.entries())yield {as,source,kind,index,...rule};
}

const finding=({as,field,kind,index},code)=>({code,as,kind,index,field,hint:hints[code]});
const key=({as,kind,field,op,value})=>JSON.stringify([as,kind,field,op,value]);

// An operator can supply an exhaustive multiset of normalized conditions.
// Compare by alias, including repeated bounds and the distinction between
// a row filter and a guard that withholds the whole report.
function compareExpected(intent,filters){
  const parsed=filterExpectations.safeParse(filters);
  if(!parsed.success)return [{code:'invalid_filter_expectation',
    hint:'Provide an array of normalized conditions with as, kind, field, op and value.'}];
  const issues=[],remaining=new Map();
  for(const [i,condition] of parsed.data.entries()){
    const k=key(condition);
    if(!remaining.has(k))remaining.set(k,[]);
    remaining.get(k).push(i);
  }
  for(const predicate of predicates(intent)){
    if(remaining.get(key(predicate))?.shift()===undefined)
      issues.push(finding(predicate,'extra_filter'));
  }
  // Index only. Expected paths are independent, untrusted input.
  for(const positions of remaining.values())for(const index of positions)
    issues.push({code:'missing_filter',index,hint:hints.missing_filter});
  return issues;
}

const normalize=text=>text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
function intentSignals(text){
  const summary=/\b(?:aggregate[sd]?|agregad[oa]s?|totals?|totais|residuals?|residuos?|opening|abertura|fechamento|closing|boundary|fronteira)\b/.test(text);
  const identity=/\b(?:identitycheck|identidade|identities|identity|duplicate|duplicad[oa]s?|individual\w*|por job|per[- ]job|each job|cada job|job ids?)\b/.test(text);
  const ignoreIdentity=/\b(?:without requiring|no need for|sem exigir|nao exija) (?:\w+ ){0,3}(?:identity|identidade|per[- ]job|individual|por job)\b/.test(text);
  // A contrast or an exclusion mentioning a mode is ambiguous.
  const negated=/\b(?:ignore|exclude|avoid|without|sem|exclua|evite|nao|not|no) (?:\w+ ){0,3}(?:synthetic|live|simulated|dados)\b/.test(text);
  const synthetic=/\b(?:synthetic data|synthetic records|simulated data|dados (?:sinteticos|simulados))\b/.test(text);
  const live=/\b(?:live data|live records|dados (?:reais|ao vivo))\b/.test(text);
  const optional=/\b(?:optional (?:fields|evidence) may be (?:absent|missing)|without requiring optional (?:fields|evidence)|campos opcionais podem (?:faltar|estar ausentes)|sem exigir (?:campos|evidencias) opcionais)\b/.test(text);
  const mode=negated||synthetic===live?undefined:live;
  return {aggregate:ignoreIdentity||(summary&&!identity),optional,mode};
}

// A named comparator must identify exactly one condition in the plan.
// Ignore ranges, qualified names for other aliases and unrelated numbers.
function thresholdIssues(text,rules){
  const targets=new Map(),matches=new Map();
  for(const p of rules){
    if(typeof p.value!=='number'||p.op==='eq')continue;
    const def=measurement(p.source,p.field);
    for(const [label,factor] of [[p.field,1],[def?.metric,def?.factor]]){
      if(!label)continue;
      for(const term of new Set([label.split('.').at(-1),label,p.as+'.'+label])){
        const k=term.toLowerCase();
        targets.set(k,targets.has(k)?null:{p,factor});
      }
    }
  }
  const comparison=/\b([a-z][a-z0-9_]*(?:\[\])?(?:\.[a-z][a-z0-9_]*(?:\[\])?)*)\s*(>|<|over\b|under\b|above\b|below\b|maior que\b|menor que\b|acima de\b|abaixo de\b)\s*(-?\d+(?:[.,]\d+)?)(?![.,]\d|[\w%])/g;
  for(const [,term,direction,number] of text.matchAll(comparison)){
    const target=targets.get(term);
    if(!target)continue;
    const {p,factor}=target;
    const greater=['>','over','above','maior que','acima de'].includes(direction);
    const wrong=(p.op==='gt')!==(factor===1?greater:!greater)||p.value!==Number(number.replace(',','.'))*factor;
    matches.set(p,!matches.has(p)&&wrong);
  }
  return matches;
}

export function filterIssues(saved,{question,filters}={}){
  const intent=saved?.intent;
  if(intent?.operation!=='compose')return [];
  if(filters!==undefined)return compareExpected(intent,filters);
  if(typeof question!=='string'||question.length>16384)return [];
  const text=normalize(question),signals=intentSignals(text);
  const rules=[...predicates(intent)],thresholds=thresholdIssues(text,rules);
  const issues=[],optional=new Map();
  for(const p of rules){
    if(signals.optional&&!optional.has(p.source))
      optional.set(p.source,new Set(describeAvailability(undefined,p.source)?.optionalFields));
    const {field,op,value}=p;
    if(field==='rows[].identityCheck'&&op==='eq'&&value==='checked'&&signals.aggregate)
      issues.push(finding(p,'unrequested_identity_check'));
    else if((field==='live'||field==='synthetic')&&typeof value==='boolean'&&
      signals.mode!==undefined&&signals.mode!==(field==='live'?value:!value))
      issues.push(finding(p,'conflicting_data_mode'));
    else if(optional.get(p.source)?.has(field))
      issues.push(finding(p,'required_optional_evidence'));
    else if(thresholds.get(p))issues.push(finding(p,'unrequested_threshold'));
  }
  return issues;
}
