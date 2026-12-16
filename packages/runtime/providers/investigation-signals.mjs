import { latencyUnits } from "./tasks/aws-metrics.mjs";

// Only normalized observations from the existing typed adapters reach these projections.
// An interval describes the measurement support, never an inferred onset.
const span = (start, end) => ({ start, end });
const point = at => span(at, at + 1);
const sum = (rows, f) => rows.reduce((s, row) => s + f(row), 0);
const signal = (state, reason, metrics = {}, ranges = [], labels = []) =>
  ({ state, reason, metrics, ranges, labels });
const gap = reason => signal("unknown", reason);
const comparison = (test, reason, metrics, ranges, labels) =>
  signal(test ? "observed" : "not_observed", reason, metrics, ranges, labels);

export const identifiers = {
  payments: "stripe/payment_failure_triage",
  release: "sentry/deploy_regression_report",
  deployment: "vercel/deployment_failure_triage",
  errors: "aws-cloudwatch/log_error_investigation",
  latency: "sentry/latency_spike_investigation",
  metric: "aws-cloudwatch/get_metric_statistics",
  pool: "supabase/connection_pool_diagnostics",
  interruptions: "cloudflare/incident_triage",
  impacts: "pagerduty/incident_health_snapshot",
  dependencies: "pagerduty/service_topology_snapshot",
  event: "sentry/issue_triage_and_forensics",
  rds: "aws-rds/db_cost_optimizer",
  projects: "supabase/fleet_cost_audit",
};

export const project = {
  payments(a, q, source, c) {
    // Cohort outcomes can include events after the order-creation window.
    // A later cutoff must not turn an in-window failure into an apparent recovery.
    if (q.cutoff > c.end) return signal("unknown", "cutoff_outside_case", { cutoff: q.cutoff });
    if (a.coverage !== "complete") return gap(a.coverage);
    const cohort = a.commercial ?? a;
    const unit = a.commercial ? "commercial_order" : a.intentCount !== undefined || source.options ? "payment_intent" : "order";
    const state = cohort.failedOnly ? "observed" : cohort.inconclusive || a.pendingAttempts || !cohort.orders.length
      ? "unknown" : "not_observed";
    // Only linked terminal failures can support a temporal hypothesis. The
    // inclusive event cutoff may coincide with the exclusive end of this case.
    const failed = cohort.orders.filter(o => o.outcome === "failedOnly");
    const support = failed.map(o => ({ expected:o.failed, times:(o.failureTimes ?? [])
      .filter(at => Number.isSafeInteger(at) && at >= q.windowStart && at <= q.cutoff && at < c.end) }));
    const times = support.flatMap(o => o.times);
    return {
      ...signal(state, "order_cohort_at_cutoff", {
        failedOnly: cohort.failedOnly, recovered: cohort.recovered, pendingAttempts: a.pendingAttempts,
        failedAttempts: a.failedAttempts, unresolvedOrders: cohort.inconclusive, cutoff: q.cutoff,
        windowStart: q.windowStart, windowEnd: q.windowEnd, timedFailures: times.length,
        unit, complete: times.length === sum(failed, o => o.failed),
      }, times.map(point)),
      support, contextWindow: span(q.windowStart, q.windowEnd),
    };
  },
  release(a, q, source, c) {
    // A partial comparison can mean missing peers OR incomplete collection.
    // Only the former preserves measured directions.
    const coverage = source.data?.traffic.coverage ?? source.options?.coverage;
    if (!["observed", "partial", "no_pair"].includes(a.state)) return gap(a.state);
    if (a.windows.some(w => w.start < c.start || w.end > c.end)) return gap("outside_window");
    const attribution = {
      releaseRequests: sum(a.windows, w => w.release?.requests ?? 0),
      previousRequests: sum(a.windows, w => w.previous?.requests ?? 0),
      otherVersionRequests: sum(a.windows, w => w.otherVersionRequests),
      unknownVersionRequests: sum(a.windows, w => w.unknownVersionRequests),
      unknownVersionWithError: sum(a.windows, w => w.unknownVersionWithError ?? 0),
    };
    if (coverage !== "complete") return { ...gap(a.state), attribution };
    const counts = row => row && { requests: row.requests, withError: row.withError };
    const compared = a.windows.filter(w => Number.isFinite(w.deltaPercentagePoints) && w.assignedRate !== "inconclusive");
    const unmatched = a.windows.filter(w => !compared.includes(w));
    const higher = compared.filter(w => w.assignedRate === "higher");
    return {
      ...signal(higher.length ? "observed" : unmatched.length ? "unknown" : "not_observed",
        compared.length ? "release_route_error_rates" : "no_matched_routes", {
          higher: higher.length, compared: compared.length, unmatched: unmatched.length,
          maxDeltaPoints: compared.length ? Math.max(...compared.map(w => w.deltaPercentagePoints)) : null,
        }, (higher.length ? higher : compared).map(w => span(w.start, w.end)), higher.map(w => w.route)),
      attribution,
      routeWindows: a.windows.map(w => ({
        route: w.route, start: w.start, end: w.end, deltaPercentagePoints: w.deltaPercentagePoints,
        release: counts(w.release), previous: counts(w.previous),
        ...(w.unknownVersionRequests && { unknownVersionRequests: w.unknownVersionRequests, unknownVersionWithError: w.unknownVersionWithError }),
        ...(w.otherVersionRequests && { otherVersionRequests: w.otherVersionRequests }),
        ...(w.minimumRequests === undefined ? {} : { minimumRequests: w.minimumRequests, sufficientVolume: w.sufficientVolume }),
      })),
      unmatchedLabels: [...new Set(unmatched.map(w => w.route))],
    };
  },
  deployment(a, q, source, c) {
    if (a.history !== "complete") return gap(a.history);
    const selected = a.groups.filter(g => g.target === c.target);
    const failures = selected.filter(g => g.status === "persistent");
    const unresolved = selected.filter(g => ["pending", "unknown"].includes(g.status));
    return signal(failures.length ? "observed" : unresolved.length ? "unknown" : "not_observed",
      "failed_revisions_at_last_attempt", { persistent: failures.length, unresolved: unresolved.length,
        recovered: selected.filter(g => g.status === "recovered").length },
      failures.length ? failures.map(g => point(g.latestAt)) : [span(q.start, q.end + 1)],
      failures.map(g => g.revision));
  },
  errors(a, q) {
    if (a.status !== "complete") return gap(a.status);
    const before = sum(a.groups, g => g.before), after = sum(a.groups, g => g.after);
    const counts = comparison(after > before, "matched_duration_error_counts", {
      before, after, delta: after - before, secondsPerWindow: a.secondsPerWindow,
    }, [span(q.changeAt, q.changeAt + a.secondsPerWindow)]);
    if (!a.rates?.length) return counts;
    // Opposite directions require at least three events per operation. The
    // 40-event limit guarantees all such rows fit in the first 13 slots.
    const rates = a.rates.map(r => ({ ...r, diverges: r.status === "complete"
      ? (r.after - r.before) * r.deltaPoints < 0 : null }))
      .sort((a, b) => Number(b.diverges) - Number(a.diverges)
        || Number(b.status === "complete") - Number(a.status === "complete"));
    return { ...counts, rates: rates.slice(0, 13), omittedRates: Math.max(0, rates.length - 13),
      metrics: { ...counts.metrics, incompleteRates: rates.filter(r => r.status !== "complete").length } };
  },
  latency(a, q) {
    const { baselineP95Ms, recentP95Ms, reweightedP95Ms, worsenedRoutes } = a.exact ?? a;
    if (a.state !== "compared" || ![baselineP95Ms, recentP95Ms, reweightedP95Ms].every(Number.isFinite)) return gap(a.state);
    const mix = comparison(reweightedP95Ms > baselineP95Ms, "p95_at_baseline_route_mix",
      { baselineP95Ms, recentP95Ms, reweightedP95Ms, deltaMs: reweightedP95Ms - baselineP95Ms,
        p95Method: a.exact ? "samples" : "histogram" },
      [span(q.split, q.end)], worsenedRoutes);
    if (!a.exact) mix.histogramRanges = a.histogramRanges;
    if (a.routeScenarios) mix.routeScenarios = a.routeScenarios;
    if (a.jointRecovery) mix.jointRecovery = a.jointRecovery;
    if (a.addedRoutes?.length) {
      mix.addedRoutes = a.addedRoutes;
      mix.metrics.addedRouteSamples = sum(a.addedRoutes, r => r.recentSamples);
      mix.metrics.recentSamples = sum(a.routes, r => r.recentSamples ?? 0);
    }
    return mix;
  },
  metric(a, q, source) {
    const { start, period, periods } = source.options;
    if (a.missingSeconds || a.rejected.length || periods % 2 || a.used.length !== periods) return gap("unpaired_periods");
    const split = start + period * periods / 2;
    // Compare the supplied decimal means exactly in the adapter's units
    // (10^-324 ms). Divide only for presentation, with 20 guard digits.
    const totals = rows => ({
      units: rows.reduce((n, r) => n + latencyUnits(r.average) * BigInt(r.samples), 0n),
      samples: BigInt(sum(rows, r => r.samples)),
    });
    const left = totals(a.used.filter(r => r.at < split)), right = totals(a.used.filter(r => r.at >= split));
    if (!left.samples || !right.samples) return gap("no_samples");
    const difference = right.units * left.samples - left.units * right.samples;
    const ms = (units, samples) => Number(String(units * 10n ** 20n / samples) + "e-344");
    return comparison(difference > 0n, "sample_weighted_mean_ms", {
      before: ms(left.units, left.samples), after: ms(right.units, right.samples),
      deltaMs: ms(difference, left.samples * right.samples),
    },
      [span(split, start + periods * period)]);
  },
  pool(a, q) {
    if (a.decision === "inconclusive") return gap(a.decision);
    const pressure = a.series.flatMap(s => s.highWithQueue).filter(r => r.minutes >= 2);
    return comparison(pressure.length > 0, "queued_high_utilization", { intervals: pressure.length,
      thresholdPercent: q.reviewAtPercent, gaps: sum(a.series, s => s.gaps.length) },
    pressure.length ? pressure.map(r => span(r.start, r.start + r.minutes * 60)) : [span(q.start, q.start + q.minutes * 60)]);
  },
  interruptions(a) {
    const positive = a.observedInterruptions.length > 0;
    return { ...signal(positive ? "observed" : a.gaps.length || !a.interruptionsComplete ? "unknown" : "not_observed",
      "monitor_interruptions", { interruptedMinutes: a.interruptedMinutes, coveredMinutes: a.coveredMinutes,
        gaps: a.gaps.length, complete: a.interruptionsComplete }, positive ? a.observedInterruptions : [a.window]),
      support: { window:a.window, gaps:a.gaps, interruptions:a.observedInterruptions } };
  },
  impacts(a, q, source, c) {
    const current = a.currentImpacts;
    if (current) return comparison(current.count > 0, "current_impacts_only", {
      impacted: current.count, observedAt: current.observedAt, complete: false,
      confirmedSeconds: null, serviceSeconds: null, peakServices: null, simultaneousSeconds: null,
    },
      [point(current.observedAt)], current.serviceIds);
    if (a.coverage === "scope_mismatch") return gap(a.coverage);
    const cutoff = a.cutoff ?? source.data?.cutoff ?? source.options?.cutoff;
    if (!(c.start < cutoff && cutoff <= c.end)) return gap("cutoff_outside_case");
    // Unlike aggregate counters, a confirmed continuous status remains true
    // over its intersection with the case. Never bridge uncertain intervals.
    const ranges = a.services.flatMap(s => s.impactIntervals
      .filter(r => r.end > c.start)
      .map(r => ({ serviceId: s.serviceId, start: Math.max(c.start, r.start), end: r.end })));
    const affected = [...new Set(ranges.map(r => r.serviceId))];
    const cutoffLabels = a.services.filter(s => s.decision === "impacted").map(s => s.serviceId);
    // An observed operational tail may be too short to prove recovery while
    // still establishing the status at cutoff. Truncated history cannot do so.
    const historyComplete = source.data?.historyComplete ?? source.options?.historyComplete;
    const unknownCutoffLabels = a.services.filter(s => s.decision === "inconclusive"
      && (!historyComplete || s.observedOperationalSince === null)).map(s => s.serviceId);
    const complete = a.coverage === "complete" && cutoff === c.end;
    // Keep the point read separate. It cannot extend an interval, establish a
    // relapse time or support a historical overlap after the exclusive cutoff.
    const observedAt = a.services[0]?.currentImpact?.observedAt;
    const currentImpact = observedAt >= cutoff && observedAt < c.end && {
      observedAt, services: a.services.map(({ serviceId, currentImpact: { status, diverges } }) =>
        ({ serviceId, status, diverges })),
    };
    const observed = affected.length > 0 || (currentImpact && currentImpact.services.some(s => s.status === "impacted"));
    return {
      ...signal(observed ? "observed" : complete ? "not_observed" : "unknown",
        "historical_impacts", { impacted: cutoffLabels.length, impactedAtCutoff: cutoffLabels.length,
          impactedInWindow: affected.length, unknownAtCutoff: unknownCutoffLabels.length, cutoff, services: a.services.length, complete,
          uncertainIntervals: sum(a.services, s => s.uncertainIntervals.filter(r => r.end > c.start).length) },
        ranges, affected),
      cutoffLabels, unknownCutoffLabels,
      ...(currentImpact && { currentImpact }),
    };
  },
  dependencies(a) {
    return signal("context", "reachable_not_confirmed_impact", { reachable: a.paths.length,
      partialPaths: a.paths.filter(p => p.partialLists.length).length }, [], a.paths.map(p => p.service));
  },
  event(a) {
    const selected = a.events.find(e => e.event === a.selected && e.reason === "eligible");
    if (!selected) return gap("no_verified_event");
    return signal("observed", "verified_issue_event", { moreEvents: a.moreEvents, environmentVerified: false },
      [point(Math.floor(selected.detailUs / 1e6))], [a.selected]);
  },
  rds(a, q, source, c) {
    if (!a.periodMatches || a.billing !== "complete" || a.inventory !== "complete"
        || a.conflictIds.length || q.start !== c.start || q.end !== c.end) return gap("unmatched_billing");
    const direct = a.instances.filter(i => i.directMinor !== null);
    if (!direct.length) return gap("no_attributed_cost");
    return signal("context", "attributed_rds_only", { currency: a.currency, instances: direct.length,
      directMinor: sum(direct, i => i.directMinor) }, [span(q.start, q.end)]);
  },
  projects(a, q, source, c) {
    const data = source.data ?? source.options;
    if (a.decision !== "compared" || data.after?.start !== c.start || data.after.end !== c.end
        || data.before?.end !== c.start || data.before.start !== c.start - (c.end - c.start)) return gap("unmatched_billing");
    const ranked = a.projects.filter(p => p.deltaMinor !== null).sort((l, r) => r.deltaMinor - l.deltaMinor);
    if (!ranked.length) return gap("no_matched_projects");
    return signal("context", "supabase_project_changes", { currency: a.currency, largestDeltaMinor: ranked[0].deltaMinor },
      [span(c.start, c.end)], [ranked[0].project]);
  },
};
