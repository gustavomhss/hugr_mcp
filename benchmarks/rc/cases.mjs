// Synthetic case, designed independently of the bundled demo and Utility48.
const start = 1710000000, split = start + 180, end = start + 360;
const service = "tickets", environment = "prod";
const scope = { service, environment, start, end };
const records = (id, data, query) => ({ id, data, query });

const payments = records("stripe/payment_failure_triage", {
  coveredFrom: start, coveredThrough: end, ordersComplete: true, eventsComplete: true,
  orders: ["p", "q", "r", "s"].map((order, i) => ({ order, createdAt: start + 10 + i })),
  events: [
    ["p", 191, "failed"], ["q", 211, "failed"], ["p", 212, "succeeded"], ["r", 250, "failed"],
  ].map(([order, seconds, state], i) => ({
    order, at: start + seconds, state, event: "evt" + i, attempt: "try" + i,
  })),
}, { windowStart: start, windowEnd: end, cutoff: end });

const release = records("sentry/deploy_regression_report", {
  deployment: { environment, release: "jade", previous: "ruby", start: split, end },
  traffic: { environment, coverage: "complete", counters: [
    ["reserve", "jade", 240, 12], ["reserve", "ruby", 400, 4],
    ["seats", "jade", 400, 4], ["seats", "ruby", 300, 9],
    ["coupon", "jade", 25, 5],
  ].map(([route, version, requests, withError]) => ({ route, version, requests, withError, start: split, end })) },
}, { release: "jade", environment });

const logs = records("aws-cloudwatch/log_error_investigation", {
  scopeAlias: "east", service, start, end, coverage: "complete", gaps: [],
  events: [
    [55, "Lock", "o1"], [160, "Tax", "o2"], [180, "Lock", "o3"],
    [205, "Lock", "o3"], [213, "Lock", "o4"], [229, "Seat", "o4"],
  ].map(([seconds, code, orderAlias], i) => ({
    id: "log" + i, at: start + seconds, code, orderAlias, operation: "write",
  })),
}, { service, changeAt: split });

const builds = records("vercel/deployment_failure_triage", {
  project: service, from: start, through: end - 1, coverage: "complete",
  attempts: [
    ["sun", 100, "failed"], ["sky", 132, "failed"], ["sun", 150, "succeeded"],
    ["sky", 164, "succeeded", "preview"], ["fog", 222, "failed"], ["fog", 227, "failed"],
  ].map(([revision, seconds, outcome, target = "production"], i) => ({
    revision, at: start + seconds, outcome, target, id: "run" + i,
  })),
}, { project: service, start, end: end - 1 });

const latency = records("sentry/latency_spike_investigation", {
  service, coverage: "complete", upperMs: [80, 320, 760],
  histograms: [
    ["reserve", start, [0, 30, 0]], ["seats", start, [170, 0, 0]],
    ["reserve", split, [0, 3, 2]], ["seats", split, [195, 0, 0]],
  ].map(([route, start, counts]) => ({ route, start, end: start + 180, counts })),
}, { service, start, split, end });

const impacts = records("pagerduty/incident_health_snapshot", {
  mode: "current_impacts", incidentId: "P65", openedAt: split,
  observedAt: split + 33, impacted: ["holds", "ledger", "boxoffice"],
}, { incidentId: "P65" });
const monitor = "purchase";
const edge = { id: "cloudflare/incident_triage", options: {
  monitor, window: { start, end }, observations: {
    monitor, coverage: [{ start, end }], interruptionsComplete: true,
    interruptions: [{ start: start + 159, end: start + 211 }, { start: start + 245, end: start + 255 }],
  },
} };

const refunds = records("stripe/ops_charge_refund_resolver", {
  mode: "refunds_only", chargeId: "sale8", observedAt: end, currency: "usd", capturedMinor: 4960,
  rows: [["J", 1495, "confirmed"], ["K", 915, "failed"], ["L", 509, "pending"], ["M", 395, "confirmed"]]
    .map(([id, amountMinor, state]) => ({ id, amountMinor, state })),
  interruption: null,
}, { chargeId: "sale8", asOf: end });

const statement = (provider, values, complete = true) => ({
  provider, currency: "USD", baselineStart: start - 360, complete,
  lines: values.map((minor, i) => ({ id: provider + i, at: start - 300 + i * 150, minor })),
});
const revenue = statement("stripe", [21900, 13850, 18950, 12615]);
const costs = [statement("aws", [635, 985, 1975, -105]), statement("vercel", [570, 230, 355, 820]),
  statement("supabase", [410, 550, 1100, 2300], false)];
export const incident = {
  version: 1, ...scope, target: "production", sources: [payments, release, logs, builds, latency, impacts, edge],
  finance: { ...scope, statements: [revenue, ...costs] },
};
export const local = { version: 1, sources: [logs, builds, refunds].map(({ id, data }) => ({ id, data })) };

const investigate = (name, question, ...sources) => ({
  name: "investigate_" + name, args: { detail: "evidence" }, question, sources,
});
const diagnostic = (name, question, source) => ({ name, args: source.query, question, sources: [source] });
export const cases = [
  investigate("revenue_drop", "What happened to Stripe revenue between windows? Quantify both totals and change. Can payment failures explain the amount?", revenue, payments, release, builds),
  investigate("deployment_regression", "Did errors regress? Identify higher and unmatched routes, the worst matched increase in percentage points, before/after log counts and whether a production build is responsible.", release, logs, builds),
  investigate("latency_spike", "Give baseline, recent and baseline-mix recent p95 histogram bounds in ms. What changed, on which route, and how much recent time overlapped the monitor interruption?", latency, edge),
  investigate("incident_blast_radius", "Which services and how many were affected, when, and can we determine full incident scope or attribute the errors to them?", impacts, logs),
  investigate("cost_anomaly", "Rank provider spend increases by absolute delta, quantify each in USD and explain whether all providers can be ranked and whether this establishes an anomaly.", ...costs),
  investigate("payment_failure", "At cutoff count failed-only, recovered and unresolved orders. How many failed-only attempts coincided with a monitor interruption, and did it cause them?", payments, edge),
  diagnostic("cloudwatch_error_recurrence", "Which write error recurred across the change, what were its counts on either side, and how many distinct order aliases did it affect after the change? What was new?", logs),
  diagnostic("vercel_deployment_retries", "Which production revisions still failed, which recovered, and what happened on preview? Can we infer which revision served traffic?", builds),
  diagnostic("stripe_refund_reconciliation", "Give captured, confirmed, pending and failed totals in USD. Which refund IDs remain pending or failed? How much of the capture has no confirmed refund?", refunds),
];
