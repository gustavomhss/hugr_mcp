import assert from "node:assert/strict";
import test from "node:test";
import { loadFile } from "./files.mjs";
import { investigate, investigationPlan } from "./investigations.mjs";
import { identifiers as id } from "./investigation-signals.mjs";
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
    { primary: id.latency, related: id.interruptions, start: start + 125, end: start + 160 });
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
