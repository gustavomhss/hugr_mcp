// The schema is shared by discovery, plan validation and saved fingerprints.
// A caller chooses facts and time bounds, never arbitrary columns or code.
import { z } from 'zod';

const outcome = ['any','failed_only','recovered','unresolved'];
const groupBy = ['revision','route'];
const fields = ['ref','amountMinor','currency','revision','route','trace'];
const request = z.strictObject({from:z.literal('requests'),revision:z.enum(['candidate','baseline','any'])});
const attempt = z.strictObject({from:z.literal('attempts'),state:z.enum(['failed','captured','pending'])});
const window = {withinSeconds:z.int().min(1).max(30*86400)};
const first = z.discriminatedUnion('from',[request,attempt]);
const later = z.discriminatedUnion('from',[request.extend(window),attempt.extend(window)]);
const sequence = z.tuple([first,later],later).refine(steps =>
  steps.length<=4 && new Set(steps.map(s=>s.from)).size===2);
const schema = z.strictObject({
  by:z.literal('order'),sequence,outcome:z.enum(outcome),groupBy:z.enum(groupBy),
});

export function correlationContract() {
  return {version:1,operation:'correlate',by:'order',sequence:{
    steps:[2,4],requiredSources:['requests','attempts'],
    requests:{revision:request.shape.revision.options.slice()},
    attempts:{state:attempt.shape.state.options.slice()},
    withinSeconds:'Each step after the first requires a gap of 1 to withinSeconds (max 2592000).',
  },outcome:[...outcome],groupBy:[...groupBy],fields:[...fields],
  total:'Distinct matched orders and original order value in minor units at the host cutoff.'};
}
export function correlationSpec({by,sequence,outcome,groupBy}) {
  const parsed = schema.safeParse({by,sequence,outcome,groupBy});
  if (!parsed.success) throw new TypeError('invalid_correlation');
  return parsed.data;
}

// Each stage retains one witness per reachable endpoint. A single greedy
// path loses valid retries. Pairwise joins can multiply the number of rows.
// Inputs must be sorted by time and scoped to the same entity.
export function matchSequence(streams, steps, scope) {
  let previous;
  for (const step of steps) {
    const reachable = [];
    let cursor = 0;
    for (const event of streams[step.from]) {
      if (step.state && event.state !== step.state) continue;
      if (step.revision && step.revision !== 'any' && event.revision !== scope[step.revision]) continue;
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

// Reconciliation owns financial semantics and eligibility. The matcher sees
// only one validated order's events and never an account-wide cross product.
export function correlationReport(spec, records, metrics) {
  const {scope,currency,coverage,counters} = metrics;
  const gaps = [];
  if (!coverage.financialComplete) gaps.push('incomplete_financial_coverage');
  if (!coverage.linkComplete) gaps.push('incomplete_revision_attribution');
  if (spec.outcome === 'recovered' && counters.recoveryAmbiguous) gaps.push('ambiguous_recovery');
  const complete = gaps.length===0;
  const rows = [], groups = new Map();
  let value = 0n;
  if (complete) for (const {order,attempts,requests,revision,route,outcome} of records) {
    if (spec.outcome !== 'any' && outcome !== spec.outcome) continue;
    const ordered = requests.slice().sort((a,b)=>a.at-b.at || (a.ref < b.ref ? -1 : 1));
    const trace = matchSequence({requests:ordered,attempts},spec.sequence,scope);
    if (!trace) continue;
    const {ref,amountMinor} = order;
    rows.push({ref,amountMinor,currency,revision,route,trace});
    const key = spec.groupBy==='revision' ? revision : route;
    const group = groups.get(key) ?? {key,orders:0,value:0n};
    group.orders++;
    group.value+=BigInt(amountMinor);
    groups.set(key,group);
    value+=BigInt(amountMinor);
  }
  const safe = n=>n<=BigInt(Number.MAX_SAFE_INTEGER) ? Number(n) : null;
  if (safe(value)===null) gaps.push('minor_sum_overflow');
  const breakdown = [...groups.values()].sort((a,b)=>b.orders-a.orders || (a.key<b.key?-1:1))
    .slice(0,12).map(g=>({key:g.key,orders:g.orders,orderValueMinor:safe(g.value)}));
  const summary = {
    status:!complete?'inconclusive':gaps.length?'partial':'observed',
    scope,currency,coverage,counters,gaps,match:spec,observedOrders:metrics.observedOrders,
    matchedOrders:complete?rows.length:null,orderValueMinor:complete?safe(value):null,
    groups:breakdown,omittedGroups:groups.size-breakdown.length,
    limits:'One order per match. Steps require increasing UTC seconds. Same-second events cannot establish sequence. Original order value does not measure loss or causation.',
  };
  return {summary,rows,complete};
}
