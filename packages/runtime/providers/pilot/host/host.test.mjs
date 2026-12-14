import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bindPilot } from './index.mjs';
const selected = ['stripe/payment_failure_triage', 'sentry/deploy_regression_report', 'cloudflare/incident_triage'];
const example = name => JSON.parse(readFileSync(new URL('../planner/examples/'+name+'.json', import.meta.url)));
function facts() {
  const orders = ['a','b','c','d'].map(order => ({ref:'o'+order,order,at:101,amountMinor:2500,currency:'BRL'}));
  return {
    scope: {service:'shop',environment:'test',start:100,end:200,cutoff:220,currency:'BRL',
      baseline:'v1',candidate:'v2',complete:{orders:true,attempts:true,requests:true}},
    orders,
    attempts: orders.map(({order,amountMinor,currency},i) => ({ref:'a'+order,order,amountMinor,currency,
      at:115,state:i < 2 ? 'failed' : 'captured',issuer:'bank'})),
    requests: orders.map(({order},i) => ({ref:'r'+order,order,at:110,revision:i < 2 ? 'v2':'v1',route:'checkout'})),
  };
}

test('discover, save, reopen on an authorized host, page once per order', () => {
  const evidence = facts();
  const host = bindPilot({selected,evidence});
  const {cards} = host.discover('Quais pedidos ficaram sem pagamento na nova versão?');
  const intent = example('linked');
  assert.deepEqual(new Set(cards.slice(0,2).map(c=>c.id)), new Set(intent.use));
  intent.output = {view:'rows',fields:['ref'],limit:1};
  const saved = JSON.parse(JSON.stringify(host.save(intent)));
  const report = bindPilot({selected,evidence}).open(saved);
  assert.equal(report.summary.metrics.excessOrders,2);
  assert.equal(report.summary.metrics.atRiskMinor,5000);
  const first = report.page();
  assert.deepEqual(first.rows,[{ref:'oa'}]);
  assert.equal(first.total,2);
  saved.intent.output.fields.push('currency');
  evidence.attempts[1].state = 'captured';
  const second = report.page(first.next);
  assert.deepEqual(second.rows,[{ref:'ob'}]);
  assert.equal(second.next,null);
  report.close();
  assert.throws(()=>report.page(),/closed_or_expired/);
  assert.throws(()=>host.open(saved),/saved_digest_mismatch/);
});

test('reuse requires current permissions and observed collections, never example cards', () => {
  const evidence = facts();
  const host = bindPilot({selected,evidence});
  const saved = host.save(example('linked'));
  const denied = bindPilot({selected:selected.slice(1),evidence}).open(saved);
  assert.equal(denied.status,'missing');
  assert.equal(denied.request,null);
  const missing = bindPilot({selected,evidence:{...evidence,requests:undefined}}).open(saved);
  assert.deepEqual(missing.needs,['missing_collection:requests']);
  const summary = host.open(host.save({...example('linked'),output:{view:'summary'}}));
  assert.deepEqual(Object.keys(summary),['summary']);
  assert.equal(summary.summary.metrics.failedOnly,2);
});

test('the same host can route checks without pretending to have joined records', () => {
  const host = bindPilot({selected});
  const intent = example('checks');
  assert.equal(host.reuse(host.save(intent)).route,'composition');
  assert.equal(host.plan({...intent,use:intent.use.slice(0,1),checks:intent.checks.slice(0,1)}).route,'diagnostic');
  assert.deepEqual(host.plan(example('datadog-stripe-cloudflare')).needs,['missing_card:datadog_latency']);
});
