import { correlationContract, matches, correlationSpec } from '../correlation.mjs';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const LIMITS = Object.freeze({ orders: 20000, attempts: 80000, requests: 80000,
  pageRows: 200, pageBytes: 14000, ttlMs: 300000, summaryBytes: 14000 });
const kinds = ['orders', 'attempts', 'requests'];
const supported = ['investigate_deployment_regression', 'investigate_payment_failure'];
const questions = [...supported, 'investigate_revenue_drop', 'investigate_latency_spike',
  'investigate_incident_blast_radius', 'investigate_cost_anomaly'];
const orderFields = ['ref', 'order', 'at', 'amountMinor', 'currency'];
const attemptFields = [...orderFields, 'state', 'issuer'];
const requestFields = ['ref', 'order', 'at', 'revision', 'route'];
const pageFields = ['ref', 'amountMinor', 'currency'];
const metricNames = ['failedOnly', 'recovered', 'unresolved', 'atRiskMinor', 'candidateFailed', 'baselineFailed', 'excessOrders'];
const alias = v => typeof v === 'string' && /^[A-Za-z0-9/][A-Za-z0-9._:/-]{0,79}$/.test(v);
const natural = v => Number.isSafeInteger(v) && v >= 0;
const currency = v => typeof v === 'string' && /^[A-Z]{3}$/.test(v);
const check = (ok, code) => { if (!ok) throw new TypeError(code); };
const shape = (v, keys) => v !== null && typeof v === 'object' && !Array.isArray(v) &&
  Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const bytes = v => Buffer.byteLength(JSON.stringify(v), 'utf8');
const safe = v => v <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(v) : null;
const freeze = v => { if (v && typeof v === 'object') { Object.values(v).forEach(freeze); Object.freeze(v); } return v; };
const nullMetrics = () => Object.fromEntries(metricNames.map(k => [k, null]));

export function validateEvidence(input) {
  check(shape(input, ['question', 'scope', ...kinds]) && questions.includes(input.question), 'invalid_question_or_input');
  const { scope: s } = input;
  check(shape(s, ['service', 'environment', 'start', 'end', 'cutoff', 'currency', 'baseline', 'candidate', 'complete']) &&
    [s.service, s.environment, s.baseline, s.candidate].every(alias) && s.baseline !== s.candidate &&
    [s.start, s.end, s.cutoff].every(natural) && s.start < s.end && s.end <= s.cutoff && currency(s.currency) &&
    shape(s.complete, kinds) && kinds.every(k => typeof s.complete[k] === 'boolean'), 'invalid_scope');
  for (const k of kinds) {
    check(Array.isArray(input[k]) && input[k].length <= LIMITS[k], 'invalid_collection_size');
    const fields = k === 'orders' ? orderFields : k === 'attempts' ? attemptFields : requestFields;
    for (const r of input[k]) {
      check(shape(r, fields) && alias(r.ref) && alias(r.order) && natural(r.at), 'invalid_record');
      if (k !== 'requests') check(currency(r.currency) && natural(r.amountMinor) &&
        (k === 'orders' || r.state === 'captured' ? r.amountMinor > 0 : true), 'invalid_value');
      if (k === 'attempts') check(['failed', 'captured', 'pending'].includes(r.state) &&
        (r.issuer === null || alias(r.issuer)), 'invalid_attempt');
      if (k === 'requests') check(alias(r.route) && (r.revision === null || alias(r.revision)), 'invalid_request');
    }
  }
}

// A duplicate transport record is not a second fact. Conflicting aliases cannot
// establish any affected identity; quarantine them instead of choosing a winner.
function distinct(input, counters, bad) {
  const refs = new Map(), blocked = new Set();
  for (const k of kinds) for (const r of input[k]) {
    const prior = refs.get(r.ref);
    if (!prior) { refs.set(r.ref, { k, r }); continue; }
    if (prior.k === k && Object.keys(r).every(f => r[f] === prior.r[f])) { counters.duplicateRefs++; continue; }
    counters.conflictingRefs++; blocked.add(r.ref);
    bad[prior.k].add(prior.r.order); bad[k].add(r.order);
  }
  const result = { orders: [], attempts: [], requests: [] };
  for (const [ref, { k, r }] of refs) if (!blocked.has(ref)) result[k].push(r);
  return result;
}

function reconcile(input, records) {
  validateEvidence(input);
  const { question, scope: s } = input;
  if (!supported.includes(question)) return { summary: { status: 'inconclusive',
    decision: 'Use the existing diagnostic; this linked question is not implemented.', metrics: nullMetrics(),
    against: [], gaps: ['unsupported_linked_question'], refs: [] }, rows: [], complete: false };
  const gaps = new Set(), against = new Set(['Association is not causation; no permanent loss is established.', 'No pre-release trend or independent root-cause evidence is supplied.']);
  const counters = { duplicateRefs: 0, conflictingRefs: 0, duplicateOrders: 0, outsideOrders: 0,
    afterCutoffAttempts: 0, afterCutoffRequests: 0, orphanAttempts: 0, orphanRequests: 0,
    beforeOrderAttempts: 0, beforeOrderRequests: 0, currencyMismatches: 0, unknownRevision: 0,
    mixedRevision: 0, mixedRoute: 0, otherRevision: 0, unlinked: 0, lateRevisionLink: 0, issuerUnknown: 0,
    recoveryAmbiguous: 0, overcaptured: 0, pendingAfterFullCapture: 0, financialUnknown: 0 };
  const bad = Object.fromEntries(kinds.map(k => [k, new Set()]));
  const witnesses = new Set(), addRef = r => { if (r && witnesses.size < 12) witnesses.add(r.ref); };
  const data = distinct(input, counters, bad);
  for (const k of kinds) if (!s.complete[k]) gaps.add(k + '_incomplete');
  const orderMap = new Map(), outside = new Set();
  for (const o of data.orders) {
    if (o.at < s.start || o.at >= s.end) { counters.outsideOrders++; outside.add(o.order); continue; }
    if (orderMap.has(o.order)) { counters.duplicateOrders++; bad.orders.add(o.order); addRef(o); }
    else orderMap.set(o.order, o);
    if (o.currency !== s.currency) { counters.currencyMismatches++; bad.orders.add(o.order); addRef(o); }
  }
  for (const id of outside) if (orderMap.has(id)) { counters.duplicateOrders++; bad.orders.add(id); }
  const attemptMap = new Map(), requestMap = new Map();
  for (const k of ['attempts', 'requests']) for (const r of data[k]) {
    if (r.at > s.cutoff) { counters[k === 'attempts' ? 'afterCutoffAttempts' : 'afterCutoffRequests']++; continue; }
    const o = orderMap.get(r.order);
    if (!o) { if (!outside.has(r.order)) { counters[k === 'attempts' ? 'orphanAttempts' : 'orphanRequests']++; addRef(r); } continue; }
    if (r.at < o.at) { counters[k === 'attempts' ? 'beforeOrderAttempts' : 'beforeOrderRequests']++; bad[k].add(r.order); addRef(r); continue; }
    if (k === 'attempts' && r.currency !== s.currency) { counters.currencyMismatches++; bad.attempts.add(r.order); addRef(r); continue; }
    const map = k === 'attempts' ? attemptMap : requestMap;
    if (!map.has(r.order)) map.set(r.order, []);
    map.get(r.order).push(r);
  }
  const rows = [], routes = new Map(), issuers = new Map();
  let recovered = 0, unresolved = 0, risk = 0n, residual = 0n, eligible = 0, candidateOrders = 0, baselineOrders = 0;
  let candidateFailed = 0, baselineFailed = 0, issuerPopulation = 0, issuerFailures = 0;
  const group = (map, key) => { if (!map.has(key)) map.set(key, { orders: 0, failed: 0 }); return map.get(key); };
  for (const o of [...orderMap.values()].sort((a, b) => cmp(a.ref, b.ref))) {
    const aa = attemptMap.get(o.order) ?? [], rr = requestMap.get(o.order) ?? [];
    if (bad.orders.has(o.order) || bad.attempts.has(o.order) || !s.complete.attempts) {
      counters.financialUnknown++; addRef(o); continue;
    }
    eligible++;
    let captured = 0n, fullAt = null, firstFailure = Infinity, pending = false;
    for (const a of aa.sort((a, b) => a.at - b.at || cmp(a.ref, b.ref))) {
      if (a.state === 'failed') firstFailure = Math.min(firstFailure, a.at);
      else if (a.state === 'pending') pending = true;
      else { captured += BigInt(a.amountMinor); if (fullAt === null && captured >= BigInt(o.amountMinor)) fullAt = a.at; }
    }
    const failed = fullAt === null && captured === 0n && !pending && firstFailure !== Infinity;
    if (failed) { rows.push({ ref: o.ref, amountMinor: o.amountMinor, currency: o.currency }); risk += BigInt(o.amountMinor); addRef(o); addRef(aa.find(a => a.state === 'failed')); }
    else if (fullAt === null) { unresolved++; residual += BigInt(o.amountMinor) - captured; addRef(o); }
    else {
      if (firstFailure < fullAt) recovered++;
      else if (firstFailure === fullAt) { counters.recoveryAmbiguous++; addRef(o); }
      if (captured > BigInt(o.amountMinor)) { counters.overcaptured++; addRef(o); }
      if (pending) { counters.pendingAfterFullCapture++; addRef(o); }
    }
    const ii = new Set(aa.map(a => a.issuer));
    if (ii.size === 1 && !ii.has(null)) {
      const g = group(issuers, [...ii][0]); g.orders++; g.failed += Number(failed); issuerPopulation++; issuerFailures += Number(failed);
    } else counters.issuerUnknown++;
    if (!s.complete.requests || bad.requests.has(o.order) || !rr.length) { counters.unlinked++; addRef(o); continue; }
    if (aa.length && !rr.some(r => r.at <= aa[0].at)) { counters.lateRevisionLink++; addRef(o); addRef(rr[0]); continue; }
    const revs = new Set(rr.map(r => r.revision)), routeNames = new Set(rr.map(r => r.route));
    if (revs.has(null)) counters.unknownRevision++;
    if (revs.size > 1) counters.mixedRevision++;
    if (routeNames.size > 1) counters.mixedRoute++;
    if (revs.has(null) || revs.size !== 1 || routeNames.size !== 1) { addRef(o); rr.slice(0, 2).forEach(addRef); continue; }
    const revision = [...revs][0], route = [...routeNames][0];
    if (revision !== s.baseline && revision !== s.candidate) { counters.otherRevision++; addRef(o); continue; }
    if (records) records.push({order:o,attempts:aa,requests:rr.sort((a,b)=>a.at-b.at || cmp(a.ref,b.ref)),revision,route,
      outcome:failed?'failed_only':fullAt===null?'unresolved':firstFailure<fullAt?'recovered':'paid'});
    if (!routes.has(route)) routes.set(route, { baseline: { orders: 0, failed: 0 }, candidate: { orders: 0, failed: 0 } });
    const candidate = revision === s.candidate, g = routes.get(route)[candidate ? 'candidate' : 'baseline'];
    g.orders++; g.failed += Number(failed);
    if (candidate) { candidateOrders++; candidateFailed += Number(failed); }
    else { baselineOrders++; baselineFailed += Number(failed); }
  }
  const financialComplete = s.complete.orders && s.complete.attempts && !bad.orders.size && !bad.attempts.size && !counters.financialUnknown && !counters.orphanAttempts;
  const linkComplete = financialComplete && s.complete.requests && !bad.requests.size && !counters.orphanRequests &&
    !(counters.unlinked || counters.unknownRevision || counters.mixedRevision || counters.mixedRoute || counters.otherRevision || counters.lateRevisionLink);
  for (const [key, n] of Object.entries(counters)) if (n && !['outsideOrders', 'afterCutoffAttempts', 'afterCutoffRequests', 'duplicateRefs'].includes(key)) gaps.add(key);
  if (counters.duplicateRefs) {
    gaps.add('duplicate_references_deduplicated');
    against.add('Identical references were deduplicated.');
  }
  if (!s.complete.attempts) gaps.add('incomplete_attempts');
  if (counters.unknownRevision || counters.unlinked) gaps.add('missing_revision');
  if (linkComplete && eligible && !candidateOrders) gaps.add('no_candidate_traffic');
  if (linkComplete && eligible && !baselineOrders) gaps.add('no_baseline_traffic');
  if (counters.recoveryAmbiguous) against.add('Same-second failure and full capture do not establish recovery order.');
  if (unresolved) against.add('Pending, partially captured and unattempted orders are not terminal failures.');
  if (recovered) against.add(String(recovered) + ' classified orders recovered after an earlier failure.');
  if (baselineFailed) against.add(String(baselineFailed) + ' classified terminal failures were linked to the baseline.');
  const riskNumber = safe(risk), residualNumber = safe(residual);
  if (riskNumber === null || residualNumber === null) gaps.add('minor_sum_overflow');
  const metrics = { ...nullMetrics(), failedOnly: financialComplete ? rows.length : null,
    recovered: financialComplete && !counters.recoveryAmbiguous ? recovered : null,
    unresolved: financialComplete ? unresolved : null, atRiskMinor: financialComplete ? riskNumber : null,
    candidateFailed: linkComplete ? candidateFailed : null, baselineFailed: linkComplete ? baselineFailed : null,
    currency: s.currency, observedFailedOnly: rows.length, observedRecovered: recovered, observedUnresolved: unresolved,
    observedAtRiskMinor: riskNumber, unresolvedRemainingMinor: financialComplete ? residualNumber : null,
    observedOrders: orderMap.size, classifiedOrders: eligible,
    candidateOrders: linkComplete ? candidateOrders : null, baselineOrders: linkComplete ? baselineOrders : null,
    scope: { service: s.service, environment: s.environment, start: s.start, end: s.end, cutoff: s.cutoff, baseline: s.baseline, candidate: s.candidate },
    coverage: { declared: { ...s.complete }, financialComplete, linkComplete }, counters };
  let best = null, bestNumerator = 0n, bestDenominator = 1n, net = 0, unmatched = 0, matched = 0;
  const details = [];
  for (const [route, { candidate: c, baseline: b }] of [...routes].sort(([a], [b]) => cmp(a, b))) {
    let excess = null;
    if (c.orders && b.orders) {
      matched++;
      const n = BigInt(c.failed) * BigInt(b.orders) - BigInt(b.failed) * BigInt(c.orders), d = BigInt(b.orders);
      excess = Number(n) / Number(d); net += excess;
      if (n * bestDenominator > bestNumerator * d) { best = route; bestNumerator = n; bestDenominator = d; }
    } else { unmatched++; }
    details.push({ route, candidateOrders: c.orders, candidateFailed: c.failed, baselineOrders: b.orders, baselineFailed: b.failed,
      excessOrders: linkComplete ? excess : null });
  }
  if (!linkComplete) gaps.add('incomplete_revision_attribution');
  if (!matched || unmatched) gaps.add('unmatched_route_exposure');
  if (linkComplete && matched && !unmatched) metrics.excessOrders = net;
  if (linkComplete && matched && best === null) against.add('No matched route has higher candidate failed-only rate.');
  metrics.routes = { count: details.length, matched, unmatched, omitted: Math.max(0, details.length - 12),
    leading: linkComplete ? best : null, rows: details.sort((a, b) => (b.excessOrders ?? -Infinity) - (a.excessOrders ?? -Infinity) || cmp(a.route, b.route)).slice(0, 12) };
  let issuer = null;
  if (financialComplete && issuerPopulation === eligible) {
    for (const [id, g] of [...issuers].sort(([a], [b]) => cmp(a, b))) {
      const others = issuerPopulation - g.orders, otherFailed = issuerFailures - g.failed;
      if (!others || !g.orders) continue;
      const excess = g.failed - otherFailed * g.orders / others;
      if (excess > 0 && (!issuer || excess > issuer.excessOrders)) issuer = { issuer: id, orders: g.orders, failed: g.failed, otherOrders: others, otherFailed, excessOrders: excess };
    }
  } else gaps.add('incomplete_issuer_denominator');
  metrics.issuer = issuer;
  metrics.issuerPopulation = issuerPopulation;
  metrics.issuerGroups = issuers.size;
  if (issuer) against.add('Issuer concentration has a denominator; check authorization evidence and cohort mix independently.');
  if (issuerPopulation === eligible && issuers.size > 1 && !issuer) against.add('No issuer has an elevated failed-only rate against the remaining orders.');
  // Missing payments or a missing control take precedence over side signals.
  // Keep the action machine-readable alongside the operator explanation.
  let action = 'withhold_total';
  let decision = 'Collect missing order and attempt evidence before concluding.';
  if (!financialComplete) {
    if (rows.length) decision = 'Follow up verified failures. Withhold totals until coverage is complete.';
  } else if (question === supported[0] && (!linkComplete || !matched)) {
    action = 'withhold_revision';
    decision = !linkComplete
      ? 'Follow up verified failures; obtain served revision and route links before attribution.'
      : 'No comparable traffic on both revisions. Withhold attribution and check served traffic by route.';
  } else if (question === supported[0] && best !== null) {
    action = 'review_candidate';
    decision = 'Review the candidate on route ' + best + '; verify competing explanations before rollout changes.';
  } else if (issuer && question === supported[0]) {
    action = 'review_issuer';
    decision = 'Prioritize issuer authorization evidence for ' + issuer.issuer + ' and follow up failed-only orders.';
  } else if (rows.length) {
    action = 'follow_up_orders';
    decision = 'Follow up failed-only orders; check unresolved payments separately.';
    if (issuer) decision += ' Also review issuer authorization evidence for ' + issuer.issuer + '.';
  } else {
    action = 'check_unresolved';
    decision = 'No verified terminal failures in the classified orders; inspect unresolved evidence.';
  }
  // Even incomplete history can supply verifiable observations. Retain source
  // witnesses, without turning those observations into an exhaustive total.
  const refs = new Set();
  let hasAttempt = false, hasRequest = false;
  for (const order of orderMap.values()) {
    const a = attemptMap.get(order.order)?.[0], r = requestMap.get(order.order)?.[0];
    if (refs.size === 0 || (a && !hasAttempt) || (r && !hasRequest)) {
      refs.add(order.ref);
      if (a) { refs.add(a.ref); hasAttempt = true; }
      if (r) { refs.add(r.ref); hasRequest = true; }
    }
    if (hasAttempt && hasRequest) break;
  }
  const status = !financialComplete && !eligible && !hasAttempt ? 'inconclusive' : gaps.size ? 'partial' : 'observed';
  const summary = { status, action, decision, metrics, against: [...against].sort(), gaps: [...gaps].sort(),
    refs: [...new Set([...refs, ...witnesses])].slice(0, 12).sort() };
  check(bytes(summary) <= LIMITS.summaryBytes, 'summary_size_limit');
  return { summary, rows, complete: financialComplete };
}

export function analyze(input) { return reconcile(input).summary; }

// Reconciliation owns financial semantics and eligibility. The matcher sees
// only one validated order's events and never an account-wide cross product.
function orderCorrelation(spec, records, metrics) {
  const {scope,currency,coverage,counters} = metrics;
  const gaps = [];
  if (!coverage.financialComplete) gaps.push('incomplete_financial_coverage');
  if (!coverage.linkComplete) gaps.push('incomplete_revision_attribution');
  if (spec.outcome === 'recovered' && counters.recoveryAmbiguous) gaps.push('ambiguous_recovery');
  const complete = gaps.length===0;
  const rows = [], groups = new Map();
  let value = 0n;
  if (complete) for (const {record,trace,key} of matches(spec,records,scope)) {
    const {ref,amountMinor} = record.order;
    rows.push({ref,amountMinor,currency,revision:record.revision,route:record.route,trace});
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

// The host owns this handle, not the MCP caller. No provider I/O or persistent data.
export function openReport(input, match) {
  check(supported.includes(input?.question), 'unsupported_report_question');
  if (match) check(match.by==='order','invalid_correlation');
  const records = match ? [] : undefined;
  const base = reconcile(input,records);
  const { summary: value, rows: selectedRows, complete } = match ?
    orderCorrelation(correlationSpec(match),records,base.summary.metrics) : base;
  const allowedFields = match ? correlationContract().fields : pageFields;
  return pagedReport({summary:value,rows:selectedRows,complete},allowedFields);
}

export function pagedReport({summary:value,rows:selectedRows,complete},allowedFields) {
  check(bytes(value)<=LIMITS.summaryBytes,'summary_size_limit');
  let rows = selectedRows, secret = randomBytes(32), closed = false;
  const opened = Date.now(), expiresAt = opened + LIMITS.ttlMs;
  const summary = freeze(value), total = complete ? rows.length : null;
  const close = () => { if (!closed) { closed = true; if (Array.isArray(rows)) rows.length = 0; rows = []; secret.fill(0); secret = null; } };
  const token = (offset, fields, limit) => {
    const prefix = Buffer.alloc(4); prefix.writeUInt32BE(offset);
    const mac = createHmac('sha256', secret).update(prefix).update(JSON.stringify([fields, limit])).digest();
    return Buffer.concat([prefix, mac]).toString('base64url');
  };
  function readPage(args) {
    if (closed || Date.now() < opened || Date.now() >= expiresAt) { close(); throw new TypeError('report_closed_or_expired'); }
    check(shape(args, Object.hasOwn(args ?? {}, 'cursor') ? ['fields', 'limit', 'cursor'] : ['fields', 'limit']), 'invalid_page_request');
    const { fields, limit, cursor } = args;
    check(Array.isArray(fields) && fields.length > 0 && fields.length <= allowedFields.length &&
      new Set(fields).size === fields.length && fields.every(f => allowedFields.includes(f)) &&
      natural(limit) && limit > 0 && limit <= LIMITS.pageRows, 'invalid_page_projection_or_limit');
    let offset = 0;
    if (Object.hasOwn(args, 'cursor')) {
      check(typeof cursor === 'string' && /^[A-Za-z0-9_-]{48}$/.test(cursor), 'invalid_cursor');
      const decoded = Buffer.from(cursor, 'base64url'); offset = decoded.readUInt32BE();
      check(offset > 0 && offset < rows.length && timingSafeEqual(Buffer.from(cursor), Buffer.from(token(offset, fields, limit))), 'invalid_cursor');
    }
    const page = { rows: [], next: null, returned: 0, total, complete };
    for (let i = offset; i < rows.length && page.rows.length < limit; i++) {
      const row=rows.at(i);
      page.rows.push(Object.fromEntries(fields.map(f => [f, f === 'trace' ? structuredClone(row[f]) : row[f]])));
      page.returned = page.rows.length;
      page.next = i + 1 < rows.length ? token(i + 1, fields, limit) : null;
      if (bytes(page) > LIMITS.pageBytes) { page.rows.pop(); page.returned--; page.next = token(i, fields, limit); break; }
    }
    check(page.returned > 0 || page.next === null, 'page_size_limit');
    return page;
  }
  return Object.freeze({ summary, expiresAt, readPage, close });
}
