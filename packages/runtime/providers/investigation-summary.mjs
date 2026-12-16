// Project only the validated report. Never parse display prose to infer a decision.
import { identifiers } from "./investigation-signals.mjs";

const signal = (f, role) => f.evidence.find(row => row.source === identifiers[role] && row.state !== "unknown");
const few = labels => labels.slice(0, 2).join(", ") + (labels.length > 2 ? " and " + (labels.length - 2) + " more" : "");
const sentences = (...parts) => parts.filter(Boolean).join(" ");
const count = (n, unit) => n + " " + unit + (n === 1 ? "" : "s");
const brief = (explanation, uncertainty, nextCheck) => ({ explanation, uncertainty, nextCheck });

function revenue(f) {
  const row = f.evidence.find(r => r.reason === "gross_captured" || r.reason === "revenue_change");
  if (!row) return brief("No comparable monetary observations.",
    "Failed orders alone cannot establish a revenue loss.", "Reconcile two complete periods in the same currency.");
  const m = row.metrics, gross = row.reason === "gross_captured";
  const concentration = f.sensitivity;
  return brief(sentences(
    gross ? "Gross captures changed by " + m.deltaDisplay + "."
      : "Reported revenue changed by " + m.deltaMinor + " minor units of " + m.currency + ".",
    concentration && "Excluding the largest adverse entry leaves a change of " + concentration.deltaWithoutLargestMinor + " minor units."),
    gross ? "Gross captures exclude refunds, fees and settlement." + (m.pending ? " Some charges are pending." : "")
      : "Signed amounts alone cannot identify refunds or lost orders.",
    m.pending ? "Recheck pending charges before comparing capture volume."
      : concentration ? "Verify the largest adverse entry and reconcile the order cohorts."
      : "Compare the order cohorts and reconcile refunds separately.");
}

// Unknown overall status can coexist with valid pairs when a peer is missing.
export function releaseComparison(rows) {
  return rows.find(r => r.source === identifiers.release && r.metrics.compared > 0);
}

export function describeComparison(rates) {
  return sentences(rates.higher + " of " + count(rates.compared, "matched route window") + " had higher error rates.",
    rates.unmatched && count(rates.unmatched, "unmatched route window") + " excluded.");
}

function deployment(f) {
  const release = releaseComparison(f.evidence), rates = release?.metrics, counts = signal(f, "errors")?.metrics;
  const unassigned = f.evidence.find(r => r.attribution)?.attribution.unknownVersionRequests;
  const low = release?.routeWindows?.find(w => w.sufficientVolume === false);
  const leaders = f.review?.leadingRoutes;
  const opposite = signal(f, "errors")?.rates?.filter(r => r.diverges).length;
  return brief(sentences(
    rates && describeComparison(rates),
    counts && "Error counts changed from " + counts.before + " to " + counts.after + ".",
    leaders?.length && "The largest modeled excess was on " + few(leaders) + ".")
      || "No comparable release rates or error counts.",
    sentences(unassigned && unassigned + " requests had unknown versions.",
      f.sensitivity?.direction === "uncertain" && "Their allocation could change the sign of excess errors.",
      low && "Insufficient request volume for a comparison requiring " + low.minimumRequests + " requests per version.",
      opposite && "Counts and rates moved in opposite directions for " + count(opposite, "operation") + ".")
      || "The measurements cannot establish which revision caused an error.",
    unassigned ? "Resolve missing versions before attributing errors to the release."
      : low ? "Collect enough requests on both versions before acting."
      : "Match serving revisions to error traces and compare against predecessor rates.");
}

function latency(f) {
  const mix = signal(f, "latency"), m = mix?.metrics, mean = signal(f, "metric")?.metrics;
  if (!mix && !mean) return brief("No comparable latency observations.",
    "The change in latency is unknown.", "Collect comparable samples for both periods.");
  const ranges = mix?.histogramRanges;
  const range = b => (b.aboveMs === null ? "" : "over " + b.aboveMs + " and ") + "at most " + b.throughMs + " ms";
  const recovery = mix?.jointRecovery, leading = mix?.routeScenarios?.[0];
  const tied = mix?.routeScenarios?.filter(r => r.modeledP95Ms === leading.modeledP95Ms).map(r => r.route);
  const context = f.sensitivity?.windows.find(w => w.measure === (mix?.state === "observed" ? "p95" : "mean"));
  return brief(sentences(
    m && "At the original route mix, p95 " + (ranges
      ? (m.deltaMs > 0 ? "rose from " : "went from ") + range(ranges.baseline) + " to " + range(ranges.reweighted)
      : "went from " + m.baselineP95Ms + " to " + m.reweightedP95Ms + " ms") + ".",
    mean && "Weighted mean went from " + mean.before + " to " + mean.after + " ms.",
    context && "The " + context.measure + " window overlapped queued connections for " +
      (context.queueAloneSeconds + context.bothSeconds) + " s and monitor interruptions for " +
      (context.interruptionAloneSeconds + context.bothSeconds) + " s."),
    sentences(ranges && "The exact change within histogram bounds is unknown.",
      context?.incompleteContext && "Context coverage is incomplete.",
      mix?.addedRoutes && "New routes are excluded from the fixed mix.",
      "Measurement windows cannot establish onset or cause."),
    recovery ? "Inspect " + few(recovery.exampleRoutes) + " together. Modeled recovery requires at least " + recovery.minimumRoutes + " routes."
      : leading && leading.modeledP95Ms < m.reweightedP95Ms ? "Inspect traces for " + few(tied) + (signal(f, "pool") ? " and compare queue waits." : ".")
      : mix ? "Compare request traces and shared dependencies across routes." : "Verify sample counts behind the weighted mean.");
}

function impact(f) {
  const row = signal(f, "impacts");
  if (!row) return brief("Service impact is inconclusive.", "Dependency paths alone cannot establish impact.",
    "Check service status history through the incident cutoff.");
  const m = row.metrics;
  const affected = row.labels.length ? " (" + few(row.labels) + ")" : "";
  if (!f.review) return brief(count(m.impacted, "service") + affected + " reported impact at " + m.observedAt + " UTC seconds.",
    "A single reading cannot establish duration or peak concurrency.", "Check service history before estimating downtime.");
  const current = row.currentImpact;
  const readings = current?.services.filter(s => s.status !== "unobserved");
  const impacted = readings?.filter(s => s.status === "impacted").map(s => s.serviceId);
  return brief(sentences(
    (m.impactedInWindow ? "History confirmed impact on " + count(m.impactedInWindow, "service") + affected
      : "History contains no confirmed impact intervals")
      + (m.unknownAtCutoff && !m.impactedAtCutoff ? " through cutoff " : " and " + m.impactedAtCutoff + " at cutoff ") + m.cutoff + ".",
    f.review.peakServices && "Confirmed impact peaked at " + count(f.review.peakServices, "service") + ".",
    readings?.length && "Separate reading at " + current.observedAt + " UTC seconds reported "
      + (impacted.length ? few(impacted) + " impacted" : "no impact among the services read")
      + (readings.some(s => s.diverges) ? ". This reading differs from cutoff." : ".")),
    sentences(readings?.length && "A point reading cannot establish duration or peak concurrency.",
      m.unknownAtCutoff && "Status at cutoff is unknown for " + count(m.unknownAtCutoff, "service") + ".",
      f.review.lowerBound && "Confirmed duration and peak are lower bounds.",
      "Dependency paths alone cannot establish impact."),
    f.sensitivity ? "Check the incident timeline at the first confirmed peak (" + f.sensitivity.start + " UTC seconds)."
      : "Verify the status history of each dependent service.");
}

function cost(f) {
  const bills = f.evidence.filter(r => ["cost_change", "billed_cost", "unblended_cost"].includes(r.reason));
  if (f.outcome === "inconclusive") return brief("No comparable cost ranking.",
    new Set(bills.map(r => r.metrics.currency)).size > 1 ? "The bills use different currencies."
      : "Component costs and current prices cannot establish total spend.",
    "Reconcile complete parent bills for matching periods in one currency.");
  if (bills.length === 1) {
    const [{provider, metrics}] = bills;
    const iso = at => new Date(at * 1000).toISOString();
    return brief(provider + " cost changed by " + metrics.deltaMinor + " minor units of " + metrics.currency + ".",
      sentences(metrics.calendar === "America/Los_Angeles" && "Vercel bills on Pacific days. Current period ["
        + iso(metrics.currentStart) + ", " + iso(metrics.currentEnd) + ").",
        "One bill cannot establish a cross-provider ranking."), "Reconcile line items for the selected billing scope.");
  }
  const highest = Math.max(...bills.map(r => r.metrics.deltaMinor));
  const leaders = bills.filter(r => r.metrics.deltaMinor === highest).map(r => r.provider);
  const minimum = f.sensitivity?.minimumFlatSets[0]?.providers.length;
  return brief(sentences(
    highest > 0 ? "Largest increase among comparable bills was " + highest + " minor units of " + bills[0].metrics.currency
      + " for " + leaders.join(", ") + "." : "No comparable bill increased.",
    f.review && "Combined change across the selected bills was " + f.review.netDeltaMinor + " minor units of " + f.review.currency + "."),
    bills.some(r => r.metrics.calendar === "America/Los_Angeles") ? "Compare calendar dates only. Vercel bills on Pacific days."
      : "Verify that billing scopes are disjoint. Components can duplicate parent costs.",
    minimum > 1 ? "Inspect the increases together. Holding one bill flat cannot erase the net rise."
      : "Reconcile line items for the selected billing scopes.");
}

function payment(f) {
  const m = signal(f, "payments")?.metrics;
  if (!m) return brief("Unrecovered payments are inconclusive.", "The selected cohort cannot establish a final count.",
    "Verify order coverage, pending attempts and the cutoff.");
  const units = { order: "order", commercial_order: "commercial order", payment_intent: "payment intent" };
  const r = f.review;
  return brief(sentences(count(m.failedOnly, units[m.unit]) + " had only failed attempts at cutoff and " + m.recovered + " recovered.",
    r && m.failedOnly && "Confirmed overlaps with monitor interruptions affected " + r.overlappingUnits + " of " + m.failedOnly + " unrecovered units."),
    sentences(r?.unknownOverlap && "Interruption overlap is unknown for " + r.unknownOverlap + " failed-only units.",
      (m.unresolvedOrders || m.pendingAttempts) && "Some attempts or orders remain unresolved.",
      "Timing alone cannot link a failure to an outage."),
    f.sensitivity?.afterLastHit ? "Review retries that still failed after an interruption."
      : "Match individual attempts to request logs and verify retry outcomes.");
}

const projections = {
  investigate_revenue_drop: revenue, investigate_deployment_regression: deployment,
  investigate_latency_spike: latency, investigate_incident_blast_radius: impact,
  investigate_cost_anomaly: cost, investigate_payment_failure: payment,
};

export function executiveSummary(f, name, warning, evidenceSha256) {
  const { service, environment, target, start, end, synthetic, question, outcome, coverage, gaps, causality } = f;
  const { explanation, uncertainty, nextCheck } = projections[name](f);
  return { detail: "summary", service, environment, target, start, end, ...(synthetic && { synthetic }),
    question, outcome, coverage, explanation: synthetic ? warning + " " + explanation : explanation,
    uncertainty, nextCheck, gaps, causality, sources: f.evidence.map(row => row.source), evidenceSha256 };
}
