import { z } from 'zod';
import { defineObservationTool } from '../../../src/observation-tool.ts';
import { compositionFindings } from '../../composition/index.mjs';
import { demandSelection, planner } from '../../composition/planner.mjs';
import { bindPilot } from './index.mjs';
import { LIMITS, validateEvidence } from '../evidence/index.mjs';

const object = z.strictObject, count = z.int().nonnegative(), text = z.string().max(512);
const nullable = count.nullable(), amount = z.number().nullable();
const route = object({ route:text, candidateOrders:count, candidateFailed:count,
  baselineOrders:count, baselineFailed:count, excessOrders:amount });
const metrics = object({
  failedOnly:nullable, recovered:nullable, unresolved:nullable, atRiskMinor:nullable,
  candidateFailed:nullable, baselineFailed:nullable, excessOrders:amount,
  currency:text, observedFailedOnly:count, observedRecovered:count, observedUnresolved:count,
  observedAtRiskMinor:nullable, unresolvedRemainingMinor:nullable, observedOrders:count,
  classifiedOrders:count, candidateOrders:nullable, baselineOrders:nullable,
  scope:object({service:text,environment:text,start:count,end:count,cutoff:count,baseline:text,candidate:text}),
  coverage:object({declared:object({orders:z.boolean(),attempts:z.boolean(),requests:z.boolean()}),
    financialComplete:z.boolean(),linkComplete:z.boolean()}),
  counters:z.record(z.string(),count),
  routes:object({count,matched:count,unmatched:count,omitted:count,leading:text.nullable(),rows:z.array(route).max(12)}),
  issuer:object({issuer:text,orders:count,failed:count,otherOrders:count,otherFailed:count,excessOrders:amount}).nullable(),
  issuerPopulation:count,issuerGroups:count,
});
const summary = object({
  status:z.enum(['observed','partial','inconclusive']), action:text, decision:text, metrics,
  against:z.array(text), gaps:z.array(text), refs:z.array(text).max(12),
});
const cursor = z.string().regex(/^[A-Za-z0-9_-]{48}$/);
function tool(name, description, input, findings, run) {
  return [name,defineObservationTool({id:'pilot/'+name,name,description,input,findings,run})];
}
const savedName = 'smart_query_saved';

function reportRegistry(host,saved) {
  const report = host.open(saved);
  const expires = report.expiresAt ?? Date.now() + LIMITS.ttlMs;
  let closed = false;
  const close = () => { closed = true; report.close?.(); };
  const tools = new Map([tool(savedName,'Review the selected checkout snapshot, coverage and decision.',object({}),
    summary, async () => {
      if (closed || Date.now() >= expires || Date.now() < expires - LIMITS.ttlMs) {
        close();
        throw Error('report_expired');
      }
      return report.summary;
    })]);
  if (report.page) {
    const types = {ref:text,amountMinor:count,currency:text};
    const {fields,limit} = saved.intent.output;
    const row = object(Object.fromEntries(fields.map(k=>[k,types[k]])));
    tools.set(...tool('smart_query_page','Read failed-only orders from this snapshot. Omit cursor for the first page.',
      object({cursor:cursor.optional()}),object({rows:z.array(row).max(limit),next:cursor.nullable(),
        returned:count,total:nullable,complete:z.boolean()}),async args=>report.page(args.cursor)));
  }
  return { tools, close };
}

// Host input is private. A client invoking a reviewed declaration cannot edit
// the requested fields, provider selection, predicates or read allowance.
function bindSelection(raw) {
  const linked = Object.hasOwn(raw,'evidence');
  const config = linked ? object({
    selected:z.array(z.string()).min(1).max(38), evidence:object({
      scope:z.unknown(), orders:z.array(z.unknown()).max(LIMITS.orders).optional(),
      attempts:z.array(z.unknown()).max(LIMITS.attempts).optional(),
      requests:z.array(z.unknown()).max(LIMITS.requests).optional(),
    }),
  }).parse(raw) : demandSelection(raw);
  const selected = linked ? config.selected : config.sources.map(s=>s.id);
  const host = bindPilot({selected,evidence:linked ? config.evidence : {}});
  return { linked, host, config };
}

export function findCapabilities(raw, text) {
  const {host} = bindSelection(raw);
  return host.discover(text);
}

export function preparePilot(raw, declaration, maxReads = 0, deps = {}) {
  const { linked, host, config } = bindSelection(raw);
  const pinned = Object.hasOwn(declaration,'capabilities');
  const native = Object.hasOwn(declaration,'plan');
  const result = native ? {route:'composition',request:declaration,status:'ready'} :
    pinned ? host.reuse(declaration) : host.plan(declaration);
  if (result.status !== 'ready') return {plan:result};
  if (result.route === 'diagnostic') {
    return {plan:{route:'diagnostic',status:'direct',id:result.request.id}};
  }
  if (linked !== (result.route === 'linked')) throw TypeError('wrong_host_kind');
  const save = () => native || pinned ? structuredClone(declaration) : host.save(declaration);
  if (linked) {
    const saved = save();
    validateEvidence({question:saved.intent.question,...config.evidence});
    return {
      plan:{route:'linked',ready:true,providerReads:0,digest:saved.digest,output:saved.intent.output},
      save, open:()=>reportRegistry(host,saved),
    };
  }
  const request = structuredClone(result.request);
  const api = planner(config,maxReads,{...deps,parallel:true});
  const plan = {route:'composition',...api.plan(request)};
  if (!plan.ready) return {plan};
  return {plan,save,open() {
    const tools = new Map([tool(savedName,
      'Run the fixed composition. Each invocation collects fresh observations within the remaining session read budget.',
      object({}),object({result:compositionFindings,collected:z.array(text).max(6),providerReads:count,remainingReads:count}),
      async (_,signal)=>{
        const receipt = api.plan(request,true).receipt;
        if (!receipt) throw Error('plan_required');
        return api.execute(receipt,signal);
      })]);
    return {tools,close(){}};
  }};
}
