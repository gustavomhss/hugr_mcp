import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, openReport, LIMITS } from './index.mjs';
import { projectStripePayments, projectSentryDeployment, projectCloudflareMonitor } from './projections.mjs';

const fields = ['ref', 'amountMinor', 'currency'];
function fixture({ baseline = 1000, candidate = 1000, baselineFailed = 3, candidateFailed = 27, recovered = 70, issuerSkew = false, linked = true } = {}) {
  const scope = { service: 'shop', environment: 'prod', start: 100, end: 200, cutoff: 300, currency: 'BRL', baseline: 'old', candidate: 'new', complete: { orders: true, attempts: true, requests: true } };
  const input = { question: 'investigate_deployment_regression', scope, orders: [], attempts: [], requests: [] };
  let recoveries = recovered;
  for (const [revision, size, failures] of [['old', baseline, baselineFailed], ['new', candidate, candidateFailed]]) {
    for (let n = 0; n < size; n++) {
      const order = revision + '-' + String(n).padStart(5, '0'), ref = 'o-' + order;
      const issuer = issuerSkew ? (n < Math.max(failures, 100) ? 'issuer-a' : 'issuer-b') : n % 2 ? 'issuer-a' : 'issuer-b';
      const base = { order, amountMinor: 10000, currency: 'BRL' };
      input.orders.push({ ...base, ref, at: 100 });
      if (linked) input.requests.push({ ref: 'r-' + order, order, at: 101, revision, route: 'checkout' });
      if (n < failures) input.attempts.push({ ...base, ref: 'a-' + order, at: 110, state: 'failed', issuer });
      else {
        if (recoveries > 0) { input.attempts.push({ ...base, ref: 'a-' + order, at: 110, state: 'failed', issuer }); recoveries--; }
        input.attempts.push({ ...base, ref: 'b-' + order, at: 250, state: 'captured', issuer });
      }
    }
  }
  return input;
}
const summary = input => analyze(input).metrics;
const small = () => fixture({ baseline: 4, candidate: 4, baselineFailed: 1, candidateFailed: 2, recovered: 1 });

test('A: 2,000 separate orders, 70 recoveries, 30 failures, BRL 3,000 at risk, 24 modeled excess', () => {
  const input = fixture(), result = analyze(input), m = result.metrics;
  assert.deepEqual([m.failedOnly, m.recovered, m.unresolved, m.atRiskMinor, m.candidateFailed, m.baselineFailed, m.excessOrders], [30, 70, 0, 300000, 27, 3, 24]);
  assert.equal(m.routes.leading, 'checkout'); assert.match(result.decision, /Review the candidate/);
  assert.equal(m.baselineOrders, 1000); assert.equal(m.candidateOrders, 1000);
  assert.deepEqual(analyze(input), result); assert.ok(result.refs.every(ref => [...input.orders, ...input.attempts, ...input.requests].some(r => r.ref === ref)));
});
test('B: equal revision rates, issuer concentration with denominator', () => {
  const r = analyze(fixture({ baselineFailed: 15, candidateFailed: 15, issuerSkew: true }));
  assert.equal(r.metrics.excessOrders, 0); assert.equal(r.metrics.issuer.issuer, 'issuer-a');
  assert.deepEqual([r.metrics.issuer.orders, r.metrics.issuer.failed, r.metrics.issuer.otherOrders, r.metrics.issuer.otherFailed], [200, 30, 1800, 0]);
  assert.match(r.decision, /issuer authorization/);
});
test('C: same payment facts with no served revision; financial decision survives', () => {
  const r = analyze(fixture({ linked: false }));
  assert.equal(r.status, 'partial'); assert.equal(r.metrics.atRiskMinor, 300000);
  assert.equal(r.metrics.excessOrders, null); assert.equal(r.metrics.candidateFailed, null);
  assert.ok(r.gaps.includes('incomplete_revision_attribution'));
  assert.match(r.decision, /obtain served revision and route links/);
});
test('unequal cohorts: rates, not raw counts; high-volume issuer alone cannot win', () => {
  const input = fixture({ baseline: 10, candidate: 20, baselineFailed: 2, candidateFailed: 4, recovered: 0 });
  for (const a of input.attempts) a.issuer = Number(a.order.slice(-5)) < (a.order.startsWith('old') ? 8 : 16) ? 'large' : 'small';
  // Balance the failure rate by assigning the last failure on each side to small.
  for (const a of input.attempts) if (a.order === 'old-00001' || a.order === 'new-00003') a.issuer = 'small';
  const m = summary(input); assert.equal(m.excessOrders, 0); assert.equal(m.routes.leading, null);
  const equal = fixture({ baseline: 10, candidate: 20, baselineFailed: 2, candidateFailed: 4, recovered: 0 });
  // 20% failure on each issuer, despite unequal volumes (5 versus 25 orders).
  for (const a of equal.attempts) a.issuer = ['old-00000', 'old-00002', 'old-00003', 'old-00004', 'old-00005'].includes(a.order) ? 'small' : 'large';
  assert.equal(summary(equal).issuer, null);
});
test('partial, late, same-second and multiple capture events are separate', () => {
  const input = small(), o = input.orders[0];
  const a = { order: o.order, currency: 'BRL', issuer: 'issuer-b' };
  input.attempts.push({ ...a, ref: 'partial', at: 299, amountMinor: 2000, state: 'captured' }, { ...a, ref: 'late', at: 301, amountMinor: 8000, state: 'captured' });
  let m = summary(input); assert.equal(m.failedOnly, 2); assert.equal(m.unresolved, 1); assert.equal(m.unresolvedRemainingMinor, 8000); assert.equal(m.counters.afterCutoffAttempts, 1);
  input.attempts.push({ ...a, ref: 'exact-cutoff', at: 300, amountMinor: 8000, state: 'captured' });
  m = summary(input); assert.equal(m.recovered, 2); assert.equal(m.unresolved, 0);
  input.attempts.find(x => x.ref === 'a-' + o.order).at = 300;
  m = summary(input); assert.equal(m.recovered, null); assert.equal(m.counters.recoveryAmbiguous, 1);
});
test('mixed revisions, absent revision, before-order requests: no invented attribution', () => {
  const input = small(); input.requests.push({ ...input.requests[0], ref: 'retry', revision: 'new', at: 150 });
  input.requests[1].revision = null; input.requests[2].at = 99;
  const m = summary(input); assert.equal(m.failedOnly, 3); assert.equal(m.candidateFailed, null);
  assert.equal(m.counters.mixedRevision, 1); assert.equal(m.counters.unknownRevision, 1); assert.equal(m.counters.beforeOrderRequests, 1);
});
test('exact duplicate does not inflate; conflicting reference and duplicate order identity quarantine', () => {
  const input = small(); input.attempts.push({ ...input.attempts[0] });
  assert.equal(summary(input).failedOnly, 3); assert.equal(summary(input).counters.duplicateRefs, 1);
  input.attempts.push({ ...input.attempts[0], state: 'captured' });
  input.orders.push({ ...input.orders[1], ref: 'ambiguous-order' });
  const m = summary(input); assert.equal(m.failedOnly, null); assert.equal(m.counters.conflictingRefs, 1); assert.equal(m.counters.duplicateOrders, 1);
  assert.equal(m.observedFailedOnly, 2);
});
test('currency mismatch and safe integer overflow do not create false money totals', () => {
  const input = small(); input.attempts[0].currency = 'USD';
  assert.equal(summary(input).atRiskMinor, null); assert.equal(summary(input).counters.currencyMismatches, 1);
  const huge = small(); for (const o of huge.orders) o.amountMinor = Number.MAX_SAFE_INTEGER;
  assert.equal(summary(huge).atRiskMinor, null); assert.ok(analyze(huge).gaps.includes('minor_sum_overflow'));
});
test('explicit coverage, complete empty and incomplete empty are distinct', () => {
  const input = small(); input.scope.complete.attempts = false;
  let r = openReport(input); assert.equal(r.summary.metrics.failedOnly, null); assert.deepEqual(r.readPage({ fields, limit: 1 }), { rows: [], next: null, returned: 0, total: null, complete: false }); r.close();
  input.scope.complete.attempts = true; input.scope.complete.orders = false;
  r = openReport(input); assert.equal(r.readPage({ fields, limit: 1 }).total, null); assert.equal(r.summary.metrics.observedFailedOnly, 3); r.close();
  input.scope.complete.orders = true; input.orders = []; input.attempts = []; input.requests = [];
  r = openReport(input); assert.equal(r.summary.metrics.failedOnly, 0); assert.equal(r.readPage({ fields, limit: 1 }).total, 0); r.close();
});
test('route mix: rank by excess on matched route, preserve unmatched denominators', () => {
  const input = small(); input.requests.filter(x => x.revision === 'new').at(-1).route = 'new-only';
  const m = summary(input); assert.equal(m.excessOrders, null); assert.equal(m.routes.unmatched, 1); assert.equal(m.routes.leading, 'checkout');
  assert.equal(m.routes.rows.find(r => r.route === 'new-only').candidateOrders, 1);
});
test('exhaustive pages, immutable snapshot, stable references, projection and cross-snapshot refusal', () => {
  const input = fixture(), r = openReport(input), another = openReport(input);
  const expected = input.orders.filter(o => input.attempts.some(a => a.order === o.order && a.state === 'failed') && !input.attempts.some(a => a.order === o.order && a.state === 'captured')).map(({ ref, amountMinor, currency }) => ({ ref, amountMinor, currency })).sort((a,b) => a.ref < b.ref ? -1 : 1);
  input.orders[0].amountMinor = 1; input.orders.reverse(); input.attempts.length = 0;
  let p = r.readPage({ fields, limit: 7 }); const rows = [...p.rows];
  assert.equal(p.total, 30); assert.equal(p.complete, true); assert.throws(() => another.readPage({ fields, limit: 7, cursor: p.next }), TypeError);
  assert.throws(() => r.readPage({ fields: ['ref'], limit: 7, cursor: p.next }), TypeError);
  assert.throws(() => r.readPage({ fields, limit: 8, cursor: p.next }), TypeError);
  assert.throws(() => r.readPage({ fields, limit: 7, cursor: p.next.slice(0, -1) + (p.next.endsWith('A') ? 'B' : 'A') }), TypeError);
  while (p.next) { p = r.readPage({ fields, limit: 7, cursor: p.next }); rows.push(...p.rows); }
  assert.deepEqual(rows, expected); assert.equal(new Set(rows.map(x => x.ref)).size, 30); assert.equal(p.returned, 2);
  assert.deepEqual(Object.keys(r.readPage({ fields: ['currency'], limit: 1 }).rows[0]), ['currency']);
  assert.throws(() => r.readPage({ fields: ['order'], limit: 1 }), TypeError); assert.throws(() => r.readPage({ fields, limit: 201 }), TypeError);
  assert.throws(() => { r.summary.metrics.failedOnly = 0; }, TypeError); r.close(); r.close(); assert.throws(() => r.readPage({ fields, limit: 7 }), TypeError); another.close();
});
test('expiry fails closed', t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000 });
  const r = openReport(small()); assert.equal(r.expiresAt, 1000 + LIMITS.ttlMs);
  t.mock.timers.tick(LIMITS.ttlMs); assert.throws(() => r.readPage({ fields, limit: 1 }), /expired/);
});
test('larger generated selection: every failed row traversable within UTF-8 bound', () => {
  const input = fixture({ baseline: 10000, candidate: 10000, baselineFailed: 3000, candidateFailed: 4000, recovered: 0 });
  for (const o of input.orders) o.ref = 'x'.repeat(60) + o.ref;
  const r = openReport(input); let p, cursor, count = 0, total = 0, previous = '';
  do { p = r.readPage({ fields, limit: 200, ...(cursor ? { cursor } : {}) }); assert.ok(Buffer.byteLength(JSON.stringify(p)) <= LIMITS.pageBytes); assert.equal(p.total, 7000); assert.ok(p.returned <= 200); for (const row of p.rows) { assert.ok(row.ref > previous); previous = row.ref; count++; total += row.amountMinor; } cursor = p.next; } while (cursor);
  assert.equal(count, 7000); assert.equal(total, r.summary.metrics.atRiskMinor); r.close();
});
test('four remaining questions abstain; malformed input and unsupported report reject', () => {
  for (const question of ['investigate_revenue_drop','investigate_latency_spike','investigate_incident_blast_radius','investigate_cost_anomaly']) { const input = { ...small(), question }; assert.equal(analyze(input).status, 'inconclusive'); assert.ok(analyze(input).gaps.includes('unsupported_linked_question')); assert.throws(() => openReport(input), TypeError); }
  const input = small(); input.scope.complete.orders = 'true'; assert.throws(() => analyze(input), TypeError);
  assert.throws(() => analyze({ ...small(), question: 'unknown' }), TypeError);
});
test('payment decision can use the same normalized facts', () => {
  const input = fixture({ baselineFailed: 15, candidateFailed: 15, issuerSkew: true }); input.question = 'investigate_payment_failure';
  assert.match(analyze(input).decision, /issuer authorization/); assert.equal(analyze(input).metrics.failedOnly, 30);
});
test('Stripe 1.4 projection links explicit commercial identity but never promotes authorization to capture', () => {
  const r = projectStripePayments({ coveredFrom: 100, coveredThrough: 300, ordersComplete: true, eventsComplete: true,
    orders: [{ order: 'intent-a', createdAt: 100, commercialOrder: 'order-x' }, { order: 'intent-b', createdAt: 100, commercialOrder: 'order-x' }, { order: 'intent-c', createdAt: 100, commercialOrder: null }],
    events: [{ order: 'intent-a', attempt: 'attempt-a', event: 'event-a', at: 110, state: 'failed' }, { order: 'intent-b', attempt: 'attempt-b', event: 'event-b', at: 200, state: 'succeeded' }] });
  assert.deepEqual(r.links, [{ intent: 'intent-a', order: 'order-x' }, { intent: 'intent-b', order: 'order-x' }]);
  assert.deepEqual(r.failedObservations, [{ ref: 'attempt-a', order: 'order-x', chargeCreatedAt: 110 }]); assert.deepEqual(r.attempts, []); assert.equal(r.complete.attempts, false);
});
test('Sentry 1.4 aggregate does not supply order identity', () => {
  const r = projectSentryDeployment({ deployment: { release: 'new', previous: 'old', environment: 'prod', start: 100, end: 200 }, traffic: { environment: 'prod', coverage: 'complete', counters: [{ route: 'checkout', version: 'new', start: 100, end: 200, requests: 100, withError: 20 }] } });
  assert.equal(r.counters[0].requests, 100); assert.deepEqual(r.requests, []); assert.equal(r.complete.requests, false);
});
test('post-failure request cannot establish initial exposure; financial result still exact', () => {
  const input = small(); input.requests[0].at = 120;
  const m = summary(input); assert.equal(m.failedOnly, 3); assert.equal(m.counters.lateRevisionLink, 1); assert.equal(m.excessOrders, null);
});
test('end-exclusive orders, pending risk and pre-order attempts', () => {
  const input = small(); const last = input.orders.at(-1); last.at = input.scope.end;
  let m = summary(input); assert.equal(m.observedOrders, 7); assert.equal(m.counters.outsideOrders, 1); assert.equal(m.failedOnly, 3);
  const first = input.orders[0]; input.attempts.push({ order: first.order, ref: 'pending', at: 120, state: 'pending', amountMinor: 10000, currency: 'BRL', issuer: 'issuer-a' });
  m = summary(input); assert.equal(m.failedOnly, 2); assert.equal(m.unresolved, 1);
  input.attempts[0].at = 99; m = summary(input); assert.equal(m.failedOnly, null); assert.equal(m.counters.beforeOrderAttempts, 1);
});
test('Cloudflare monitor projection cannot invent per-order links; Datadog absence does not erase Stripe facts', () => {
  const context = projectCloudflareMonitor({ monitor: 'checkout-monitor', window: { start: 100, end: 200 },
    gaps: [{ start: 180, end: 200 }], observedInterruptions: [{ start: 105, end: 115 }], interruptionsComplete: true });
  assert.deepEqual(context.requests, []); assert.equal(context.complete.requests, false); assert.ok(context.gaps.includes('monitor_coverage_incomplete'));
  const input = small(); input.question = 'investigate_payment_failure'; input.requests = context.requests; input.scope.complete.requests = false;
  const result = analyze(input); assert.equal(result.metrics.failedOnly, 3); assert.equal(result.metrics.candidateFailed, null); assert.equal(result.status, 'partial');
  assert.throws(() => projectCloudflareMonitor({ monitor: 'm', window: { start: 100, end: 200 }, gaps: [{ start: 110, end: 120 }], observedInterruptions: [{ start: 105, end: 115 }], interruptionsComplete: true }), TypeError);
});
