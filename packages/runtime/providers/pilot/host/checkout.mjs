// A private binding for one dedicated checkout. Only the host selects scope,
// account, project and coverage. Neither provider receives the other's IDs.
import { z } from 'zod';
import { connectionSchema } from '../../transport.mjs';
import { list } from '../../stripe.mjs';
import { logs } from '../../sentry.mjs';
import { digest } from '../planner/index.mjs';
import { validateEvidence } from '../evidence/index.mjs';

import { collection } from './collection.mjs';
import { sourcesFor } from '../catalog/relations.mjs';
export const checkoutSources = Object.freeze(sourcesFor('order'));
const [payments,deployments] = checkoutSources;
const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/);
const key = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/);
const time = z.int().min(0).max(4102444799);
const schema = z.strictObject({
  scope:z.unknown(),
  stripe:connectionSchema('stripe').extend({live:z.boolean(),dedicatedCheckout:z.literal(true)}),
  sentry:connectionSchema('sentry').extend({organization:slug,projectId:z.string().regex(/^[1-9]\d{0,19}$/),projectSlug:slug}),
});
const requireFact = valid => { if (!valid) throw Error('invalid_checkout_evidence'); };
const ref = (kind,value) => kind + digest(value).slice(0,32);

function checkWindow(s,t) {
  // Sentry's end is exclusive. Stripe's event cutoff is inclusive.
  requireFact(s.cutoff < t && s.start >= t-30*86400 && s.cutoff+1-s.start <= 14*86400);
}
export function checkoutConfig(raw) {
  const config = z.strictObject({checkout:schema}).parse(raw).checkout;
  const scope = structuredClone(config.scope);
  validateEvidence({question:'investigate_deployment_regression',scope,orders:[],attempts:[],requests:[]});
  time.parse(scope.cutoff);
  z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$/).parse(scope.service);
  key.parse(scope.environment);
  return {...config,scope};
}

const transitions = ['created','payment_failed','succeeded','processing','requires_action',
  'amount_capturable_updated','partially_funded','canceled'].map(k=>'payment_intent.'+k);

// The application binding needs transitions from a dedicated account only.
// Keep commercial identity mandatory for checkout and out of application data.
export async function paymentEvents(io,stripe,scope) {
  const attempts=await stripeAttempts(io,{stripe,scope:{start:scope.start,cutoff:scope.end-1,currency:stripe.currency}},false);
  return attempts.filter(a=>a.state!=='pending').map(({ref,at,state})=>({ref,at,state}));
}

async function stripeAttempts(io, {scope:s,stripe}, byOrder=true) {
  const events = await list(io,'/v1/events',{
    'types[]':transitions,'created[gte]':String(s.start),'created[lte]':String(s.cutoff),
  },{
    object:z.literal('event'),id:z.string().regex(/^evt_[A-Za-z0-9_]{1,128}$/),
    livemode:z.literal(stripe.live),type:z.enum(transitions),created:time,
    account:z.string().optional(),
    data:z.object({object:z.object({
      object:z.literal('payment_intent'),id:z.string().regex(/^pi_[A-Za-z0-9_]{1,128}$/),
      livemode:z.literal(stripe.live),...(byOrder?{metadata:z.object({order_id:key})}:{}),
      currency:z.literal(s.currency.toLowerCase()),amount:z.int().positive(),
      amount_received:z.int().nonnegative(),status:z.string(),
    })}),
  },800);
  // A PaymentIntent may fail repeatedly. amount_received is cumulative, so
  // count one success at most and never sum the intermediate snapshots.
  const intents = new Map(), attempts = [];
  for (const event of events) {
    const p = event.data.object;
    requireFact(event.account === undefined || event.account === stripe.connectedAccount);
    requireFact(event.created >= s.start && event.created <= s.cutoff);
    const order = byOrder ? p.metadata.order_id : undefined;
    if (!intents.has(p.id)) intents.set(p.id,{order,events:[]});
    const group = intents.get(p.id);
    requireFact(group.order === order);
    group.events.push(event);
  }
  for (const {order,events} of intents.values()) {
    let captured = false, lastTerminal = -1, pending;
    for (const e of events.sort((a,b)=>a.created-b.created)) {
      const pi = e.data.object;
      const base = {order,ref:ref('a',e.id),at:e.created,currency:s.currency,issuer:null};
      if (e.type === 'payment_intent.succeeded') {
        requireFact(!captured && pi.status === 'succeeded' && pi.amount_received > 0);
        captured = true;
        lastTerminal = e.created;
        attempts.push({...base,state:'captured',amountMinor:pi.amount_received});
      } else if (e.type === 'payment_intent.payment_failed') {
        requireFact(pi.amount_received === 0 && ['requires_payment_method','requires_source'].includes(pi.status));
        lastTerminal = e.created;
        attempts.push({...base,state:'failed',amountMinor:pi.amount});
      } else if (e.type !== 'payment_intent.created') {
        pending = {...base,state:'pending',amountMinor:pi.amount};
      }
    }
    // An unresolved transition tied with a failure at second precision is
    // ambiguous. Never call it failed-only. Creation alone is not an attempt.
    if (pending && pending.at >= lastTerminal) attempts.push(pending);
  }
  return attempts;
}

async function sentryFacts(io,{scope:s,sentry}) {
  const read = (value,fields,end) => logs({
    ...sentry, environment:s.environment,start:s.start,end,marker:'checkout_event',value,
    fields:{service:'checkout_service',order:'order_id',...fields},
  },io,800,false,s.service);
  const orders = (await read('order',{amount:'amount_minor',currency:'currency'},s.end)).map(r=>{
    requireFact(r.service === s.service && r.currency === s.currency && /^[1-9]\d{0,15}$/.test(r.amount));
    return {ref:ref('o',r.order),order:key.parse(r.order),at:r.at,amountMinor:z.int().parse(Number(r.amount)),currency:r.currency};
  });
  const requests = (await read('served',{id:'request_id',revision:'revision',route:'route'},s.cutoff+1)).map(r=>{
    requireFact(r.service === s.service);
    return {ref:ref('r',key.parse(r.id)),order:key.parse(r.order),at:r.at,revision:r.revision,route:r.route};
  });
  return {orders,requests};
}

export function checkoutCollector(config, maxReads, deps) {
  const {scope,stripe,sentry} = config;
  return collection({scope,minimum:3,validateTime:t=>checkWindow(scope,t),
    branches:[
      {source:payments,connection:stripe.connectedAccount ? {connectedAccount:stripe.connectedAccount}:{},
        read:io=>stripeAttempts(io,config)},
      {source:deployments,connection:{region:sentry.region},read:io=>sentryFacts(io,config)},
    ],
    assemble(attempts,{orders,requests}) {
      const evidence = {scope,orders,attempts,requests};
      validateEvidence({question:'investigate_deployment_regression',...evidence});
      return evidence;
    },
  },maxReads,deps);
}
