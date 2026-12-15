// Only the local catalog supplies event fields and matching semantics.
import { z } from 'zod';
import { entities, relation, correlationContract } from './catalog/relations.mjs';
import { invalid } from './planner/diagnostics.mjs';
export { correlationContract };

export function correlationSchema(by,streams) {
  const {events,outcome,groupBy} = relation(by,streams);
  const [minimum,maximum]=correlationContract(by,streams).sequence.steps;
  const steps = Object.entries(events).map(([from,{field,values}])=>
    z.strictObject({from:z.literal(from),[field]:z.enum(values)}));
  const first = z.discriminatedUnion('from',steps);
  const later = z.discriminatedUnion('from',steps.map(step=>
    step.extend({withinSeconds:z.int().min(1).max(30*86400)})));
  const sequence = z.tuple([first,later],later).refine(items =>
    items.length<=maximum && new Set(items.map(s=>s.from)).size>=minimum);
  return z.strictObject({by:z.literal(by),sequence,outcome:z.enum(outcome),groupBy:z.enum(groupBy)});
}
const schemas = new Map(entities.map(by=>[by,correlationSchema(by)]));
function correlationError({by,sequence,groupBy},issue) {
  const fail=(...args)=>invalid('invalid_correlation',...args);
  const choice=(path,values,input)=> {
    // Select the equivalent scalar only if it is a published catalog literal.
    const example=values.find(v=>Array.isArray(input) && input.length===1 && input[0]===v)??values[0];
    return fail(path,'one string from: '+values.join(', '),
      'Use a scalar, e.g. '+path+': '+example+'.'+(Array.isArray(input)?' Remove the list brackets.':''));
  };
  if (!issue) return choice('by',entities,by);
  const {events,outcome,groupBy:groups}=relation(by);
  const [key,i,field]=issue.path;
  if (key==='groupBy') return choice(key,groups,groupBy);
  if (key==='outcome') return choice(key,outcome);
  const streams=Object.keys(events);
  if (!Number.isInteger(i)) {
    const [min,max]=correlationContract(by).sequence.steps;
    return fail('sequence',min+' to '+max+' ordered steps',
      'Use at least '+min+' distinct streams from: '+streams.join(', ')+'.');
  }
  const path='sequence['+i+']', step=sequence[i];
  const event=streams.includes(step?.from)?events[step.from]:null;
  if (!event) return fail(path+'.from','one stream from: '+streams.join(', '),
    'Set from on each step and include the filter for that stream.');
  if (field==='withinSeconds' || (!i && issue.keys?.includes('withinSeconds')))
    return i===0 ? fail(path+'.withinSeconds','absent on the first step','Remove withinSeconds from the first step.') :
      fail(path+'.withinSeconds','integer from 1 to 2592000','Set a time bound in seconds after the previous step.');
  if (field===event.field) return fail(path+'.'+event.field,'one string from: '+event.values.join(', '),
    'Use the '+event.field+' filter for this stream.');
  return fail(path,'only from, '+event.field+(i?', withinSeconds':''),'Remove extra step properties.');
}

export function correlationSpec({by,sequence,outcome,groupBy}) {
  const parsed = schemas.get(by)?.safeParse({by,sequence,outcome,groupBy});
  if (!parsed?.success) throw correlationError({by,sequence,groupBy},parsed?.error.issues[0]);
  return parsed.data;
}

function compileSteps(steps,scope,by) {
  const {events,mapping} = relation(by);
  return steps.map(step=>{
    const {field,resolve,sameRevision} = events[step.from];
    const filter = step[field];
    const expected = resolve==='scope' ? scope[filter] : filter;
    return {from:step.from,withinSeconds:step.withinSeconds,sameRevision,provenance:mapping?.minimum>=3,
      accepts:row=>filter==='any' || row[field]===expected};
  });
}

// Each stage retains one witness per reachable endpoint. A single greedy
// path loses valid retries. Pairwise joins can multiply the number of rows.
// Inputs must be sorted by time and scoped to the same entity.
function match(streams,steps,budget) {
  let previous;
  for (const step of steps) {
    const reachable = [];
    // Repeated scans of application-wide events across distinct revisions
    // have a fixed ceiling. Never return a truncated match as definitive.
    budget.remaining-=streams[step.from].length;
    if (budget.remaining<0) throw Error('correlation_work_limit');
    let cursor = 0;
    for (const event of streams[step.from]) {
      if (!step.accepts(event)) continue;
      const witness = {ref:event.ref,at:event.at};
      if (step.provenance) witness.from=step.from;
      if (step.sameRevision) witness.revision=event.revision;
      if (!previous) {
        reachable.push([witness]);
        continue;
      }
      while (cursor < previous.length && previous[cursor].at(-1).at < event.at-step.withinSeconds) cursor++;
      const path = previous[cursor];
      if (path && path.at(-1).at < event.at) reachable.push([...path,witness]);
    }
    if (!reachable.length) return null;
    previous = reachable;
  }
  return previous[0];
}

// A service incident or payment has no commit ID. Keep its application
// stream shared, and partition only the steps with a verified revision.
// Distinct candidate paths are retained even across an intervening incident.
function matchEntity(streams,steps,budget) {
  const keyed=steps.filter(s=>s.sameRevision);
  if (keyed.length<2) return match(streams,steps,budget);
  const indices=new Map();
  for (const {from} of keyed) {
    if (indices.has(from)) continue;
    const index=new Map();
    for (const row of streams[from]) {
      if (!row.revision) throw TypeError('missing_revision');
      if (!index.has(row.revision)) index.set(row.revision,[]);
      index.get(row.revision).push(row);
    }
    indices.set(from,index);
  }
  const first=indices.get(keyed[0].from);
  for (const revision of first.keys()) {
    if (![...indices.values()].every(index=>index.has(revision))) continue;
    const candidates={...streams};
    for (const [name,index] of indices) candidates[name]=index.get(revision);
    const path=match(candidates,steps,budget);
    if (path) return path;
  }
  return null;
}

const workBudget=()=>({remaining:2_000_000});
export function matchSequence(streams,steps,scope,by='order') {
  return matchEntity(streams,compileSteps(steps,scope,by),workBudget());
}

// Bind one record to one entity before matching. Never combine streams from
// different entities or count multiple paths through the same entity twice.
export function* matches(spec,records,scope) {
  const steps = compileSteps(spec.sequence,scope,spec.by), budget=workBudget();
  for (const record of records) {
    if (spec.outcome!=='any' && record.outcome!==spec.outcome) continue;
    const trace = matchEntity(record,steps,budget);
    if (trace) yield {record,trace,key:record[spec.groupBy]};
  }
}
