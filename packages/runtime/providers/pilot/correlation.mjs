// Only the local catalog supplies event fields and matching semantics.
import { z } from 'zod';
import { entities, relation, correlationContract } from './catalog/relations.mjs';
export { correlationContract };

const schemas = new Map(entities.map(by=>{
  const {events,outcome,groupBy} = relation(by);
  const steps = Object.entries(events).map(([from,{field,values}])=>
    z.strictObject({from:z.literal(from),[field]:z.enum(values)}));
  const first = z.discriminatedUnion('from',steps);
  const later = z.discriminatedUnion('from',steps.map(step=>
    step.extend({withinSeconds:z.int().min(1).max(30*86400)})));
  const sequence = z.tuple([first,later],later).refine(items =>
    items.length<=4 && new Set(items.map(s=>s.from)).size===steps.length);
  return [by,z.strictObject({by:z.literal(by),sequence,outcome:z.enum(outcome),groupBy:z.enum(groupBy)})];
}));
export function correlationSpec({by,sequence,outcome,groupBy}) {
  const parsed = schemas.get(by)?.safeParse({by,sequence,outcome,groupBy});
  if (!parsed?.success) throw new TypeError('invalid_correlation');
  return parsed.data;
}

function compileSteps(steps,scope,by) {
  const {events} = relation(by);
  return steps.map(step=>{
    const {field,resolve} = events[step.from];
    const filter = step[field];
    const expected = resolve==='scope' ? scope[filter] : filter;
    return {from:step.from,withinSeconds:step.withinSeconds,
      accepts:row=>filter==='any' || row[field]===expected};
  });
}

// Each stage retains one witness per reachable endpoint. A single greedy
// path loses valid retries. Pairwise joins can multiply the number of rows.
// Inputs must be sorted by time and scoped to the same entity.
function match(streams,steps) {
  let previous;
  for (const step of steps) {
    const reachable = [];
    let cursor = 0;
    for (const event of streams[step.from]) {
      if (!step.accepts(event)) continue;
      const witness = {ref:event.ref,at:event.at};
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

export function matchSequence(streams,steps,scope,by='order') {
  return match(streams,compileSteps(steps,scope,by));
}

// Bind one record to one entity before matching. Never combine streams from
// different entities or count multiple paths through the same entity twice.
export function* matches(spec,records,scope) {
  const steps = compileSteps(spec.sequence,scope,spec.by);
  for (const record of records) {
    if (spec.outcome!=='any' && record.outcome!==spec.outcome) continue;
    const trace = match(record,steps);
    if (trace) yield {record,trace,key:record[spec.groupBy]};
  }
}
