// Portable investigations. All account choices and provider requests belong to
// the host. Each scope identifies the relationships an operator must confirm.
const artifacts = "vercel/artifact_storage_audit";
const builds = "vercel/build_cache_health";
const config = "vercel/edge_config_investigation";
const promotion = "vercel/check_gated_promotion";
const rollback = "vercel/canary_rollback_context";
const flags = "vercel/feature_flag_deployment_state";
const baseline = "sentry/pre_deploy_baseline_snapshot";
const milestones = "sentry/postmortem_builder";
const backlog = "sentry/error_backlog_overview";
const timestamps = "sentry/issue_triage_and_forensics";
const deploy = "pagerduty/deployment_rca";
const status = "pagerduty/status_post_ready";
const automation = "pagerduty/incident_automation_triage";
const handoff = "pagerduty/escalation_resolver";
const duplicates = "pagerduty/related_incident_audit";
const rehearsal = "pagerduty/workflow_finder";
const monitor = "cloudflare/incident_triage";
const notices = "cloudflare/bgp_anomaly_investigation";
const queue = "cloudflare/platform_incident_triage";
const worker = "aws-lambda/function_health_snapshot";
const events = "aws-rds/db_event_log";
const pool = "supabase/replica_scale_readiness";
const storage = "supabase/storage_compliance_snapshot";
const declines = "stripe/authorization_pattern_analysis";
const challenge = "stripe/payment_3ds_diagnosis";
const deliveries = "stripe/webhook_delivery_lag_vs_edge";
const disputes = "stripe/dispute_portfolio_review";
const warnings = "stripe/fraud_coverage_gap_analysis";
const ledger = "stripe/balance_fund_flow_reconciliation";
const invoices = "stripe/price_migration_verifier";

const eq = (field, value) => ({ field, op: "eq", value });
const positive = field => ({ field, op: "gt", value: 0 });
const any = field => ({ field, op: "count_gt", value: 0 });
const requireValue = (field, value) => ({ ...eq(field, value), guard: true });
const count = (rows, ...where) => ({ rows, where, aggregate: "count", op: "gt", value: 0 });
const source = (id, ...checks) => ({ id, checks });
const after = (step, ...dependsOn) => ({ ...step, dependsOn });
const join = (kind, ...pairs) => ({ kind, fields: pairs.map(([id, field]) => ({ id, field })) });
const same = (kind, field, ...ids) => join(kind, ...ids.map(id => [id, field]));
const question = (id, title, scope, steps, ...align) => ({
  id, question: title, scope, plan: { version: 2, linked: true, match: "all", steps, align },
});
const maintenance = () => source(events, requireValue("differenceCount", 0),
  count("categories", eq("category", "maintenance"), positive("delta")));
const outage = () => source(monitor, requireValue("interruptionsComplete", true), positive("interruptedMinutes"));
const pressured = () => source(pool, eq("plan", "exceeds"), count("pools", positive("overBy")));
const growing = () => source(queue, requireValue("residual", 0), eq("assessment", "accumulation"), positive("shortfall"));
const unresolved = () => source(promotion, count("rows", eq("result", "failed")), any("unresolved"));
const late = () => source(status, eq("updates[].state", "overdue"));
const missingOwner = () => source(backlog, requireValue("moreIssues", false),
  count("issues", eq("owner", "unassigned"), eq("action", "triage"), positive("recentEvents")));
const disputed = () => source(milestones,
  count("milestones", eq("milestone", "mitigated"), eq("state", "conflict")));
const above = () => source(baseline, any("aboveLimit"));
const loss = () => source(disputes, requireValue("unmatchedRevisions", 0), positive("lostMinor"));
const handover = () => source(handoff, requireValue("coverage", "complete"), count("transfers", eq("state", "overdue")));
const failedExercise = () => source(rehearsal,
  count("comparison", eq("state", "regressed"), eq("criterionChanged", false)));

export function deepCatalog() {
  return [
    question("release_hidden_growth",
      "Did compilation slow while unchanged totals hid artifact growth and added configuration keys on a release already above its issue limit?",
      "Select two complete manifests and comparable builds for one project. Map the later release to the issue baseline. Check the actual stage and revisions before attributing a slowdown.", [
        source(artifacts, requireValue("complete", true), eq("netBytes", 0), positive("knownGrowth")),
        source(config, requireValue("complete", true), eq("netKeys", 0), count("rows", eq("state", "added"))),
        source(builds, count("rows", eq("stage", "compile"), positive("deltaSeconds"))),
        above(),
      ], same("identity", "project", artifacts, config, builds), same("identity", "before", artifacts, config),
      join("identity", [artifacts, "after"], [config, "after"], [baseline, "release"])),

    question("cutover_review",
      "Does a release with failed checks also have a rollback conflict, an unexpected flag, configuration churn, a high issue baseline and unowned errors?",
      "Select the same release, project and environment in the promotion, rollback, flag and configuration records. The baseline covers the project, including pre-existing issues. Review the six signals separately before changing traffic.", [
        unresolved(),
        after(source(rollback, any("conflicts")), promotion),
        source(flags, requireValue("baselineComplete", true), requireValue("revisedComplete", true), any("unexpected")),
        source(config, requireValue("complete", true), count("rows", eq("state", "added"))),
        above(), missingOwner(),
      ], join("identity", [config, "after"], [baseline, "release"]), join("time", [baseline, "observedAt"], [backlog, "end"])),

    question("incident_record_gaps",
      "For the incident under review, is there a candidate deployment, an unverified action, an overdue update and conflicting mitigation times?",
      "Use a common incident alias and service. Current dependencies can differ from the graph at opening. Association cannot establish execution or a remedy.", [
        source(deploy, requireValue("deploymentCoverage", "complete"), any("candidates")),
        source(automation, requireValue("catalogCoverage", "complete"), count("actions", eq("evidence", "association_only"))),
        late(), disputed(),
      ], same("identity", "incident", deploy, automation, status, milestones),
      same("identity", "service", deploy, automation, status), same("time", "openedAt", deploy, automation, status)),

    question("outage_communications",
      "During the incident window, did a routing notice and a measured interruption coincide with a missed update and a disputed mitigation time?",
      "Map the route inventory and monitor to this incident. Match opening and reporting bounds. The individual events can occur at different times inside that window.", [
        source(notices, requireValue("inventoryComplete", true), requireValue("noticesComplete", true),
          count("timeline", eq("classification", "coincides"))),
        outage(), late(), disputed(),
      ], same("identity", "incident", status, milestones),
      join("time", [notices, "window.start"], [monitor, "window.start"], [status, "openedAt"]),
      join("time", [notices, "window.end"], [monitor, "window.end"], [status, "cutoff"])),

    question("shift_triage",
      "At handoff, are there overdue transfers, contradictory incident decisions and active unassigned errors needing triage?",
      "Select one team's transfer log, incident review queue and project backlog. A shared cutoff identifies work for review without assigning errors to particular transfers.", [
        handover(), source(duplicates, requireValue("coverage", "complete"), count("pending", eq("reason", "conflict"))),
        missingOwner(),
      ], join("time", [handoff, "cutoff"], [duplicates, "cutoff"], [backlog, "end"])),

    question("maintenance_recovery",
      "Did database maintenance events increase during an interrupted service window with a regressed failover exercise?",
      "Map the monitored service to this database and exercise. Compare rehearsals run under the same criteria. Timing alone cannot identify what caused the interruption.", [
        maintenance(), outage(), failedExercise(),
      ], join("time", [events, "split"], [monitor, "window.start"], [rehearsal, "beforeAt"]),
      join("time", [events, "end"], [monitor, "window.end"], [rehearsal, "afterAt"])),

    question("reporting_clock_conflict",
      "Does a disputed mitigation timeline also need event timestamp reconciliation and review of an overdue status update?",
      "Choose events from the incident investigation and a shared reporting cutoff. The event clock difference alone cannot invalidate a mitigation record.", [
        disputed(), source(timestamps, requireValue("moreEvents", false), count("events", eq("reason", "clock_difference"))),
        late(),
      ], same("identity", "incident", milestones, status), join("time", [timestamps, "end"], [status, "cutoff"])),

    question("checkout_mix_review",
      "Did card declines rise with a flat fixed-mix rate, a pending payment challenge and a measured interruption overlapping the recent checkout window?",
      "Check one payment account and confirm the latest attempt belongs to the recent cohort. Map the monitor to checkout and review the periods. One payment or interruption cannot explain the portfolio.", [
        source(declines, requireValue("commonBrands.baselineCoverage", 1), requireValue("commonBrands.recentCoverage", 1),
          { field: "recent.declineRate", op: "gt", than: "baseline.declineRate" }, eq("commonBrands.deltaPercentagePoints", 0)),
        source(challenge, requireValue("latestAttempt", true), eq("currentStatus", "requires_action")), outage(),
      ], same("identity", "currency", declines, challenge), same("identity", "live", declines, challenge)),

    question("delivery_denominator",
      "Did the delayed share fall while deliveries remain unresolved, the consumer queue grows and the destination monitor reports interruption?",
      "Use a destination alias shared with the monitor. Verify its queue and compare the delivery follow-up horizon to the queue window. A lower measured share alone cannot establish recovery.", [
        source(deliveries, requireValue("complete", true), positive("recent.unresolved"),
          { field: "recent.delayedShare", op: "lt", than: "baseline.delayedShare" }),
        growing(), outage(),
      ], join("identity", [deliveries, "destination"], [monitor, "monitor"]),
      join("time", [queue, "ledger.window.end"], [monitor, "window.end"])),

    question("settlement_exceptions",
      "Did a temporary ledger discrepancy clear despite an incorrect first regular invoice subtotal and dispute losses?",
      "Choose one account, mode and currency. Match the opening timestamp to the plan change. Invoice and dispute records require separate references before allocating a balance difference.", [
        source(ledger, { field: "firstDifferenceAt", op: "gt", value: -1 }, eq("overallDifferenceMinor", 0)),
        source(invoices, count("items", eq("result", "wrong_subtotal"))), loss(),
      ], "currency", "live", join("time", [ledger, "opening.at"], [invoices, "changeAt"])),

    question("dispute_evidence_gaps",
      "Did the lost dispute have an earlier warning, and are transaction references still pending in the evidence queue?",
      "Use one account and review start. Match exactly one loss and one previously warned dispute by reference. The separate transaction queue can cover other disputes.", [
        source(disputes, requireValue("unmatchedRevisions", 0), count("decisions", eq("result", "lost"), positive("amountMinor"))),
        source(warnings, count("disputes", positive("before"))),
        source("stripe/transaction_dispute_evidence_chain", count("pending", eq("kind", "transaction"))),
      ], "live", same("identity", "currency", disputes, warnings), same("time", "since", disputes, warnings),
      { kind: "identity", fields: [
        { id: disputes, field: "dispute", check: 1 },
        { id: warnings, field: "dispute", check: 0 },
      ] }),

    question("worker_capacity",
      "Is the worker ready at the requested allocation while the queue misses target, the replica plan exceeds pool capacity and maintenance events rise?",
      "Select one worker, its queue and backing services. Confirm that the proposed replicas consume the measured pool. Readiness and a joint cutoff cannot identify a bottleneck.", [
        source(worker, eq("state", "ready"), eq("deficit", 0)), growing(), pressured(), maintenance(),
      ], join("time", [worker, "observedAt"], [queue, "ledger.window.end"], [pool, "checkedAt"], [events, "end"])),

    question("partition_cutover",
      "Do matched storage partitions show offsetting shortages and excesses while replica headroom is insufficient and the transfer queue accumulates work?",
      "Match the bucket transfer, replica pool and transfer queue. Partition discrepancies do not establish missing files. Verify logical keys and byte units before retrying a transfer.", [
        source(storage, requireValue("unit", "bytes"), positive("totals.shortageBytes"), positive("totals.excessBytes"),
          { rows: "pairs", where: [], field: "deltaBytes", aggregate: "sum", op: "eq", value: 0 }),
        pressured(), growing(),
      ], join("time", [storage, "at"], [pool, "measuredAt"], [queue, "ledger.window.start"]),
      join("time", [pool, "checkedAt"], [queue, "ledger.window.end"])),

    question("release_ownership",
      "Do failed promotion checks coincide with an above-limit project, unowned active errors and event timestamps that disagree?",
      "Check the selected release, project and environment. The sampled event can belong to another issue. Review the specific issue before changing ownership.", [
        unresolved(), above(), missingOwner(), source(timestamps, requireValue("moreEvents", false),
          count("events", eq("reason", "clock_difference"))),
      ], join("time", [baseline, "observedAt"], [backlog, "end"], [timestamps, "end"])),

    question("recovery_handoff",
      "At a failover review with a regressed step, do pool limits, overdue transfers and missed incident updates all require attention?",
      "Use the affected service's rehearsal, proposed replica plan, response shift and incident update log. The shared cutoff is a review boundary and cannot order the events.", [
        failedExercise(), after(pressured(), rehearsal), handover(), late(),
      ], join("time", [rehearsal, "afterAt"], [pool, "checkedAt"], [handoff, "cutoff"], [status, "cutoff"])),
  ];
}
