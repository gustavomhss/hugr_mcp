import assert from "node:assert/strict";
import test from "node:test";
import { loadFile } from "./files.mjs";
import { investigate, investigationPlan } from "./investigations.mjs";
import { identifiers as id, project } from "./investigation-signals.mjs";
import { tasks as stripe } from "./stripe.tasks.mjs";
import { tasks as sentry } from "./tasks/sentry.examples.mjs";

const example = await loadFile(new URL("../examples/investigation.json", import.meta.url));
const { start, end } = example;
const offline = { env: {}, fetchImpl: assert.fail, run: assert.fail };
const source = (c, role) => c.sources.find(row => row.id === id[role]);
const row = (f, role) => f.evidence.find(s => s.source === id[role]);
const signal = new AbortController().signal;
async function ask(map, name, args = {}) {
  const result = await map.get("investigate_" + name).invoke(args, signal);
  assert(!result.isError, JSON.stringify(result.content));
  return result.structuredContent.findings;
}

test("six questions share a snapshot, report precise overlaps and distinguish measured impact", async () => {
  const { questions } = await investigationPlan(example);
  assert.equal(questions.length, 6);
  const registry = await investigate(example, offline);
  assert.equal(registry.size, 6);
  const revenue = await ask(registry, "revenue_drop");
  assert.equal(revenue.evidence[0].metrics.deltaMinor, -12000);
  assert.equal(revenue.overlaps.length, 2);
  assert(!revenue.overlaps.some(r => r.related === id.payments));
  const deploy = await ask(registry, "deployment_regression");
  assert.equal(row(deploy, "deployment").metrics.recovered, 1);
  assert.deepEqual(row(deploy, "deployment").labels, ["R2"]);
  assert.equal(row(deploy, "release").metrics.maxDeltaPoints, 1);
  const latency = await ask(registry, "latency_spike");
  assert.equal(row(latency, "latency").metrics.deltaMs, 800);
  assert.deepEqual(latency.overlaps.find(r => r.related === id.interruptions),
    { primary: id.latency, related: id.interruptions, start: start + 125, end: start + 160,
      count: 1, totalSeconds: 35, longest: { start: start + 125, end: start + 160, seconds: 35 } });
  const impact = await ask(registry, "incident_blast_radius");
  assert.deepEqual(row(impact, "impacts").labels, ["api", "cart"]);
  assert.equal(impact.coverage, "partial");
  const cost = await ask(registry, "cost_anomaly");
  assert.match(cost.explanation, /600 for aws/);
  const failure = await ask(registry, "payment_failure", { detail: "evidence" });
  assert.equal(row(failure, "payments").metrics.failedOnly, 1);
  assert.equal(failure.causality, "not_established");
  for (const t of registry.values()) {
    assert((await t.invoke({ service: "other" }, signal)).isError);
    assert((await t.invoke({}, AbortSignal.abort())).isError);
  }
});

test("half-open bounds, unmatched evidence and incomplete data never establish overlap", async () => {
  const c = structuredClone(example);
  source(c, "interruptions").options.observations.interruptions = [{ start, end: start + 120 }];
  source(c, "impacts").data.observedAt = end;
  source(c, "payments").data.eventsComplete = false;
  source(c, "release").data.traffic.coverage = "partial";
  const r = await investigate(c, offline);
  assert(!(await ask(r, "latency_spike")).overlaps.some(pair => pair.related === id.interruptions));
  assert.equal((await ask(r, "incident_blast_radius")).outcome, "inconclusive");
  assert.equal((await ask(r, "payment_failure")).outcome, "inconclusive");
  assert.equal((await ask(r, "deployment_regression")).coverage, "partial");
});

test("cost ranking requires comparable money and order failures do not imply lost revenue", async () => {
  const c = structuredClone(example);
  c.finance.statements[1].currency = "EUR";
  c.finance.statements[0].complete = false;
  const r = await investigate(c, offline);
  assert.equal((await ask(r, "cost_anomaly")).outcome, "inconclusive");
  assert.equal((await ask(r, "revenue_drop")).outcome, "inconclusive");
  c.finance.statements[0].complete = true;
  c.finance.statements[0].lines[1].minor = 30000;
  const unchanged = await investigate(c, offline);
  assert.equal((await ask(unchanged, "revenue_drop")).outcome, "not_observed");
  assert.equal((await ask(unchanged, "payment_failure")).outcome, "observed");
});

test("reject mixed scope, duplicate lines, unused sources and unauthorized query fields", async () => {
  for (const change of [
    c => { c.environment = "staging"; },
    c => { c.finance.service = "other"; },
    c => { c.finance.statements[0].baselineStart++; },
    c => { const a = c.finance.statements[1].lines; a.push(a[0]); },
    c => { c.finance.statements[2].lines[1].at = end; },
    c => { c.sources.push(c.sources[0]); },
    c => { c.questions = ["investigate_payment_failure"]; },
    c => { source(c, "errors").query.credential = "arbitrary"; },
  ]) {
    const c = structuredClone(example);
    change(c);
    await assert.rejects(investigate(c, offline));
  }
});

test("payment and issue collectors read once, preserve recoveries, and isolate denial", async () => {
  const order = stripe[id.payments], issue = sentry[id.event];
  const c = { version: 1, service: "shop", environment: "test", start: order.now - 300, end: order.now,
    sources: [{ id: id.payments, options: order.options },
      { id: id.event, options: issue.options, connection: { region: "global" } }] };
  const calls = [];
  let denied = false;
  const host = {
    clock: () => order.now * 1000, env: { STRIPE_SECRET_KEY: "test-secret", SENTRY_AUTH_TOKEN: "test-secret" },
    warn: text => assert.match(text, /access_denied/),
    async fetchImpl(url) {
      calls.push(url.hostname);
      const mock = { "api.stripe.com": order, "sentry.io": issue }[url.hostname];
      if (denied && mock === issue) return new Response("private", { status: 403 });
      const result = await mock.mock({ path: url.pathname, query: Object.fromEntries(url.searchParams) });
      return Response.json(result.body, { headers: result.headers });
    },
  };
  assert.equal((await investigationPlan(c)).questions.length, 1);
  const registry = await investigate(c, host);
  const count = calls.length;
  assert.deepEqual(new Set(calls), new Set(["api.stripe.com", "sentry.io"]));
  const f = await ask(registry, "payment_failure");
  assert.equal(f.outcome, "not_observed");
  assert.equal(row(f, "payments").metrics.recovered, 1);
  assert.equal(row(f, "event").state, "observed");
  assert.deepEqual(await ask(registry, "payment_failure"), f);
  assert.equal(calls.length, count);
  denied = true;
  await assert.rejects(investigate(c, host), e => e.code === "access_denied");
  const partial = await ask(await investigate({ ...c, isolateProviders: true }, host), "payment_failure");
  assert(partial.gaps.some(g => g.source === id.event && g.reason === "provider_unavailable"));
  assert(!/test-secret|private/.test(JSON.stringify(partial)));
});

test("weighted AWS latency respects sample counts and declines a missing period", async () => {
  const c = structuredClone(example);
  const connection = { accountId: "123456789012", region: "us-east-1" };
  const metric = { Namespace: "Demo/Checkout", MetricName: "Latency", Dimensions: [{ Name: "Stage", Value: "demo" }] };
  const rows = [[10, 9], [100, 1], [30, 1], [50, 1]].map(([average, samples], i) => ({
    ...connection, metric, period: 60, at: start + i * 60, unit: "Milliseconds", average, samples,
  }));
  c.sources.push({ id: id.metric, connection, options: { metric, start, period: 60, periods: 4, source: "export", rows } });
  const host = { ...offline, clock: () => end * 1000 };
  const f = await ask(await investigate(c, host), "latency_spike");
  assert.deepEqual(row(f, "metric").metrics, { before: 19, after: 40, deltaMs: 21 });
  assert.equal(f.coverage, "complete");
  rows.pop();
  const g = await ask(await investigate(c, host), "latency_spike");
  assert.equal(row(g, "metric").state, "unknown");
  assert.equal(g.coverage, "partial");
});

test("component costs are retained as context without inflating the bill", async () => {
  const c = structuredClone(example);
  const { sources } = await loadFile(new URL("../../../evidence/operational-decisions/sources.json", import.meta.url));
  const rds = sources.find(s => s.id === id.rds), projects = sources.find(s => s.id === id.projects);
  Object.assign(rds.data, { start, end, charges: [{ id: "line", members: ["A"], minor: 850 }] });
  rds.query = { start, end };
  Object.assign(projects.data.before, { start: start - (end - start), end: start });
  Object.assign(projects.data.after, { start, end });
  Object.assign(projects.data.budgets, { start, end });
  projects.query = { account: projects.data.account };
  c.sources.push(rds, projects);
  const f = await ask(await investigate(c, offline), "cost_anomaly");
  assert.equal(row(f, "rds").metrics.directMinor, 850);
  assert.equal(row(f, "projects").metrics.largestDeltaMinor, 30);
  assert.match(f.explanation, /600 for aws/);
  assert.equal(f.coverage, "complete");
  delete c.finance;
  const r = await investigate(c, offline);
  assert.equal((await ask(r, "cost_anomaly")).outcome, "inconclusive");
  assert.equal((await ask(r, "revenue_drop")).outcome, "inconclusive");
});

test("selected dependencies never add unobserved services to incident impact", async () => {
  const { tasks } = await import("./tasks/pagerduty.examples.mjs");
  const topology = tasks[id.dependencies];
  const c = structuredClone(example);
  c.sources.push({ id: id.dependencies, options: topology.options, connection: { region: "us" } });
  const host = { env: { PAGERDUTY_API_TOKEN: "test-secret" }, async fetchImpl(url) {
    assert.equal(url.hostname, "api.pagerduty.com");
    const { body } = await topology.mock({ path: url.pathname, query: Object.fromEntries(url.searchParams) });
    return Response.json(body);
  } };
  const f = await ask(await investigate(c, host), "incident_blast_radius");
  assert.equal(row(f, "dependencies").metrics.reachable, 3);
  assert.equal(row(f, "dependencies").state, "context");
  assert.equal(row(f, "impacts").metrics.impacted, 2);
  assert(f.overlaps.every(pair => pair.related !== id.dependencies));
});

test("does not classify an in-window payment as recovered using a later cutoff", async () => {
  const c = structuredClone(example);
  const payments = source(c, "payments");
  // The source contains an actual later recovery, outside the case.
  payments.data.coveredThrough = end + 60;
  payments.data.events.push({ event: "E3", order: "A", attempt: "a2", at: end + 30, state: "succeeded" });
  payments.query.cutoff = end + 60;
  const late = await ask(await investigate(c, offline), "payment_failure");
  assert.equal(late.outcome, "inconclusive");
  assert.equal(row(late, "payments").state, "unknown");
  assert.deepEqual(row(late, "payments").metrics, { cutoff: end + 60 });
  assert(late.gaps.some(g => g.source === id.payments && g.reason === "cutoff_outside_case"));
  assert(!late.overlaps.some(o => o.primary === id.payments || o.related === id.payments));
  // The same source, evaluated at the boundary, still observes the failure.
  payments.query.cutoff = end;
  const bounded = await ask(await investigate(c, offline), "payment_failure");
  assert.equal(bounded.outcome, "observed");
  assert.equal(row(bounded, "payments").metrics.failedOnly, 1);
  assert.equal(row(bounded, "payments").metrics.recovered, 0);
});

function historyCase() {
  const c = structuredClone(example);
  c.end = start + 3600;
  delete c.finance;
  c.sources = [source(c, "impacts"), source(c, "errors")];
  Object.assign(source(c, "impacts"), {
    query: { incidentId: "I1", minimumStableMinutes: 5 },
    data: {
      incidentId: "I1", openedAt: start, cutoff: c.end, servicesComplete: true, historyComplete: true,
      services: [{ serviceId: "A" }, { serviceId: "B" }],
      intervals: [
        { serviceId: "A", start, end: start + 600, state: "impacted" },
        { serviceId: "A", start: start + 600, end: c.end, state: "operational" },
        { serviceId: "B", start, end: c.end, state: "impacted" },
      ],
    },
  });
  return c;
}

test("planning validates the query selected by the local incident history before collection", async () => {
  const c = historyCase();
  const q = source(c, "impacts").query;
  assert.ok((await investigationPlan(c)).questions.some(p => p.name === "investigate_incident_blast_radius"));
  delete q.minimumStableMinutes;
  const invalid = error => error.code === "invalid_config";
  await assert.rejects(investigationPlan(c), invalid);
  await assert.rejects(investigate(c, offline), invalid);
  q.minimumStableMinutes = 0;
  await assert.rejects(investigationPlan(c), invalid);
  q.minimumStableMinutes = 2;
  assert.equal((await investigationPlan(c)).providerAccess, "not_checked");
});

test("historical impact includes recoveries and names the service supporting each overlap", async () => {
  const c = historyCase();
  const history = source(c, "impacts").data;
  history.intervals.push({ ...history.intervals[0] });
  const result = await ask(await investigate(c, offline), "incident_blast_radius");
  const impact = row(result, "impacts");
  assert.deepEqual(impact.labels, ["A", "B"]);
  assert.deepEqual(impact.cutoffLabels, ["B"]);
  assert.equal(impact.metrics.impactedInWindow, 2);
  assert.equal(impact.metrics.impactedAtCutoff, 1);
  assert.equal(impact.metrics.impacted, 1);
  assert.equal(impact.metrics.complete, true);
  assert.equal(result.timeline.filter(t => t.serviceId === "A").length, 1);
  assert.deepEqual(result.overlaps, [
    { primary: id.impacts, related: id.errors, serviceId: "A", start: start + 120, end: start + 240 },
  ]);
  history.services.pop();
  history.intervals = history.intervals.filter(r => r.serviceId === "A");
  const recovered = await ask(await investigate(c, offline), "incident_blast_radius");
  assert.equal(recovered.outcome, "observed");
  assert.equal(row(recovered, "impacts").metrics.impactedAtCutoff, 0);
  assert.deepEqual(recovered.overlaps, result.overlaps);
});

test("conflicting and unknown intervals cannot bridge errors, and point reads never fill the window", async () => {
  const c = historyCase();
  const history = source(c, "impacts").data;
  history.intervals.push(
    { serviceId: "A", start: start + 120, end: start + 240, state: "operational" },
    { serviceId: "B", start: start + 120, end: start + 240, state: "unknown" },
  );
  const result = await ask(await investigate(c, offline), "incident_blast_radius");
  assert.equal(row(result, "impacts").metrics.uncertainIntervals, 2);
  assert.equal(row(result, "impacts").metrics.complete, false);
  assert.equal(result.outcome, "observed");
  assert.deepEqual(result.overlaps, []);
  history.cutoff++;
  const outside = await ask(await investigate(c, offline), "incident_blast_radius");
  assert.equal(outside.outcome, "inconclusive");
  assert.deepEqual(outside.hypotheses, []);
  const point = await ask(await investigate(example, offline), "incident_blast_radius");
  assert.equal(row(point, "impacts").metrics.impactedInWindow, undefined);
  assert.equal(row(point, "impacts").reason, "current_impacts_only");
  assert.equal(point.overlaps[0].end - point.overlaps[0].start, 1);
});

test("a route without a peer preserves measured increases only with complete traffic", async () => {
  const c = structuredClone(example);
  delete c.finance;
  c.sources = [source(c, "release"), source(c, "errors")];
  source(c, "errors").data.events = [];
  const traffic = source(c, "release").data.traffic;
  const [next, prior] = traffic.counters;
  traffic.counters = [
    { ...next, requests: 100, withError: 8 }, { ...prior, requests: 100, withError: 1 },
    { ...next, route: "search" },
  ];
  const result = await ask(await investigate(c, offline), "deployment_regression");
  assert.equal(result.outcome, "observed");
  assert.equal(result.coverage, "partial");
  assert.deepEqual(row(result, "release").metrics, { higher: 1, compared: 1, unmatched: 1, maxDeltaPoints: 7 });
  assert.deepEqual(row(result, "release").labels, ["checkout"]);
  assert.deepEqual(row(result, "release").unmatchedLabels, ["search"]);
  assert.deepEqual(row(result, "release").routeWindows.map(w => [w.route, w.deltaPercentagePoints]),
    [["checkout", 7], ["search", null]]);
  assert.match(result.explanation, /7 percentage points/);
  traffic.coverage = "partial";
  const partial = await ask(await investigate(c, offline), "deployment_regression");
  assert.equal(partial.outcome, "inconclusive");
  assert.equal(row(partial, "release").state, "unknown");
  assert.equal(row(partial, "release").metrics.maxDeltaPoints, undefined);
  assert.deepEqual(partial.overlaps, []);
  traffic.coverage = "complete";
  traffic.counters[0].withError = 0;
  const lower = await ask(await investigate(c, offline), "deployment_regression");
  assert.equal(lower.outcome, "inconclusive");
  assert.equal(row(lower, "release").metrics.maxDeltaPoints, -1);
});

test("only unrecovered failure seconds overlap outages, even after the creation window", async () => {
  const c = structuredClone(example);
  delete c.finance;
  c.sources = [source(c, "payments"), source(c, "interruptions")];
  const payments = source(c, "payments");
  payments.query.windowEnd = start + 300;
  payments.data.orders[0].createdAt = start + 180;
  const [failure, success] = payments.data.events;
  failure.at = start + 540;
  payments.data.orders[1].createdAt = start + 60;
  payments.data.events.push({ ...failure, event: "E3", order: "B", attempt: "b0", at: start + 90 });
  assert(success.at > start + 90);
  const monitor = source(c, "interruptions").options.observations;
  monitor.interruptions = [{ start: start + 60, end: start + 120 }, { start: start + 480, end }];
  const result = await ask(await investigate(c, offline), "payment_failure");
  assert.equal(row(result, "payments").metrics.recovered, 1);
  assert.equal(row(result, "payments").metrics.timedFailures, 1);
  assert.deepEqual(result.overlaps, [
    { primary: id.payments, related: id.interruptions, start: failure.at, end: failure.at + 1 },
  ]);
  assert(result.timeline.some(t => t.reason === "order_creation_window" && t.end === start + 300));
  monitor.interruptions[1].end = failure.at;
  const touching = await ask(await investigate(c, offline), "payment_failure");
  assert.deepEqual(touching.hypotheses, []);
  failure.at = end;
  const boundary = await ask(await investigate(c, offline), "payment_failure");
  assert.equal(row(boundary, "payments").metrics.timedFailures, 0);
  assert.equal(boundary.outcome, "observed");
  assert.deepEqual(boundary.overlaps, []);
});

test("missing attempt times retain cohort context without contributing any range", () => {
  const q = source(example, "payments").query;
  const item = project.payments({
    coverage: "complete", failedOnly: 1, recovered: 0, inconclusive: 0, pendingAttempts: 0, failedAttempts: 1,
    orders: [{ outcome: "failedOnly", order: "A", failed: 1 }],
  }, q, source(example, "payments"), example);
  assert.equal(item.state, "observed");
  assert.equal(item.metrics.complete, false);
  assert.equal(item.metrics.timedFailures, 0);
  assert.deepEqual(item.contextWindow, { start, end });
  assert.deepEqual(item.ranges, []);
});

test("a commercial recovery on a second intent removes the first intent's overlap", async () => {
  const c = structuredClone(example);
  const data = source(c, "payments").data;
  for (const order of data.orders) order.commercialOrder = "sameOrder";
  const result = await ask(await investigate(c, offline), "payment_failure");
  const { metrics } = row(result, "payments");
  assert.equal(metrics.unit, "commercial_order");
  assert.equal(metrics.recovered, 1);
  assert.equal(metrics.failedOnly, 0);
  assert.equal(result.outcome, "not_observed");
  assert.deepEqual(result.overlaps, []);
});

test("latency pairs count disjoint overlap and highlight the longest measurement interval", async () => {
  const c = structuredClone(example);
  const latency = source(c, "latency"), monitor = source(c, "interruptions");
  const split = start + 300;
  Object.assign(latency.query, { split, end });
  for (const h of latency.data.histograms) {
    if (h.start === start) h.end = split;
    else Object.assign(h, { start: split, end });
  }
  c.sources = [latency, monitor];
  delete c.finance;
  const obs = monitor.options.observations;
  obs.interruptions = [{ start: split, end: split + 5 }, { start: split + 50, end: split + 140 }];
  const review = async () => ask(await investigate(c, offline), "latency_spike");
  const result = await review();
  assert.deepEqual(result.overlaps, [{ primary: id.latency, related: id.interruptions, start: split, end: split + 5,
    count: 2, totalSeconds: 95, longest: { start: split + 50, end: split + 140, seconds: 90 } }]);
  assert.equal(row(result, "latency").metrics.p95Method, "histogram");
  assert.match(result.explanation, /do not establish spike onset/);
  assert.match(result.nextCheck, /monitor/);
  assert.doesNotMatch(result.nextCheck, /pool|mean/);
  obs.interruptions.push(...Array.from({ length: 10 }, (_, i) => ({ start: split + 150 + i * 3, end: split + 151 + i * 3 })));
  const many = await review();
  assert(many.omittedIntervals > 0);
  assert.equal(many.overlaps[0].totalSeconds, 105);
  assert.equal(many.overlaps[0].count, 12);
  obs.coverage = [];
  const gap = await review();
  assert.deepEqual(gap.overlaps, []);
  assert.doesNotMatch(gap.nextCheck, /monitor|pool|mean/);
});

test("latency projection uses exact sample percentiles when the same histogram bucket masks a rise", () => {
  const a = { state: "compared", baselineP95Ms: 500, recentP95Ms: 500, reweightedP95Ms: 500, worsenedRoutes: [],
    exact: { baselineP95Ms: 200, recentP95Ms: 350, reweightedP95Ms: 350, worsenedRoutes: ["checkout"] } };
  const projected = project.latency(a, { split: start, end });
  assert.equal(projected.state, "observed");
  assert.equal(projected.metrics.deltaMs, 150);
  assert.equal(projected.metrics.p95Method, "samples");
  assert.deepEqual(projected.labels, ["checkout"]);
});

test("deployment preview accepts exports and rejects remote plans before any production read", async () => {
  const c = structuredClone(example);
  delete c.finance;
  c.target = "preview";
  c.sources = [source(c, "errors"), source(c, "deployment")];
  const local = await ask(await investigate(c, offline), "deployment_regression");
  assert.equal(local.target, "preview");
  assert.equal(row(local, "deployment").metrics.persistent, 0);
  assert.equal(row(local, "deployment").metrics.recovered, 0);

  c.sources[1] = { id: id.deployment, options: { project: c.service, projectId: "prj_demo", teamId: "team_demo", from: start } };
  const reads = [];
  const host = {
    clock: () => (end - 1) * 1000, env: { VERCEL_TOKEN: "synthetic" },
    async fetchImpl(url) {
      reads.push([url.pathname, url.searchParams.get("target")]);
      return Response.json({ deployments: [], pagination: { count: 0, next: null } });
    },
  };
  await assert.rejects(investigationPlan(c), { code: "invalid_config" });
  for (const isolateProviders of [false, true]) {
    await assert.rejects(investigate({ ...c, isolateProviders }, host), { code: "invalid_config" });
  }
  assert.deepEqual(reads, []);
  c.target = "production";
  assert.deepEqual((await investigationPlan(c)).collection, [id.deployment]);
  const production = await ask(await investigate(c, host), "deployment_regression");
  assert.equal(row(production, "deployment").metrics.persistent, 0);
  assert.deepEqual(reads, [["/v7/deployments", "production"]]);
});

test("release route windows preserve insufficient volume alongside the measured direction", async () => {
  const c = structuredClone(example);
  const release = source(c, "release").data;
  source(c, "errors").data.events = [];
  release.minimumRequests = 50;
  const [next, prior] = release.traffic.counters;
  release.traffic.counters = [next, prior];
  Object.assign(next, { requests: 1, withError: 1 });
  Object.assign(prior, { requests: 1, withError: 0 });
  const registry = await investigate(c, offline);
  for (const detail of ["summary", "evidence"]) {
    const f = await ask(registry, "deployment_regression", { detail });
    assert.equal(f.outcome, "observed");
    assert.equal(f.coverage, "partial");
    assert.match(f.explanation, /Insufficient request volume.*50 requests/);
    assert.deepEqual(f.gaps, [{ source: id.release, reason: "insufficient_volume" }]);
    assert.deepEqual(row(f, "release").routeWindows, [{
      route: next.route, start: next.start, end: next.end, deltaPercentagePoints: 100,
      release: { requests: 1, withError: 1 }, previous: { requests: 1, withError: 0 },
      minimumRequests: 50, sufficientVolume: false,
    }]);
  }
  next.requests = prior.requests = 50;
  const enough = await ask(await investigate(c, offline), "deployment_regression");
  assert.equal(enough.coverage, "complete");
  assert.equal(row(enough, "release").routeWindows[0].sufficientVolume, true);
  assert.doesNotMatch(enough.explanation, /Insufficient request volume/);
  release.traffic.counters.pop();
  const missing = await ask(await investigate(c, offline), "deployment_regression");
  const [window] = row(missing, "release").routeWindows;
  assert.equal(window.previous, null);
  assert.equal(window.sufficientVolume, null);
});

test("historical impact distinguishes unknown cutoff status from earlier gaps", async () => {
  const c = historyCase();
  c.end = start + 600;
  const history = source(c, "impacts").data;
  history.cutoff = c.end;
  history.services = [{ serviceId: "A" }];
  history.intervals = [{ serviceId: "A", start, end: start + 480, state: "impacted" }];
  const f = await ask(await investigate(c, offline), "incident_blast_radius");
  assert.equal(f.outcome, "observed");
  assert.equal(f.coverage, "partial");
  const impact = row(f, "impacts");
  assert.equal(impact.metrics.impactedInWindow, 1);
  assert.equal(impact.metrics.impactedAtCutoff, 0);
  assert.equal(impact.metrics.unknownAtCutoff, 1);
  assert.deepEqual(impact.cutoffLabels, []);
  assert.deepEqual(impact.unknownCutoffLabels, ["A"]);
  assert.match(f.explanation, /cutoff is unknown for 1 of 1/);
  history.intervals.push({ serviceId: "A", start: start + 540, end: c.end, state: "operational" });
  const known = await ask(await investigate(c, offline), "incident_blast_radius");
  assert.equal(row(known, "impacts").metrics.uncertainIntervals, 1);
  assert.equal(row(known, "impacts").metrics.unknownAtCutoff, 0);
  assert.deepEqual(row(known, "impacts").unknownCutoffLabels, []);
  assert.doesNotMatch(known.explanation, /cutoff is unknown/);
});
