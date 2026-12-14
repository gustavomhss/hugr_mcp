import { entities, relation, correlationContract } from './relations.mjs';
import { definitions } from './definitions.mjs';

const normalize = text => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ').trim();
const contains = (text, phrase) => !!phrase && (` ${text} `).includes(` ${normalize(phrase)} `);
const matches = (text, terms) => terms.some(term => contains(text, term));
const score = (text, terms) => [...new Set(terms.map(normalize))].reduce((n, term) =>
  n + (contains(text, term) ? 4 + Math.min(3, term.split(' ').length) : 0), 0);
const sourceId = /^[a-z0-9][a-z0-9-]{0,39}\/[a-z0-9][a-z0-9_]{0,79}$/;
const capabilityId = /^[a-z][a-z0-9_]{0,63}$/;
const providerAliases = {
  datadog: ['datadog'], stripe: ['stripe'], sentry: ['sentry'], vercel: ['vercel'],
  cloudflare: ['cloudflare'], pagerduty: ['pagerduty', 'pager duty'], supabase: ['supabase'],
  'aws-cloudwatch': ['cloudwatch', 'cloud watch'], 'aws-rds': ['rds'],
};
const dimensions = {
  gross_capture_cohort: ['revenue drop', 'gross captures', 'gross revenue', 'revenue decline', 'queda de receita', 'receita caiu', 'receita bruta', 'capturas brutas', 'faturamento caiu', 'queda no faturamento'],
  checkout_starts: ['conversion', 'checkout starts', 'conversão', 'inícios de checkout', 'demanda'],
  issuer_denominator: ['issuer', 'emissor', 'banco emissor'],
  customer_identity: ['unique customers', 'affected customers', 'clientes únicos', 'clientes afetados'],
  unit_economics: ['cost per order', 'cost per completed order', 'custo por pedido'],
  order_amounts: ['at risk', 'amount at risk', 'valor em risco', 'quanto dinheiro', 'quanto em risco'],
};
const lex = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const clone = value => structuredClone(value);
const own = (obj, key) => Object.hasOwn(obj, key);
const allowedTypes = new Set(['number', 'string', 'boolean']);
const linkedSummary = Object.fromEntries(['failedOnly', 'recovered', 'unresolved', 'atRiskMinor', 'candidateFailed', 'baselineFailed', 'excessOrders'].map(k => [k, 'number']));
const linkedRows = { grain: 'failed_only_commercial_order', fields: {ref: 'string', amountMinor: 'number', currency: 'string'},
  maxRows: null, completeness: 'requires_complete_host_population_and_snapshot_paging', completeByDefault: false };

// Injectable only for isolated unit tests. Production always binds the real
// published schemas in index.mjs; a drift error is not a missing provider.
export function buildCatalog(registryIds, published, entries = definitions) {
  const registry = new Set(registryIds);
  const cards = new Map(), outputs = new Map();
  for (const d of entries) {
    if (!capabilityId.test(d.id) || cards.has(d.id) || !registry.has(d.source) || !own(published, d.source))
      throw TypeError('catalog_contract_drift');
    const { fields: actual, args } = published[d.source];
    for (const [path, type] of Object.entries(d.fields)) {
      if (!allowedTypes.has(type) || !own(actual, path) || actual[path] !== type)
        throw TypeError('catalog_contract_drift:' + d.id + ':' + path);
    }
    if (d.keys.some(key => !own(d.fields, key))) throw TypeError('catalog_key_drift:' + d.id);
    const projection = spec => {
      if (!spec) return null;
      if (actual[spec.path] !== 'array') throw TypeError('catalog_row_drift:' + d.id);
      const fields = Object.fromEntries(spec.names.split(' ').map(name => {
        const path = spec.path + '[].' + name;
        if (!own(d.fields, path)) throw TypeError('catalog_projection_drift:' + d.id);
        return [name, d.fields[path]];
      }));
      return { path: spec.path, grain: spec.grain, maxRows: spec.maxRows, fields,
        completeByDefault: false, completeness: clone(d.completeness), paging: 'not_provided_by_diagnostic' };
    };
    const requires = d.requires ?? [];
    const card = { id: d.id, source: d.source, measure: d.measure, grain: d.grain, unit: d.unit,
      clock: d.clock, keys: clone(d.keys), fields: clone(d.fields), modes: requires.length ? ['diagnostic', 'linked'] : ['diagnostic'], requires: clone(requires) };
    const correlations = entities.filter(by=>relation(by).capabilities.some(c=>
      c.measure===d.measure && c.source===d.source)).map(by=>({
        ...correlationContract(by), requiresHost:relation(by).capabilities,
      }));
    const kind = d.id === 'dependency_path' ? 'possible_link' : d.rows ? 'entity_evidence' : d.id === 'charge_capture' ? 'entity_summary' : 'aggregate';
    const summary = Object.fromEntries(Object.entries(d.fields).filter(([path]) => !path.includes('[]')));
    outputs.set(d.id, { available: true, correlations, id: d.id, source: d.source, kind, grain: d.grain, unit: d.unit, clock: d.clock,
      description: clone(d.description), input: { args: clone(args), binding: 'host_only', schema: 'v1.4_diagnostic_input' },
      summary: { fields: summary, completeness: clone(d.completeness), nullMeansUnknown: true },
      rows: projection(d.rows), groups: projection(d.groups), missing: clone(d.missing),
      linked: requires.length ? { requires: clone(requires), reportRequires: ['orders', 'attempts', 'requests'],
        summary: { fields: clone(linkedSummary), nullMeansUnknown: true }, rows: clone(linkedRows),
        availability: 'conditional_host_evidence_not_diagnostic_output' } : null });
    cards.set(d.id, { card, strong: [...d.strong], weak: [...d.weak], provider: d.source.split('/')[0] });
  }
  function outputInfo(id) {
    if (typeof id !== 'string' || !capabilityId.test(id)) throw TypeError('invalid_capability_id');
    return clone(outputs.get(id) ?? { available: false, missing: ['unknown_capability'] });
  }
  function discover(request) {
    if (!request || typeof request !== 'object' || Array.isArray(request) ||
        Object.keys(request).some(k => !['text', 'selected', 'limit'].includes(k))) throw TypeError('invalid_discovery');
    const { text, selected, limit = 5 } = request;
    if (typeof text !== 'string' || text.length > 1024 || !text.trim() || !Array.isArray(selected) || selected.length > 108 ||
        [...selected].some(id => typeof id !== 'string' || !sourceId.test(id)) || new Set(selected).size !== selected.length ||
        !Number.isInteger(limit) || limit < 1 || limit > 10) throw TypeError('invalid_discovery');
    const query = normalize(text), authorized = new Set(selected.filter(id => registry.has(id))), missing = new Set();
    if (authorized.size !== selected.length) missing.add('unknown_selected_source');
    const requestedProviders = Object.entries(providerAliases).filter(([, names]) => matches(query, names)).map(([p]) => p);
    for (const provider of requestedProviders) {
      if (![...registry].some(id => id.startsWith(provider + '/'))) missing.add('provider_unavailable:' + provider);
      else if (![...authorized].some(id => id.startsWith(provider + '/'))) missing.add('provider_not_selected:' + provider);
    }
    for (const [dimension, terms] of Object.entries(dimensions))
      if (matches(query, terms)) missing.add('requires_host_evidence:' + dimension);
    const ranked = [...cards.values()].map(e => ({ ...e, semantic: score(query, e.strong),
      weakScore: [...new Set(e.weak.map(normalize))].filter(term => contains(query, term)).length }));
    const hasSemantic = ranked.some(e => e.semantic > 0 || e.weakScore > 0);
    const eligible = ranked.map(e => ({ ...e, rank: e.semantic * 10 + e.weakScore +
      (requestedProviders.includes(e.provider) && (e.semantic || e.weakScore || !hasSemantic) ? 2 : 0) }))
      .filter(e => e.rank > 0).sort((a, b) => b.rank - a.rank || lex(a.card.id, b.card.id));
    const selectedMatches = eligible.filter(e => authorized.has(e.card.source));
    const checkoutLink = (ranked.find(e => e.card.id === 'payment_outcome')?.semantic > 0 ||
      matches(query, ['payment', 'payments', 'order', 'orders', 'pagamento', 'pagamentos', 'pedido', 'pedidos'])) &&
      (ranked.find(e => e.card.id === 'release_exposure')?.semantic > 0 ||
      matches(query, ['revision', 'release', 'version', 'deploy', 'deployment', 'versão', 'revisão']));
    if (checkoutLink) {
      missing.add('requires_host_evidence:checkout_linkage');
      for (const id of ['payment_outcome', 'release_exposure'])
        if (cards.has(id) && !authorized.has(cards.get(id).card.source)) missing.add('capability_not_selected:' + id);
    }
    for (const e of eligible.filter(e => e.semantic && !authorized.has(e.card.source))) {
      if (!selectedMatches.length || requestedProviders.includes(e.provider)) missing.add('capability_not_selected:' + e.card.id);
    }
    if (!eligible.length) missing.add('no_matching_capability');
    else if (!selectedMatches.length) missing.add('no_matching_selected_capability');
    if (selectedMatches.length > 1 && !checkoutLink &&
        (!selectedMatches.some(e => e.semantic) || selectedMatches[0].rank === selectedMatches[1].rank))
      missing.add('ambiguous_goal');
    if (selectedMatches.length > limit) missing.add('discovery_limit');
    return { cards: selectedMatches.slice(0, limit).map(e => clone(e.card)), missing: [...missing].slice(0, 16) };
  }
  // Resolve saved IDs from the same verified definitions as discovery.
  function selectedCards(selected) {
    return [...cards.values()].filter(({card}) => selected.includes(card.source))
      .map(({card}) => clone(card));
  }
  return { discover, outputInfo, selectedCards };
}
