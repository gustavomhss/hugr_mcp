import { isDeepStrictEqual } from "node:util";
import demo from "../examples/investigation.json" with { type: "json" };
import { createHash } from "node:crypto";
import { isAbsolute } from "node:path";
import { z } from "zod";
import { OBSERVATION_PROTOCOL, prepareObservationEnvelope } from "@hugr-datadog/shared/protocol/observation";
import { describeComparison, executiveSummary, releaseComparison } from "./investigation-summary.mjs";
import { defineObservationTool } from "../src/observation-tool.ts";
import { bindDecisions } from "../src/candidates/operational-decisions.ts";
import { answer as latencyAnswer } from "../../sentry/src/tools/tl_latency_spike_investigation/decision.ts";
import { errorResult } from "../src/registry.ts";
import { loadFile } from "./files.mjs";
import { collectBatch, interactiveSelection, evidenceTemplates } from "./session.mjs";
import { collectIsolated } from "./isolation.mjs";
import { providerFor, CollectionFailure } from "./transport.mjs";
import { billingSchema, billingPlan, billingObservation } from "./investigation-billing.mjs";
import { reviewDecision, reviewSchema, sensitivitySchemas } from "./investigation-review.mjs";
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
// Routing guidance stays separate from the short questions used in setup and reports.
const guidance = {
  investigate_revenue_drop: "Compare Stripe gross captures or signed statement totals across periods. Check whether one entry drives a decline. Failed orders alone cannot establish lost revenue. Gross captures exclude refunds and fees.",
  investigate_deployment_regression: "Compare error rates on matched releases or log counts around a deploy. Check missing version tags before blaming a revision. A failed build may never have served requests.",
  investigate_latency_spike: "Test whether slower requests persist at a fixed route mix, or compare metric means and sample counts. Check overlapping signals before tracing a bottleneck. A histogram bounds p95 without giving an exact duration.",
  investigate_incident_blast_radius: "Identify services with observed impact and distinguish them from reachable dependencies. For historical duration or concurrency, use only the impact_duration review. If absent, abstain from those estimates.",
  investigate_cost_anomaly: "Compare selected provider bills across periods and identify cost increases. Check currency and coverage before combining deltas. Adding component estimates to provider totals can double count costs.",
  investigate_payment_failure: "Count failed Stripe orders still unrecovered at the cutoff after retries. Check incomplete payment histories before treating failures as final. Order counts do not measure revenue lost.",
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
  version: z.literal(1), ...scope, synthetic: z.literal(true).optional(), bindScope: z.literal(true).optional(),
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
  const positive = rows => total(rows.filter(v => v>0));
  const positiveDeltaMinor = positive(current)-positive(baseline);
  if (revenue) base.support = { positiveDeltaMinor, negativeDeltaMinor:deltaMinor-positiveDeltaMinor,
    adverse: [...baseline.filter(v => v>0), ...current.filter(v => v<0).map(v => -v)] };
  return { ...base, state: (revenue ? deltaMinor < 0 : deltaMinor > 0) ? "observed" : "not_observed",
    reason: revenue ? "revenue_change" : "cost_change", metrics: { currency: row.currency, beforeMinor, afterMinor, deltaMinor } };
}

// Recognize unchanged files generated by 1.0.0, including single-question subsets.
// A service alias or a production label alone never identifies a demo.
export function syntheticCase(raw) {
  if (raw?.synthetic === true) return true;
  if (raw?.service !== demo.service || raw.start !== demo.start || raw.end !== demo.end) return false;
  const { synthetic, ...original } = demo;
  if (raw.questions === undefined) return isDeepStrictEqual(raw, original);
  if (!Array.isArray(raw.questions) || raw.questions.length !== 1) return false;
  const profile = Object.hasOwn(profiles, raw.questions[0]) && profiles[raw.questions[0]];
  if (!profile) return false;
  const roles = inputs(profile);
  const subset = { ...original, questions: raw.questions,
    sources: original.sources.filter(s => roles.some(role => identifiers[role] === s.id)) };
  const statements = original.finance.statements.filter(s => roles.includes(financial[s.provider]));
  if (statements.length) subset.finance = { ...original.finance, statements };
  else delete subset.finance;
  return isDeepStrictEqual(raw, subset);
}

export const demoWarning = "Synthetic demo. Do not treat these figures as production observations.";

async function prepare(raw) {
  const c = config.parse(raw);
  if (syntheticCase(raw)) c.synthetic = true;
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
  const { c, plan, batch, billing } = await prepare(raw);
  return { ...(c.synthetic && { synthetic: true }), questions: plan, collection: [...batch.sources, ...billing].map(s => s.id), providerAccess: "not_checked" };
}

const scalar = z.union([z.string(), z.number(), z.boolean(), z.null()]);
const measurement = period.extend({ serviceId: alias.optional() });
const volume = z.int().min(0).max(1_000_000);
const counts = obj({ requests: volume, withError: volume }).nullable();
const requests = z.int().min(0).max(24_000_000);
const events = z.int().min(0).max(40);
const traffic = z.int().min(0).max(1_000_000_000).nullable();
const percent = z.number().min(0).max(100).nullable();
const duration = z.int().min(0).max(86_400_000);
const bucket = obj({ aboveMs: duration.nullable(), throughMs: duration });
const evidence = obj({
  source: z.string(), provider: alias, mode: z.enum(["export", "collector", "statement", "local", "direct", "hybrid"]),
  state: z.enum(["unknown", "observed", "not_observed", "context"]), reason: alias,
  sourceSha256: z.string().regex(/^[a-f0-9]{64}$/), querySha256: z.string().regex(/^[a-f0-9]{64}$/),
  query: z.record(z.string(), scalar).optional(),
  attribution: obj({ releaseRequests: requests, previousRequests: requests, otherVersionRequests: requests,
    unknownVersionRequests: requests, unknownVersionWithError: requests }).optional(),
  routeWindows: z.array(period.extend({
    route: alias, deltaPercentagePoints: z.number().min(-100).max(100).nullable(),
    unknownVersionRequests: volume.optional(), unknownVersionWithError: volume.optional(), otherVersionRequests: requests.optional(),
    release: counts, previous: counts, minimumRequests: volume.min(1).optional(), sufficientVolume: z.boolean().nullable().optional(),
  })).max(24).optional(),
  rates: z.array(obj({
    operation: alias, before: events, after: events, beforeVolume: traffic, afterVolume: traffic,
    beforePercent: percent, afterPercent: percent, deltaPoints: z.number().min(-100).max(100).nullable(),
    status: z.enum(["complete", "incomplete_traffic", "volume_conflict"]), diverges: z.boolean().nullable(),
  })).max(13).optional(),
  omittedRates: events.optional(),
  histogramRanges: obj({ baseline: bucket, recent: bucket, reweighted: bucket }).optional(),
  jointRecovery: latencyAnswer.shape.jointRecovery,
  routeScenarios: z.array(obj({
    route: alias, baselineSamples: z.int().min(1).max(32_000_000), recentSamples: z.int().min(1).max(32_000_000),
    modeledP95Ms: z.number().min(0).max(86_400_000), histogramRange: bucket.optional(),
  })).min(1).max(16).optional(),
  addedRoutes: z.array(obj({ route: alias, recentSamples: z.int().min(1).max(32_000_000) })).max(32).optional(),
  currentImpact: obj({ observedAt: time, services: z.array(obj({
    serviceId: alias, status: z.enum(["impacted", "not_impacted", "unobserved"]), diverges: z.boolean().nullable(),
  })).max(8) }).optional(),
  cutoffLabels: z.array(alias).max(8).optional(), unknownCutoffLabels: z.array(alias).max(8).optional(),
  unmatchedLabels: z.array(alias).max(24).optional(),
  metrics: z.record(z.string(), scalar), labels: z.array(z.string()).max(12), omittedLabels: z.int().nonnegative(),
});
const decisionFields = {
  ...scope, synthetic: z.literal(true).optional(), target: z.enum(["production", "preview"]), question: z.string(),
  outcome: z.enum(["observed", "not_observed", "inconclusive"]),
  coverage: z.enum(["partial", "complete"]),
};
const gapsSchema = z.array(obj({ source: z.string(), reason: alias })).max(6);
const causality = z.literal("not_established");
const evidenceFindings = name => obj({
  sensitivity: sensitivitySchemas[name].optional(),
  ...decisionFields, explanation: z.string(), nextCheck: z.string(), review: reviewSchema.optional(),
  timeline: z.array(measurement.extend({ source: z.string(), reason: alias })).max(24),
  omittedIntervals: z.int().nonnegative(), evidence: z.array(evidence).max(6),
  gaps: gapsSchema,
  overlaps: z.array(measurement.extend({ primary: z.string(), related: z.string(),
    count: z.int().positive().optional(), totalSeconds: time.positive().optional(),
    longest: period.extend({ seconds: time.positive() }).optional() })).max(15),
  hypotheses: z.array(obj({ check: z.string(), basis: z.array(z.string()).length(2) })).max(15),
  causality,
});
const summaryFindings = obj({
  detail: z.literal("summary"), ...decisionFields, explanation: z.string().min(1).max(700),
  uncertainty: z.string().min(1).max(420), nextCheck: z.string().min(1).max(360),
  gaps: gapsSchema, causality, sources: z.array(z.string().min(1)).max(6),
  evidenceSha256: z.string().regex(/^[a-f0-9]{64}$/)
    .describe("SHA-256 of the full JSON observation returned by the same tool with detail=evidence."),
});
const compare = (a,b) => a.start - b.start || a.end - b.end;
const intersect = (a,b) => {
  const start = Math.max(a.start,b.start), end = Math.min(a.end,b.end);
  return start < end ? { start, end, ...(a.serviceId ? { serviceId: a.serviceId } : {}) } : null;
};

function latencyCheck(usable) {
  const checks = [];
  const mix = usable.get("latency");
  if (mix?.routeScenarios) {
    const best = mix.routeScenarios[0].modeledP95Ms;
    const tied = mix.routeScenarios.filter(r => r.modeledP95Ms === best);
    if (best < mix.metrics.reweightedP95Ms) {
      const label = mix.histogramRanges ? "p95 bucket ceiling" : "sample p95";
      const recovers = best <= mix.metrics.baselineP95Ms;
      checks.push("Inspect traces for " + tied.map(r => r.route).join(", ") + ". Restoring each route alone to its baseline distribution"
        + " at the original mix gives the lowest modeled " + label + " of " + best + " ms."
        + (recovers ? " This reaches the baseline " + label + " or lower." : " No single route reaches the baseline " + label + ".")
        + " Effects are not additive. Verify with fresh samples.");
    } else {
      checks.push("No single route restored to its earlier distribution lowers the adjusted "
        + (mix.histogramRanges ? "p95 bucket ceiling." : "sample p95.") + " Inspect shared dependencies and joint changes.");
    }
    if (mix.jointRecovery) {
      const { minimumRoutes, minimalSetCount, exampleRoutes } = mix.jointRecovery;
      checks.push("At least " + minimumRoutes + " routes must return to their baseline distributions in this model. "
        + "Inspect " + exampleRoutes.join(", ") + " together. Equally small sets including this one: " + minimalSetCount + ".");
    }
  } else if (mix) checks.push("Inspect route samples behind the adjusted p95.");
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

function describeRates({ rates, omittedRates, metrics }) {
  const first = rates[0], opposite = rates.filter(r => r.diverges).length;
  const parts = ["The CloudWatch signal uses total error counts."];
  if (first.status === "complete") {
    if (opposite) parts.push("Counts and rates moved in opposite directions for " + opposite
      + (opposite === 1 ? " operation." : " operations."));
    parts.push("For " + first.operation + ", errors went from " + first.before + "/" + first.beforeVolume
      + " (" + first.beforePercent + "%) to " + first.after + "/" + first.afterVolume + " (" + first.afterPercent + "%).");
    parts.push("Small samples can make rates unstable.");
  }
  if (metrics.incompleteRates) parts.push("Rates unavailable for " + metrics.incompleteRates
    + (metrics.incompleteRates === 1 ? " operation." : " operations."));
  if (omittedRates) parts.push("Omitted " + omittedRates + (omittedRates === 1 ? " operation rate." : " operation rates."));
  return parts.join(" ");
}

function describeCurrent({ observedAt, services }) {
  const status = { impacted: "impacted", not_impacted: "not impacted", unobserved: "unobserved" };
  return "Separate PagerDuty reading at " + observedAt + " reported " + services.map(s =>
    s.serviceId + " " + status[s.status] + (s.diverges ? " (differs from cutoff)" : "")).join(", ")
    + ". This point cannot establish impact duration.";
}

function describeLatency({ metrics, histogramRanges }) {
  const { baselineP95Ms, recentP95Ms, reweightedP95Ms } = metrics;
  const order = "Baseline, recent and mix-adjusted p95";
  if (!histogramRanges) return order + " from exact samples in ms were "
    + [baselineP95Ms, recentP95Ms, reweightedP95Ms].join(", ") + ".";
  const range = r => (r.aboveMs === null ? "[0" : "(" + r.aboveMs) + ", " + r.throughMs + "]";
  return order + " fell in histogram ranges "
    + [histogramRanges.baseline, histogramRanges.recent, histogramRanges.reweighted].map(range).join(", ")
    + " ms. The " + metrics.deltaMs + " ms difference compares bucket ceilings. The exact change is unknown.";
}

function describe(name, usable, rows) {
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
  if (impacts?.impactedInWindow !== undefined) {
    const { labels, cutoffLabels } = usable.get("impacts");
    const services = list => list.length === 1 ? "1 service (" + list[0] + ")"
      : list.length ? list.length + " services (" + list.join(", ") + ")" : "0 services";
    return "History confirmed impact on " + services(labels) + " during the window."
      + (impacts.unknownAtCutoff && !impacts.impactedAtCutoff ? ""
        : " Confirmed impact at the incident cutoff " + impacts.cutoff + " affected " + services(cutoffLabels) + ".");
  }
  if (impacts) return impacts.impacted + (impacts.impacted === 1 ? " service" : " services") + " reported impacted at the observation point."
    + " Duration, service-seconds, peak concurrency and simultaneous duration are unknown."
    + " A one-second timeline marker locates a snapshot. Neither that marker nor a log window measures impact duration.";
  const rates = releaseComparison(rows)?.metrics, counts = metrics("errors");
  if (name === "investigate_deployment_regression") return [
    rates && describeComparison(rates)
      + (rates.higher ? " The largest increase was " + rates.maxDeltaPoints
        + (rates.maxDeltaPoints === 1 ? " percentage point." : " percentage points.") : ""),
    counts && "Error counts changed from " + counts.before + " to " + counts.after + " in equal windows.",
  ].filter(Boolean).join(" ");
  const mix = metrics("latency"), mean = metrics("metric");
  if (name === "investigate_latency_spike") return [
    mix && describeLatency(usable.get("latency")),
    mean && "Weighted mean latency changed from " + mean.before + " to " + mean.after + " ms.",
  ].filter(Boolean).join(" ");
}

function report(name, c, records, origin) {
  const p = profiles[name], gaps = [], timeline = [], usable = new Map(), rows = [];
  const warnings = [];
  for (const role of inputs(p)) {
    const item = records.get(role), source = origin(role);
    if (role === "addons" && !item) continue;
    if (!item || item.failure) {
      gaps.push({ source, reason: item?.failure ?? "not_selected" });
      continue;
    }
    const { ranges, contextWindow, labels, query, support, ...rest } = item;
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
    if (item.currentImpact) warnings.push(describeCurrent(item.currentImpact));
    if (item.attribution?.unknownVersionRequests) {
      const a = item.attribution;
      warnings.push("Recorded requests included " + a.releaseRequests + " on the release, " + a.previousRequests
        + " on its predecessor, " + a.otherVersionRequests + " on other versions and " + a.unknownVersionRequests
        + " with unknown version (" + a.unknownVersionWithError + " with errors)."
        + " Rate comparisons cover assigned pairs only. Unknown traffic cannot implicate or clear the release.");
      gaps.push({ source, reason: "unknown_version" });
    }
    if (item.rates) {
      warnings.push(describeRates(item));
      if (item.rates.some(r => r.diverges)) gaps.push({ source, reason: "count_rate_divergence" });
      if (item.metrics.incompleteRates) gaps.push({ source, reason: "incomplete_rates" });
    }
    if (item.addedRoutes) {
      warnings.push("Routes with no baseline traffic accounted for " + item.metrics.addedRouteSamples
        + " of " + item.metrics.recentSamples + " recent samples. They contribute to recent p95 only.");
      gaps.push({ source, reason: "added_routes" });
    }
    if (item.state === "unknown") gaps.push({ source, reason: item.reason });
    else usable.set(role, { ...item, ranges: inside });
    if (lowVolume?.length && item.state !== "unknown") gaps.push({ source, reason: "insufficient_volume" });
    else if (item.metrics.pending || item.metrics.gaps || item.metrics.unmatched || item.metrics.unresolved || item.metrics.unresolvedOrders
        || item.metrics.pendingAttempts || item.metrics.moreEvents || item.metrics.partialPaths || item.metrics.environmentVerified === false || item.metrics.complete === false) {
      if (item.state !== "unknown") gaps.push({ source, reason: "incomplete_coverage" });
    }
    if (contextWindow) timeline.push({ ...contextWindow, source, reason: "order_creation_window" });
    for (const r of inside) timeline.push({ ...r, source, reason: role === "payments" ? "failed_attempt" : item.reason });
    const visible = labels.slice(0, 12);
    rows.push({ ...rest, ...(query ? { query } : {}),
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
  let explanation = describe(name, usable, rows) || (outcome === "inconclusive"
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
  if (overlaps.length && outcome === "observed") {
    explanation += usable.get("impacts")?.reason === "current_impacts_only"
      ? " The snapshot falls inside another observation window."
      : " Positive measurement windows overlap across providers.";
  }
  if (name === "investigate_latency_spike" && present.length) {
    explanation += " Measurement windows do not establish spike onset.";
  }
  const limit = 24;
  const decision = reviewDecision(name, usable, records, p.primary, provider);
  if (decision?.review?.kind === "bill_scenarios") {
    const { currency, netDeltaMinor, scenarios } = decision.review;
    explanation += " All " + scenarios.length + " selected bills are comparable. Combined change across these bills is "
      + netDeltaMinor + " minor units of " + currency + ". Unselected providers and component details are outside this calculation.";
  }
  const nextCheck = typeof p.check === "function" ? p.check(usable) : p.check;
  return {
    service: c.service, environment: c.environment, target: c.target, start: c.start, end: c.end,
    question: p.question, outcome, coverage: gaps.length || outcome === "inconclusive" ? "partial" : "complete", explanation,
    ...(decision?.review && { review:decision.review }),
    ...(decision?.sensitivity && { sensitivity:decision.sensitivity }),
    nextCheck: decision ? decision.check + " " + nextCheck : nextCheck,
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
  for (const { name } of plan) {
    const fullSchema = evidenceFindings(name);
    const tool = defineObservationTool({
      id: "investigations/" + name, name,
      description: (c.synthetic ? demoWarning + " " : "") + guidance[name]
        + " Read-only startup snapshot for " + c.service + " (" + c.environment + "), UTC seconds [" + c.start + ", " + c.end + ")."
        + " Returns a decision, uncertainty and next check. Use detail=evidence to verify the calculations. Overlap is not causation.",
      input: obj({ detail: z.enum(["summary", "evidence"]).default("summary")
        .describe("Start with summary for the decision. Choose evidence in the same session for source measurements, timeline, gaps and sensitivity checks when available.") }),
      findings: z.union([summaryFindings, fullSchema]),
      async run({ detail }) {
        const result = report(name, c, records, origin);
        const findings = c.synthetic ? { ...result, synthetic: true, explanation: demoWarning + " " + result.explanation } : result;
        if (detail === "evidence") return findings;
        // Never issue a summary for evidence that fails validation or exceeds the wire limit.
        const full = prepareObservationEnvelope(name, { protocol: OBSERVATION_PROTOCOL, tool: name, findings }, fullSchema);
        if (!full.ok) throw new Error(full.reason);
        return executiveSummary(full.envelope.findings, name, demoWarning, createHash("sha256").update(full.json).digest("hex"));
      },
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
