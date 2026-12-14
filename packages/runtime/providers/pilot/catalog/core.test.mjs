import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCatalog } from './core.mjs';
import { definitions } from './definitions.mjs';

// Pure behavior harness only. These synthetic field maps do not qualify the
// actual v1.4 contracts; catalog.test.mjs binds those through the real registry.
const registry = definitions.map(d => d.source);
const published = Object.fromEntries(definitions.map(d => [d.source, {
  fields: { ...d.fields, ...Object.fromEntries([d.rows, d.groups].filter(Boolean).map(r => [r.path, 'array'])) }, args: {},
}]));
const { discover, outputInfo } = buildCatalog(registry, published);
const payment = 'stripe/payment_failure_triage';
const release = 'sentry/deploy_regression_report';
const monitor = 'cloudflare/incident_triage';
const decline = 'stripe/authorization_pattern_analysis';
const capture = 'stripe/ops_charge_refund_resolver';
const find = (text, selected = registry, limit) => discover({text, selected, ...(limit === undefined ? {} : {limit})});
const ids = result => result.cards.map(c => c.id);

test('unseen Portuguese and English checkout phrasing discover both measures and conditional linkage', () => {
  for (const q of ['Quais pedidos ficaram sem pagamento na nova versão?', 'Which unrecovered orders failed on the candidate revision?']) {
    const result = find(q, [payment, release, decline, capture]);
    assert.deepEqual(new Set(ids(result).slice(0, 2)), new Set(['payment_outcome', 'release_exposure']));
    assert.ok(result.missing.includes('requires_host_evidence:checkout_linkage'));
    const cards = Object.fromEntries(result.cards.map(c => [c.id, c]));
    assert.deepEqual(cards.payment_outcome.requires, ['orders', 'attempts']);
    assert.deepEqual(cards.release_exposure.requires, ['requests']);
    assert.deepEqual(cards.release_exposure.modes, ['diagnostic', 'linked']);
    assert.ok(!('orders[].order' in cards.release_exposure.fields));
  }
});
test('host filter, missing provider and unknown selected source cannot enlarge authorization', () => {
  const result = find('Stripe failed orders by revision', [payment]);
  assert.deepEqual(ids(result), ['payment_outcome']);
  assert.ok(result.missing.includes('capability_not_selected:release_exposure'));
  const mixed = find('Datadog latency, Stripe failed orders and Cloudflare monitor interruption', [payment, monitor, 'datadog/latency']);
  assert.deepEqual(new Set(ids(mixed)), new Set(['payment_outcome', 'monitor_interruptions']));
  assert.ok(mixed.missing.includes('provider_unavailable:datadog'));
  assert.ok(mixed.missing.includes('unknown_selected_source'));
  assert.ok(find('Sentry release regression', [payment]).missing.includes('provider_not_selected:sentry'));
});
test('ambiguous checkout, stable ties and selection permutations', () => {
  const first = find('checkout', [payment, release, decline]);
  assert.ok(first.missing.includes('ambiguous_goal'));
  assert.deepEqual(first, find('CHECKOUT', [decline, release, payment]));
  assert.equal(find('checkout', [payment, release, decline], 1).cards.length, 1);
  assert.ok(find('checkout', [payment, release, decline], 1).missing.includes('discovery_limit'));
});
test('decoy aggregates do not become order outcomes or gross revenue', () => {
  const result = find('Which failed orders have value at risk?', [payment, decline, capture]);
  assert.equal(ids(result)[0], 'payment_outcome');
  assert.ok(result.missing.includes('requires_host_evidence:order_amounts'));
  assert.ok(!('amountMinor' in result.cards[0].fields));
  assert.equal(outputInfo('card_decline_mix').rows, null);
  assert.equal(outputInfo('card_decline_mix').groups.grain, 'card_brand');
  assert.equal(outputInfo('charge_capture').grain, 'single_charge_at_cutoff');
  const revenue = find('Queda de receita por conversão', [payment, decline, capture]);
  assert.ok(revenue.missing.includes('requires_host_evidence:gross_capture_cohort'));
  assert.ok(revenue.missing.includes('requires_host_evidence:checkout_starts'));
});
test('all six decisions surface appropriate measurements and explicit gaps', () => {
  const cases = [
    ['queda de receita', 'payment_outcome'], ['regressão de deploy', 'release_exposure'],
    ['aumento de latência', 'route_latency_mix'], ['serviços afetados', 'service_impact'],
    ['aumento de custos', 'project_cost_delta'], ['pedidos não recuperados', 'payment_outcome'],
  ];
  for (const [q, id] of cases) assert.ok(ids(find(q)).includes(id), q);
  assert.equal(outputInfo('dependency_path').kind, 'possible_link');
  assert.ok(outputInfo('dependency_path').missing.includes('actual_impact'));
});
test('output separates diagnostic evidence from conditional linked report', () => {
  const p = outputInfo('payment_outcome'), r = outputInfo('release_exposure');
  assert.equal(p.kind, 'entity_evidence');
  assert.equal(p.rows.maxRows, 24);
  assert.equal(p.rows.completeByDefault, false);
  assert.equal(r.rows, null);
  assert.equal(r.groups.grain, 'route_window_version_comparison');
  assert.deepEqual(r.linked.reportRequires, ['orders', 'attempts', 'requests']);
  assert.deepEqual(r.linked.rows.fields, {ref:'string', amountMinor:'number', currency:'string'});
  assert.equal(r.linked.rows.completeByDefault, false);
  assert.ok(!Object.hasOwn(p.summary.fields, 'atRiskMinor'));
  assert.equal(p.linked.summary.fields.atRiskMinor, 'number');
  assert.equal(p.input.binding, 'host_only');
  assert.equal(p.summary.nullMeansUnknown, true);
  assert.equal(typeof p.description.pt, 'string');
  assert.equal(typeof p.description.en, 'string');
});
test('unknown input is not silently matched or echoed', () => {
  assert.deepEqual(find('xylophone quasar', [payment]), { cards: [], missing: ['no_matching_capability'] });
  assert.deepEqual(outputInfo('nonexistent'), {available: false, missing: ['unknown_capability']});
  assert.deepEqual(find('falha de pagamento', []).cards, []);
});
test('malformed or oversized requests are rejected', () => {
  for (const req of [null, [], {}, {text:'',selected:[]}, {text:'a'.repeat(1025),selected:[]},
    {text:'a',selected:[payment,payment]}, {text:'a',selected:['*']}, {text:'a',selected:[],limit:0},
    {text:'a',selected:[],limit:11}, {text:'a',selected:[],limit:1.5}, {text:'a',selected:[],extra:true}])
    assert.throws(() => discover(req), TypeError);
  assert.throws(() => outputInfo('../secret'), TypeError);
});
test('no mutation of returned metadata influences subsequent discovery', () => {
  const before = find('failed orders', [payment]);
  const changed = find('failed orders', [payment]);
  changed.cards[0].fields.foo = 'string'; changed.cards[0].requires.push('foo');
  const p = outputInfo('payment_outcome'); p.rows.fields.foo = 'number';
  assert.deepEqual(find('failed orders', [payment]), before);
  assert.ok(!Object.hasOwn(outputInfo('payment_outcome').rows.fields, 'foo'));
});
test('catalog fails closed on missing paths, wrong scalar types, rows, keys and unregistered sources', () => {
  const wrong = structuredClone(published); wrong[payment].fields.failedOnly = 'string';
  assert.throws(() => buildCatalog(registry, wrong), /catalog_contract_drift/);
  const removed = structuredClone(published); delete removed[payment].fields.failedOnly;
  assert.throws(() => buildCatalog(registry, removed), /catalog_contract_drift/);
  const rows = structuredClone(published); rows[payment].fields.orders = 'string';
  assert.throws(() => buildCatalog(registry, rows), /catalog_row_drift/);
  const changed = structuredClone(definitions); changed[0].keys.push('missing');
  assert.throws(() => buildCatalog(registry, published, changed), /catalog_key_drift/);
  assert.throws(() => buildCatalog(registry.filter(id => id !== payment), published), /catalog_contract_drift/);
});
test('short unforeseen link phrasing, no source invention, bounded UTF-8 metadata', () => {
  const linked = find('pagamentos por versão', [payment, release]);
  assert.deepEqual(new Set(ids(linked)), new Set(['payment_outcome', 'release_exposure']));
  assert.ok(linked.missing.includes('requires_host_evidence:checkout_linkage'));
  const result = find('checkout latência deploy incidente pagamentos custo dependências interrupção fila erros reembolso', registry, 10);
  assert.equal(result.cards.length, 10);
  assert.ok(Buffer.byteLength(JSON.stringify(result)) < 16000);
  for (const d of definitions) assert.ok(Buffer.byteLength(JSON.stringify(outputInfo(d.id))) < 16000);
  assert.throws(() => discover({text:'checkout',selected:new Array(1)}), TypeError);
});
