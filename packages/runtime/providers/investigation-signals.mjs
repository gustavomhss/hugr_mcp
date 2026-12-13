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
    const state = a.failedOnly ? "observed" : a.inconclusive || a.pendingAttempts || !a.orders.length
      ? "unknown" : "not_observed";
    return signal(state, "order_cohort_at_cutoff", {
      failedOnly: a.failedOnly, recovered: a.recovered, pendingAttempts: a.pendingAttempts,
      failedAttempts: a.failedAttempts, unresolvedOrders: a.inconclusive, cutoff: q.cutoff,
    }, [span(q.windowStart, q.windowEnd)]);
  },
  release(a) {
    if (a.state !== "observed") return gap(a.state);
    const compared = a.windows.filter(w => w.assignedRate !== "inconclusive");
    if (!compared.length) return gap("no_matched_routes");
    const higher = compared.filter(w => w.assignedRate === "higher");
    return signal(higher.length ? "observed" : compared.length < a.windows.length ? "unknown" : "not_observed",
      "release_route_error_rates", { higher: higher.length, compared: compared.length,
        unmatched: a.windows.length - compared.length, maxDeltaPoints: Math.max(...compared.map(w => w.deltaPercentagePoints)) },
      (higher.length ? higher : compared).map(w => span(w.start, w.end)), higher.map(w => w.route));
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
    return comparison(after > before, "matched_duration_error_counts", {
      before, after, delta: after - before, secondsPerWindow: a.secondsPerWindow,
    }, [span(q.changeAt, q.changeAt + a.secondsPerWindow)]);
  },
  latency(a, q) {
    if (a.state !== "compared" || a.reweightedP95Ms === null || a.baselineP95Ms === null) return gap(a.state);
    const { baselineP95Ms, recentP95Ms, reweightedP95Ms } = a;
    return comparison(reweightedP95Ms > baselineP95Ms, "p95_at_baseline_route_mix",
      { baselineP95Ms, recentP95Ms, reweightedP95Ms, deltaMs: reweightedP95Ms - baselineP95Ms },
      [span(q.split, q.end)], a.worsenedRoutes);
  },
  metric(a, q, source) {
    const { start, period, periods } = source.options;
    if (a.missingSeconds || a.rejected.length || periods % 2 || a.used.length !== periods) return gap("unpaired_periods");
    const split = start + period * periods / 2;
    const mean = rows => sum(rows, r => r.average * r.samples) / sum(rows, r => r.samples);
    const before = mean(a.used.filter(r => r.at < split)), after = mean(a.used.filter(r => r.at >= split));
    if (![before, after].every(Number.isFinite)) return gap("no_samples");
    return comparison(after > before, "sample_weighted_mean_ms", { before, after, deltaMs: after - before },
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
    return signal(positive ? "observed" : a.gaps.length || !a.interruptionsComplete ? "unknown" : "not_observed",
      "monitor_interruptions", { interruptedMinutes: a.interruptedMinutes, coveredMinutes: a.coveredMinutes,
        gaps: a.gaps.length, complete: a.interruptionsComplete }, positive ? a.observedInterruptions : [a.window]);
  },
  impacts(a, q, source, c, at) {
    const current = a.currentImpacts;
    if (current) return comparison(current.count > 0, "current_impacts_only", { impacted: current.count },
      [point(current.observedAt)], current.serviceIds);
    const affected = a.services.filter(s => s.decision === "impacted").map(s => s.serviceId);
    const cutoff = source.data?.cutoff ?? source.options?.cutoff ?? at;
    const unknown = a.coverage !== "complete" || !a.services.length || a.services.some(s => s.decision === "inconclusive");
    return signal(affected.length ? "observed" : unknown ? "unknown" : "not_observed",
      "status_at_incident_cutoff", { impacted: affected.length, services: a.services.length, complete: !unknown },
      [point(cutoff - 1)], affected);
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
