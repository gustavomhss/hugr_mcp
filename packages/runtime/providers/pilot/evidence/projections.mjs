// Only the v1.4 host-normalized snapshots, never provider configuration or native IDs.
// Partial projections are intentionally NOT complete inputs to analyze().
const alias = v => typeof v === 'string' && /^[A-Za-z0-9/][A-Za-z0-9._:/-]{0,79}$/.test(v);
const time = v => Number.isSafeInteger(v) && v >= 0;
const check = (v, code) => { if (!v) throw new TypeError(code); };

export function projectStripePayments(snapshot) {
  check(snapshot && Array.isArray(snapshot.orders) && snapshot.orders.length <= 15 &&
    Array.isArray(snapshot.events) && snapshot.events.length <= 64 && time(snapshot.coveredFrom) &&
    time(snapshot.coveredThrough) && snapshot.coveredFrom <= snapshot.coveredThrough &&
    typeof snapshot.ordersComplete === 'boolean' && typeof snapshot.eventsComplete === 'boolean', 'invalid_stripe_snapshot');
  const ids = new Map(), seen = new Set(), links = [], failedObservations = [];
  let unlinked = 0;
  for (const row of snapshot.orders) {
    check(row && alias(row.order) && time(row.createdAt) && row.createdAt >= snapshot.coveredFrom &&
      row.createdAt <= snapshot.coveredThrough && (row.commercialOrder === null || alias(row.commercialOrder)) &&
      !ids.has(row.order), 'invalid_stripe_order');
    ids.set(row.order, row);
    if (row.commercialOrder === null) unlinked++;
    else links.push({ intent: row.order, order: row.commercialOrder });
  }
  for (const e of snapshot.events) {
    const row = ids.get(e?.order);
    check(row && alias(e.attempt) && alias(e.event) && !seen.has(e.attempt) && time(e.at) &&
      e.at >= row.createdAt && e.at <= snapshot.coveredThrough && ['failed', 'pending', 'succeeded'].includes(e.state), 'invalid_stripe_event');
    seen.add(e.attempt);
    if (row.commercialOrder !== null && e.state === 'failed') failedObservations.push({ ref: e.attempt, order: row.commercialOrder, chargeCreatedAt: e.at });
  }
  return { links, failedObservations, orders: [], attempts: [], complete: { orders: false, attempts: false },
    gaps: ['commercial_order_ledger_missing', 'order_face_value_missing', 'capture_amount_and_effective_time_missing', 'issuer_missing',
      'charge_creation_is_not_state_transition', ...(unlinked ? ['commercial_order_links_missing'] : []),
      ...(!snapshot.ordersComplete || !snapshot.eventsComplete ? ['source_incomplete'] : [])] };
}

export function projectSentryDeployment(snapshot) {
  const d = snapshot?.deployment, t = snapshot?.traffic;
  check(d && t && alias(d.release) && alias(d.previous) && d.release !== d.previous && alias(d.environment) &&
    d.environment === t.environment && time(d.start) && time(d.end) && d.start < d.end &&
    ['complete', 'partial'].includes(t.coverage) && Array.isArray(t.counters) && t.counters.length <= 24, 'invalid_sentry_snapshot');
  const seen = new Set(), counters = t.counters.map(r => {
    check(r && alias(r.route) && (r.version === null || alias(r.version)) && time(r.start) && time(r.end) &&
      d.start <= r.start && r.start < r.end && r.end <= d.end && time(r.requests) && time(r.withError) && r.withError <= r.requests, 'invalid_sentry_counter');
    const key = JSON.stringify([r.route, r.version, r.start, r.end]);
    check(!seen.has(key), 'duplicate_sentry_counter'); seen.add(key);
    return { route: r.route, version: r.version, start: r.start, end: r.end, requests: r.requests, withError: r.withError };
  });
  return { counters, requests: [], complete: { requests: false }, gaps: ['order_request_identity_missing',
    'aggregate_cannot_prove_order_exposure', ...(t.coverage === 'partial' ? ['source_incomplete'] : [])] };
}

// Existing Cloudflare answer is monitor context, not request/order evidence.
export function projectCloudflareMonitor(answer) {
  const window = answer?.window;
  check(answer && alias(answer.monitor) && window && time(window.start) && time(window.end) && window.start < window.end &&
    typeof answer.interruptionsComplete === 'boolean', 'invalid_monitor_answer');
  const intervals = (rows, max) => {
    check(Array.isArray(rows) && rows.length <= max, 'invalid_monitor_intervals');
    const result = rows.map(r => {
      check(r && time(r.start) && time(r.end) && window.start <= r.start && r.start < r.end && r.end <= window.end, 'invalid_monitor_interval');
      return { start: r.start, end: r.end };
    }).sort((a, b) => a.start - b.start);
    check(result.every((r, i) => !i || r.start >= result[i - 1].end), 'overlapping_monitor_intervals');
    return result;
  };
  const coverageGaps = intervals(answer.gaps, 65), interruptions = intervals(answer.observedInterruptions, 128);
  check(!interruptions.some(r => coverageGaps.some(g => r.start < g.end && g.start < r.end)), 'interruption_outside_coverage');
  return { monitor: answer.monitor, window: { start: window.start, end: window.end }, coverageGaps, interruptions,
    interruptionsComplete: answer.interruptionsComplete, requests: [], complete: { requests: false },
    gaps: ['monitor_intervals_not_order_links', ...(!answer.interruptionsComplete || coverageGaps.length ? ['monitor_coverage_incomplete'] : [])] };
}
