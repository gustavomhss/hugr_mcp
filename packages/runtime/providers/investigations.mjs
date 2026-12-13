import { createHash } from "node:crypto";
import { isAbsolute } from "node:path";
import { z } from "zod";
import { defineObservationTool } from "../src/observation-tool.ts";
import { bindDecisions } from "../src/candidates/operational-decisions.ts";
import { errorResult } from "../src/registry.ts";
import { loadFile } from "./files.mjs";
import { collectBatch, interactiveSelection, evidenceTemplates } from "./session.mjs";
import { collectIsolated } from "./isolation.mjs";
import { providerFor, CollectionFailure } from "./transport.mjs";
import { billingSchema, billingPlan, billingObservation } from "./investigation-billing.mjs";
import { identifiers, project } from "./investigation-signals.mjs";

const profile = (question, primary, context, check) => ({ question, primary, context, check });
const profiles = {
  investigate_revenue_drop: profile("Did Stripe gross captures or reported revenue fall?", ["revenue"], ["payments", "release", "deployment"],
    "Check order cohorts and matched release errors before attributing a revenue decline. Reconcile refunds separately."),
  investigate_deployment_regression: profile("Did error rates or counts rise around a deployment?", ["release", "errors"], ["deployment"],
    "Compare revision and rollout times. A failed build may never have served traffic."),
  investigate_latency_spike: profile("Did latency increase after accounting for traffic mix or sample counts?", ["latency", "metric"],
    ["pool", "interruptions"], latencyCheck),
  investigate_incident_blast_radius: profile("Which services were observed impacted?", ["impacts"], ["dependencies", "errors", "event"],
    "Check each dependent service separately. A path is not evidence of impact and aliases across providers are not joined."),
  investigate_cost_anomaly: profile("Which selected provider costs increased?", ["awsCost", "supabaseCost", "vercelCost"], ["rds", "projects", "addons"],
    "Reconcile line items with the same account scope. Components are not additive to provider totals."),
  investigate_payment_failure: profile("Were failed orders still unrecovered at cutoff?", ["payments"], ["event", "interruptions"],
    "Verify individual failures against request logs. Events in the same second may concern different payments."),
};
const financial = { stripe: "revenue", aws: "awsCost", supabase: "supabaseCost", vercel: "vercelCost" };
const alias = z.string().regex(/^[a-zA-Z0-9_.-]{1,64}$/);
const time = z.int().min(0).max(253402300799);
const obj = z.strictObject;
const period = obj({ start: time, end: time });
const scope = { service: alias, environment: alias, start: time, end: time };
const statement = obj({
  provider: z.enum(Object.keys(financial)), currency: z.string().regex(/^[A-Z]{3}$/),
  baselineStart: time, complete: z.boolean(),
  lines: z.array(obj({ id: alias, at: time, minor: z.int().min(-1e12).max(1e12) })).max(1000),
});
const finance = obj({ ...scope, statements: z.array(statement).min(1).max(4) });
const config = obj({
  version: z.literal(1), ...scope, bindScope: z.literal(true).optional(),
  target: z.enum(["production", "preview"]).default("production"),
  questions: z.array(z.enum(Object.keys(profiles))).min(1).max(6).optional(),
  sources: z.array(z.record(z.string(), z.unknown())).max(Object.keys(identifiers).length).default([]),
  billing: billingSchema.optional(),
  finance: z.union([finance, obj({ file: z.string().refine(isAbsolute) })]).optional(),
  isolateProviders: z.boolean().default(false),
});
const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const check = valid => { if (!valid) throw new CollectionFailure("invalid_config"); };
const roles = Object.fromEntries(Object.entries(identifiers).map(([role, id]) => [id, role]));
const provider = role => role === "addons" ? "supabase" : identifiers[role] ? providerFor(identifiers[role])
  : Object.keys(financial).find(p => financial[p] === role);
const origins = billing => role => billing.find(entry => entry.role === role)?.id
  ?? identifiers[role] ?? (role === "addons" ? "supabase/project_addons" : provider(role) + "/statement");
const inputs = p => [...p.primary, ...p.context];

function amount(row, c) {
  check(row.baselineStart === c.start - (c.end - c.start));
  const seen = new Set(), baseline = [], current = [];
  for (const line of row.lines) {
    check(!seen.has(line.id) && line.at >= row.baselineStart && line.at < c.end);
    seen.add(line.id);
    (line.at < c.start ? baseline : current).push(line.minor);
  }
  const base = { sourceSha256: digest({ row, service: c.service, environment: c.environment, start: c.start, end: c.end }),
    ranges: [{ start: c.start, end: c.end }], labels: [], mode: "statement" };
  if (!row.complete || !baseline.length || !current.length) {
    return { ...base, state: "unknown", reason: "incomplete_statement", metrics: {} };
  }
  const total = rows => rows.reduce((a, b) => a + b, 0);
  const beforeMinor = total(baseline), afterMinor = total(current), deltaMinor = afterMinor - beforeMinor;
  const revenue = row.provider === "stripe";
  return { ...base, state: (revenue ? deltaMinor < 0 : deltaMinor > 0) ? "observed" : "not_observed",
    reason: revenue ? "revenue_change" : "cost_change", metrics: { currency: row.currency, beforeMinor, afterMinor, deltaMinor } };
}

async function prepare(raw) {
  const c = config.parse(raw);
  check(c.start < c.end);
  const records = new Map(), selected = new Map(), local = [], remote = [];
  for (const source of c.sources) {
    const { id, query = {}, ...rest } = source;
    check(typeof id === "string" && Object.hasOwn(roles, id) && !selected.has(roles[id]));
    check(query && typeof query === "object" && !Array.isArray(query));
    const role = roles[id];
    if (role === "payments" && rest.options?.live !== undefined) {
      if (["production", "prod"].includes(c.environment)) check(rest.options.live === true);
      if (["test", "sandbox"].includes(c.environment)) check(rest.options.live === false);
    }
    if (Object.hasOwn(rest, "data")) {
      check(Object.keys(rest).length === 1);
      local.push({ id, data: rest.data });
    } else {
      // The Vercel collector reads production history exclusively.
      if (role === "deployment") check(c.target === "production");
      remote.push({ id, ...rest });
    }
    // Require explicit service/environment aliases to match when the adapter has them.
    for (const row of [query, rest.options, rest.data, rest.data?.deployment]) {
      if (row?.service !== undefined) check(row.service === c.service);
      if (row?.environment !== undefined) check(row.environment === c.environment);
    }
    selected.set(role, { ...source, query });
  }
  const exports = local.length ? bindDecisions({ version: 1, sources: local }) : new Map();
  // A local export selects its exact input contract before any remote collection.
  for (const tool of exports.values()) check(tool.acceptsQuery(selected.get(roles[tool.id]).query));
  const batch = { version: 1, bindScope: true, sources: remote };
  if (remote.length) evidenceTemplates(interactiveSelection(batch).config);
  if (c.finance) {
    const sheet = c.finance.file ? finance.parse(await loadFile(c.finance.file)) : c.finance;
    for (const key of Object.keys(scope)) check(c[key] === sheet[key]);
    for (const row of sheet.statements) {
      const role = financial[row.provider];
      check(!records.has(role));
      records.set(role, amount(row, c));
    }
  }
  const billing = billingPlan(c);
  const origin = origins(billing);
  for (const { role } of billing) check(!records.has(role));
  const direct = role => billing.some(entry => entry.role === role);
  const available = role => selected.has(role) || records.has(role) || direct(role);
  const plan = [];
  for (const [name, p] of Object.entries(profiles)) {
    if (c.questions && !c.questions.includes(name)) continue;
    const present = inputs(p).filter(available);
    const anchor = p.primary.some(available)
      || (name === "investigate_revenue_drop" && available("payments"))
      || (name === "investigate_cost_anomaly" && ((available("rds") && available("projects")) || direct("addons")));
    if (!anchor || (new Set(present.map(provider)).size < 2 && !present.some(direct))) continue;
    plan.push({ name, question: p.question, sources: present.map(origin), missing: inputs(p).filter(r => r !== "addons" && !available(r)).map(origin) });
  }
  check(plan.length && (!c.questions || plan.length === c.questions.length));
  // An unused selector must never cause a hidden API call.
  for (const role of [...selected.keys(), ...records.keys(), ...billing.map(b => b.role)]) check(plan.some(p => p.sources.includes(origin(role))));
  return { c, plan, records, selected, exports, batch, billing };
}

export async function investigationPlan(raw) {
  const { plan, batch, billing } = await prepare(raw);
  return { questions: plan, collection: [...batch.sources, ...billing].map(s => s.id), providerAccess: "not_checked" };
}

const scalar = z.union([z.string(), z.number(), z.boolean(), z.null()]);
const measurement = period.extend({ serviceId: alias.optional() });
const volume = z.int().min(0).max(1_000_000);
const counts = obj({ requests: volume, withError: volume }).nullable();
const evidence = obj({
  source: z.string(), provider: alias, mode: z.enum(["export", "collector", "statement", "local", "direct", "hybrid"]),
  state: z.enum(["unknown", "observed", "not_observed", "context"]), reason: alias,
  sourceSha256: z.string().regex(/^[a-f0-9]{64}$/), querySha256: z.string().regex(/^[a-f0-9]{64}$/),
  query: z.record(z.string(), scalar).optional(),
  routeWindows: z.array(period.extend({
    route: alias, deltaPercentagePoints: z.number().min(-100).max(100).nullable(),
    release: counts, previous: counts, minimumRequests: volume.min(1).optional(), sufficientVolume: z.boolean().nullable().optional(),
  })).max(24).optional(),
  cutoffLabels: z.array(alias).max(8).optional(), unknownCutoffLabels: z.array(alias).max(8).optional(),
  unmatchedLabels: z.array(alias).max(24).optional(),
  metrics: z.record(z.string(), scalar), labels: z.array(z.string()).max(12), omittedLabels: z.int().nonnegative(),
});
const findings = obj({
  ...scope, target: z.enum(["production", "preview"]), question: z.string(),
  outcome: z.enum(["observed", "not_observed", "inconclusive"]),
  coverage: z.enum(["partial", "complete"]), explanation: z.string(), nextCheck: z.string(),
  timeline: z.array(measurement.extend({ source: z.string(), reason: alias })).max(24),
  omittedIntervals: z.int().nonnegative(), evidence: z.array(evidence).max(6),
  gaps: z.array(obj({ source: z.string(), reason: alias })).max(6),
  overlaps: z.array(measurement.extend({ primary: z.string(), related: z.string(),
    count: z.int().positive().optional(), totalSeconds: time.positive().optional(),
    longest: period.extend({ seconds: time.positive() }).optional() })).max(15),
  hypotheses: z.array(obj({ check: z.string(), basis: z.array(z.string()).length(2) })).max(15),
  causality: z.literal("not_established"),
});
const compare = (a,b) => a.start - b.start || a.end - b.end;
const intersect = (a,b) => {
  const start = Math.max(a.start,b.start), end = Math.min(a.end,b.end);
  return start < end ? { start, end, ...(a.serviceId ? { serviceId: a.serviceId } : {}) } : null;
};

function latencyCheck(usable) {
  const checks = [];
  if (usable.has("latency")) checks.push("Inspect route samples behind the adjusted p95.");
  if (usable.has("metric")) checks.push("Verify sample counts behind the weighted mean.");
  if (!checks.length) return "Collect comparable latency samples for both periods.";
  if (usable.has("pool")) checks.push("Compare request timings with the pool queue measurements.");
  if (usable.has("interruptions")) checks.push("Check monitor coverage and interruption times for missing samples.");
  return checks.join(" ");
}

// A single request window may intersect multiple concurrent pool queues.
function latencyOverlap(matches) {
  const spans = [];
  for (const { start, end } of matches) {
    const last = spans.at(-1);
    if (last && start <= last.end) last.end = Math.max(last.end, end);
    else spans.push({ start, end });
  }
  let totalSeconds = 0, longest;
  for (const span of spans) {
    const seconds = span.end - span.start;
    totalSeconds += seconds;
    if (!longest || seconds > longest.seconds) longest = { ...span, seconds };
  }
  return { count: spans.length, totalSeconds, longest };
}

// A proposed explanation requires two independently sourced measurements.
// The first actual intersection is retained in overlaps for each pair.
function hypothesis(pair, origin) {
  const matches = role => [pair.primary, pair.related].includes(origin(role));
  if (matches("payments")) return matches("event")
    ? "Verify issue environment and match a failed attempt to the event."
    : "Check whether the failed attempt used the interrupted checkout path.";
  if (matches("revenue")) return matches("release")
    ? "Check whether the higher-error routes served checkout during the revenue decline."
    : "Verify whether a failed deployment blocked a planned checkout change.";
  if (matches("impacts")) return matches("errors")
    ? "Trace new error signatures to affected services before expanding the incident scope."
    : "Verify the event environment and service against the reported impact.";
  if (matches("pool")) return "Check whether slow requests waited for this pool during the observed queue.";
  if (matches("interruptions")) return "Check for missing or timed-out latency samples during the interruption.";
  if (matches("deployment")) return "Check whether the failing revision actually served the affected requests.";
  if (matches("release")) return "Match recurring error signatures to requests on the higher-error release.";
  if (matches("metric")) return "Compare request populations behind the mean and route-adjusted p95.";
  return "Check for a shared usage change across these bills before attributing either increase.";
}

function describe(name, usable) {
  const metrics = role => usable.get(role)?.metrics;
  const payments = metrics("payments"), revenue = metrics("revenue"), impacts = metrics("impacts");
  const paymentUnit = payments?.unit === "payment_intent" ? "payment intents"
    : payments?.unit === "commercial_order" ? "commercial orders" : "orders";
  if (name === "investigate_revenue_drop" && usable.get("revenue")?.reason === "gross_captured") {
    const average = value => value === null ? "undefined" : String(value);
    return "Gross captures by charge creation time changed by " + revenue.deltaDisplay
      + ". Positive captures went from " + revenue.beforeCaptures + " to " + revenue.afterCaptures
      + ", with averages of " + average(revenue.beforeAverageMinor) + " and " + average(revenue.afterAverageMinor)
      + " minor units. Refunds, fees and settlement are excluded.";
  }
  if (name === "investigate_revenue_drop" && !revenue) {
    return "No comparable monetary observations." + (payments
      ? " The cohort had " + payments.failedOnly + " failed-only " + paymentUnit + " and " + payments.recovered + " recoveries." : "");
  }
  if (name === "investigate_revenue_drop") return revenue &&
    "Reported revenue changed by " + revenue.deltaMinor + " minor units of " + revenue.currency + " across equal periods.";
  if (name === "investigate_payment_failure") return payments &&
    payments.failedOnly + " " + paymentUnit + " had only failed attempts and " + payments.recovered + " recovered by cutoff."
      + (payments.failedOnly && !payments.timedFailures ? " No failure timestamps in the case support an overlap." : "");
  if (impacts?.impactedInWindow !== undefined) return "Confirmed impact affected "
    + impacts.impactedInWindow + (impacts.impactedInWindow === 1 ? " service" : " services") + " during the window."
    + (impacts.unknownAtCutoff && !impacts.impactedAtCutoff ? ""
      : " Confirmed impact at the incident cutoff affected " + impacts.impactedAtCutoff
        + (impacts.impactedAtCutoff === 1 ? " service." : " services."));
  if (impacts) return impacts.impacted + " services reported impacted at the observation point.";
  const rates = metrics("release"), counts = metrics("errors");
  if (name === "investigate_deployment_regression") return [
    rates && rates.higher + " of " + rates.compared + " matched route windows had higher error rates."
      + (rates.higher ? " The largest increase was " + rates.maxDeltaPoints + " percentage points." : "")
      + (rates.unmatched ? " Missing peers affected " + rates.unmatched + " route windows." : ""),
    counts && "Error counts changed from " + counts.before + " to " + counts.after + " in equal windows.",
  ].filter(Boolean).join(" ");
  const mix = metrics("latency"), mean = metrics("metric");
  if (name === "investigate_latency_spike") return [
    mix && "Baseline, recent and mix-adjusted p95 in ms were " +
      [mix.baselineP95Ms, mix.recentP95Ms, mix.reweightedP95Ms].join(", ") + ".",
    mean && "Weighted mean latency changed from " + mean.before + " to " + mean.after + " ms.",
  ].filter(Boolean).join(" ");
}

function summarize(name, c, records, detail, origin) {
  const p = profiles[name], gaps = [], timeline = [], usable = new Map(), rows = [];
  const warnings = [];
  for (const role of inputs(p)) {
    const item = records.get(role), source = origin(role);
    if (role === "addons" && !item) continue;
    if (!item || item.failure) {
      gaps.push({ source, reason: item?.failure ?? "not_selected" });
      continue;
    }
    const { ranges, contextWindow, labels, query, ...rest } = item;
    // An aggregate that straddles the boundary cannot be prorated into this case.
    const inside = ranges.filter(r => r.start >= c.start && r.end <= c.end && r.start < r.end).sort(compare);
    if (ranges.length !== inside.length || (contextWindow && (contextWindow.start < c.start || contextWindow.end > c.end))) {
      gaps.push({ source, reason: inside.length ? "partly_outside_window" : "outside_window" });
      continue;
    }
    const lowVolume = item.routeWindows?.filter(w => w.sufficientVolume === false);
    if (lowVolume?.length) warnings.push("Insufficient request volume in " + lowVolume.length
      + (lowVolume.length === 1 ? " route window." : " route windows.")
      + " Each version requires at least " + lowVolume[0].minimumRequests + (lowVolume[0].minimumRequests === 1 ? " request." : " requests."));
    if (item.metrics.unknownAtCutoff) warnings.push("Impact status at the incident cutoff is unknown for "
      + item.metrics.unknownAtCutoff + " of " + item.metrics.services + (item.metrics.services === 1 ? " listed service." : " listed services."));
    if (item.state === "unknown") gaps.push({ source, reason: item.reason });
    else usable.set(role, { ...item, ranges: inside });
    if (lowVolume?.length && item.state !== "unknown") gaps.push({ source, reason: "insufficient_volume" });
    else if (item.metrics.pending || item.metrics.gaps || item.metrics.unmatched || item.metrics.unresolved || item.metrics.unresolvedOrders
        || item.metrics.pendingAttempts || item.metrics.moreEvents || item.metrics.partialPaths || item.metrics.environmentVerified === false || item.metrics.complete === false) {
      if (item.state !== "unknown") gaps.push({ source, reason: "incomplete_coverage" });
    }
    if (contextWindow) timeline.push({ ...contextWindow, source, reason: "order_creation_window" });
    for (const r of inside) timeline.push({ ...r, source, reason: role === "payments" ? "failed_attempt" : item.reason });
    const visible = labels.slice(0, detail === "evidence" ? 12 : 3);
    rows.push({ ...rest, ...(detail === "evidence" && query ? { query } : {}),
      source, provider: provider(role), labels: visible, omittedLabels: labels.length - visible.length });
  }
  const positive = role => usable.get(role)?.state === "observed";
  const overlaps = [];
  for (const role of p.primary.filter(positive)) {
    for (const other of inputs(p).filter(positive)) {
      if (provider(role) === provider(other) || (p.primary.includes(other) && role > other)) continue;
      const matches = usable.get(role).ranges.flatMap(a => usable.get(other).ranges.map(b => intersect(a,b))).filter(Boolean);
      if (!matches.length) continue;
      matches.sort(compare);
      overlaps.push({ primary: origin(role), related: origin(other), ...matches[0],
        ...(name === "investigate_latency_spike" ? latencyOverlap(matches) : {}) });
    }
  }
  const present = p.primary.filter(role => usable.has(role));
  const up = present.filter(positive);
  let outcome = up.length ? "observed" : present.length === p.primary.length ? "not_observed" : "inconclusive";
  let explanation = describe(name, usable) || (outcome === "inconclusive"
    ? "Insufficient comparable primary observations." : "No primary signal in the measured selection.");
  if (name === "investigate_cost_anomaly") {
    const currencies = new Set(present.map(r => usable.get(r).metrics.currency));
    if (present.length === 1 && usable.get(present[0]).mode === "direct") {
      const { deltaMinor, currency } = usable.get(present[0]).metrics;
      outcome = deltaMinor > 0 ? "observed" : "not_observed";
      explanation = provider(present[0]) + " cost changed by " + deltaMinor + " minor units of " + currency + ". No cross-provider ranking.";
    } else if (currencies.size > 1 || present.length < 2) {
      outcome = "inconclusive";
      overlaps.length = 0;
      explanation = currencies.size > 1 ? "Currencies differ. No cross-provider ranking." : "Two comparable bills are required.";
    } else if (!up.length) {
      outcome = "not_observed";
      explanation = "None of the comparable provider amounts increased.";
    } else {
      const max = Math.max(...up.map(r => usable.get(r).metrics.deltaMinor));
      const leaders = up.filter(r => usable.get(r).metrics.deltaMinor === max).map(provider);
      explanation = "Largest observed increase in minor units of " + [...currencies][0] + " is " + max + " for " + leaders.join(", ") + ".";
    }
  }
  if (usable.has("addons") && !usable.has("supabaseCost")) {
    explanation += " Supabase reports current add-on prices only. Historical spend is unknown.";
  }
  if (usable.get("vercelCost")?.mode === "direct") {
    explanation += " Compare calendar dates only. Vercel bills on Pacific days and AWS uses UTC.";
  }
  if (warnings.length) explanation += " " + warnings.join(" ");
  if (overlaps.length && outcome === "observed") explanation += " Positive measurement windows overlap across providers.";
  if (name === "investigate_latency_spike" && present.length) {
    explanation += " Measurement windows do not establish spike onset.";
  }
  const limit = detail === "evidence" ? 24 : 6;
  return {
    service: c.service, environment: c.environment, target: c.target, start: c.start, end: c.end,
    question: p.question, outcome, coverage: gaps.length || outcome === "inconclusive" ? "partial" : "complete", explanation,
    nextCheck: typeof p.check === "function" ? p.check(usable) : p.check,
    timeline: timeline.sort(compare).slice(0, limit), omittedIntervals: Math.max(0, timeline.length - limit),
    hypotheses: overlaps.map(pair => ({ check: hypothesis(pair, origin), basis: [pair.primary, pair.related] })),
    evidence: rows, gaps, overlaps, causality: "not_established",
  };
}

export async function investigate(raw, dependencies = {}) {
  const { c, plan, records, selected, exports, batch, billing } = await prepare(raw);
  const origin = origins(billing);
  const limit = AbortSignal.timeout(180000);
  const signal = dependencies.signal ? AbortSignal.any([dependencies.signal, limit]) : limit;
  const collect = c.isolateProviders ? collectIsolated : collectBatch;
  const external = batch.sources.length ? (await collect(batch, { ...dependencies, signal })).registry : new Map();
  const byId = new Map([...exports.values(), ...external.values()].map(t => [t.id, t]));
  const clock = () => Math.floor((dependencies.clock ?? Date.now)() / 1000);

  const deadlines = new Map();
  for (const [role, source] of selected) {
    const tool = byId.get(source.id);
    if (!tool) {
      records.set(role, { failure: "provider_unavailable" });
      continue;
    }
    const result = await tool.invoke(source.query, signal);
    if (result.isError) {
      if (JSON.parse(result.content[0].text).error === "invalid_arguments") throw new CollectionFailure("invalid_config");
      records.set(role, { failure: "analysis_failed" });
      continue;
    }
    const { answer, query, sourceSha256, kind } = result.structuredContent.findings;
    if (query.service !== undefined) check(query.service === c.service);
    if (query.environment !== undefined) check(query.environment === c.environment);
    const item = project[role](answer, query, source, c, tool.snapshot?.startedAt);
    const mode = source.data ? "export" : kind ?? "collector";
    records.set(role, { ...item, sourceSha256, mode, query, querySha256: digest(query) });
    if (tool.snapshot) deadlines.set(role, tool.snapshot);
  }
  for (const [role, row] of records) {
    if (row.mode === "statement") {
      row.query = { role, start: c.start, end: c.end };
      row.querySha256 = digest(row.query);
    }
  }
  // Optional billing evidence gets the remaining batch deadline. A denied or
  // incomplete bill cannot erase operational evidence or become a zero total.
  for (let i = 0; i < billing.length; i += 3) {
    await Promise.all(billing.slice(i, i + 3).map(async entry => {
      records.set(entry.role, await billingObservation(entry, dependencies, signal));
    }));
  }
  const registry = new Map();
  for (const { name, question } of plan) {
    const tool = defineObservationTool({
      id: "investigations/" + name, name,
      description: question + " Host selection " + c.service + " (" + c.environment + "), UTC [" + c.start + ", " + c.end
        + "). Evidence view expands the timeline. Overlap is not causation.",
      input: obj({ detail: z.enum(["summary", "evidence"]).default("summary") }), findings,
      async run({ detail }) { return summarize(name, c, records, detail, origin); },
    });
    registry.set(name, { ...tool, async invoke(args, signal) {
      const now = clock();
      for (const role of inputs(profiles[name])) {
        const limit = deadlines.get(role);
        if (limit && (now < limit.startedAt || now >= limit.validUntil)) return errorResult("snapshot_expired");
      }
      return tool.invoke(args, signal);
    } });
  }
  return registry;
}
