// Each control implements its own decision over the original diagnostic
// answers. No plan, evaluator or expected label is passed into a control.
const decide = match => match ? "observed" : "not_observed";
const change = (name, edit) => (id, options) => {
  if (name === id) edit(options);
};

export const cases = [
  {
    template: "release_hidden_growth",
    criteria: "Require complete artifact and config comparisons with matching project and revisions. Match the build project and the issue baseline release to the new version. Require flat byte and key totals, positive artifact growth, an added key, a positive delta specifically on compile, and at least one above-limit project.",
    control(answers) {
      const art = answers["vercel/artifact_storage_audit"];
      const config = answers["vercel/edge_config_investigation"];
      const build = answers["vercel/build_cache_health"];
      const baseline = answers["sentry/pre_deploy_baseline_snapshot"];
      if (!art.complete || !config.complete || art.project !== config.project || art.project !== build.project ||
          art.before !== config.before || art.after !== config.after || art.after !== baseline.release) return "inconclusive";
      return decide(art.netBytes === 0 && art.knownGrowth > 0 && config.netKeys === 0 &&
        config.rows.some(row => row.state === "added") && baseline.aboveLimit.length > 0 &&
        build.rows.some(row => row.stage === "compile" && row.deltaSeconds > 0));
    },
    variants: [
      ["install-only", "not_observed", change("vercel/build_cache_health", options => {
        for (const row of options.records.at(-1).stages) row.seconds = row.stage === "compile" ? 40 : 90;
      })],
      ["other-release", "inconclusive", change("sentry/pre_deploy_baseline_snapshot", options => {
        options.release = "other";
      })],
    ],
  },
  {
    template: "incident_record_gaps",
    criteria: "Require one incident alias, a matching service and opening time where available, and complete deployment and automation catalogs. Check for a candidate, an association-only action, at least one known overdue channel even if another is unknown, and conflicting mitigation times.",
    control(answers) {
      const deploy = answers["pagerduty/deployment_rca"];
      const actions = answers["pagerduty/incident_automation_triage"];
      const update = answers["pagerduty/status_post_ready"];
      const review = answers["sentry/postmortem_builder"];
      if (deploy.deploymentCoverage !== "complete" || actions.catalogCoverage !== "complete" ||
          review.incident !== deploy.incident || [actions, update].some(a =>
            a.incident !== deploy.incident || a.service !== deploy.service || a.openedAt !== deploy.openedAt)) return "inconclusive";
      return decide(deploy.candidates.length > 0 && actions.actions.some(row => row.evidence === "association_only") &&
        update.updates.some(row => row.state === "overdue") &&
        review.milestones.some(row => row.milestone === "mitigated" && row.state === "conflict"));
    },
    variants: [
      ["single-mitigation", "not_observed", change("sentry/postmortem_builder", options => {
        options.transitions = options.transitions.filter(row => row.record !== "t4");
      })],
      ["other-incident", "inconclusive", change("sentry/postmortem_builder", options => {
        options.incident = "other";
        for (const row of options.transitions) row.incident = options.incident;
      })],
    ],
  },
  {
    template: "shift_triage",
    criteria: "Require one cutoff and complete transfer, decision and issue coverage. Check for an overdue transfer, a pending conflict, and an unassigned issue with recent events and action triage on the same row.",
    control(answers) {
      const log = answers["pagerduty/escalation_resolver"];
      const audit = answers["pagerduty/related_incident_audit"];
      const backlog = answers["sentry/error_backlog_overview"];
      if (log.cutoff !== audit.cutoff || log.cutoff !== backlog.end || log.coverage !== "complete" ||
          audit.coverage !== "complete" || backlog.moreIssues) return "inconclusive";
      return decide(log.transfers.some(row => row.state === "overdue") &&
        audit.pending.some(row => row.reason === "conflict") &&
        backlog.issues.some(row => row.owner === "unassigned" && row.action === "triage" && row.recentEvents > 0));
    },
    variants: [
      ["longer-deadline", "not_observed", change("pagerduty/escalation_resolver", options => {
        options.deadlineMinutes = 25;
      })],
      ["partial-log", "inconclusive", change("pagerduty/escalation_resolver", options => {
        options.log.coverage = "partial";
      })],
    ],
  },
  {
    template: "worker_capacity",
    criteria: "Require the same cutoff for worker, queue, pool and events, zero queue residual and zero event differences. Check for ready allocation with no deficit, queue accumulation and shortfall, an exceeded plan with an over-budget pool, and rising maintenance events.",
    control(answers) {
      const worker = answers["aws-lambda/function_health_snapshot"];
      const queue = answers["cloudflare/platform_incident_triage"];
      const pool = answers["supabase/replica_scale_readiness"];
      const events = answers["aws-rds/db_event_log"];
      if (worker.observedAt !== queue.ledger.window.end || worker.observedAt !== pool.checkedAt ||
          worker.observedAt !== events.end || queue.residual !== 0 || events.differenceCount !== 0) return "inconclusive";
      return decide(worker.state === "ready" && worker.deficit === 0 &&
        queue.assessment === "accumulation" && queue.shortfall > 0 && pool.plan === "exceeds" &&
        pool.pools.some(row => row.overBy > 0) && events.categories.some(row => row.category === "maintenance" && row.delta > 0));
    },
    variants: [
      ["smaller-plan", "not_observed", change("supabase/replica_scale_readiness", options => {
        options.requested = 1;
      })],
      ["earlier-queue", "inconclusive", change("cloudflare/platform_incident_triage", options => {
        options.window.start -= 60;
        options.window.end -= 60;
        options.ledger.window = { ...options.window };
      })],
    ],
  },
];
