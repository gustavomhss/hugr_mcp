import { examples, checkRun } from "./vercel.examples.mjs";

const env = "vercel/broken_env_recovery_check", retries = "vercel/deployment_failure_triage";
const canary = "vercel/canary_health_snapshot", drain = "vercel/log_drain_health_check";
const sandbox = "vercel/sandbox_incident_inspector", sso = "vercel/sso_lockout_diagnosis";
const teamId = "team_demo", project = "shop", base = { teamId, projectId: "prj_demo", project };

export const tasks = {
  [env]: {
    ...examples[env],
    options: { ...base, baselineId: "dpl_first", revisedId: "dpl_second", requiredAtBoth: ["API_HOST"] },
    question: "Which required build key disappeared between the two deployments?",
    requires: "Select two builds and list the names required at both. Key aliases follow list order.",
    expected: { decision: "build_deviations", "rows.0.key": "key1", "rows.0.baseline": "present",
      "rows.0.revised": "absent", "rows.0.transition": "new", "rows.0.later": "unknown" },
  },
  [retries]: {
    ...examples[retries],
    options: { ...base, lookbackSeconds: 600 },
    question: "Did a later production retry recover the failed revision in the last ten minutes?",
    requires: "Select a single-repository project and lookback. Deleted history cannot be checked.",
    expected: { history: "complete", observedFailures: 1, "groups.0.status": "recovered",
      "groups.0.latestAt": 1699999600, persistentProduction: [] },
    async mock(call) {
      const response = await examples[retries].mock(call);
      const rows = response.body.deployments;
      if (rows) {
        rows.unshift({ ...rows[0], id: "dpl_retry", uid: "dpl_retry", url: "retry.example.com",
          readyState: "READY", created: 1699999550000, createdAt: 1699999550000, ready: 1699999600000 });
        response.body.pagination.count = 2;
      }
      return response;
    },
  },
  [canary]: {
    ...examples[canary],
    excluded: { minimumRequests: 100 },
    query: { project, stage: "stageA" },
    options: { ...base, stage: "stageA", index: 0, mode: "checks_only" },
    question: "Did any checks fail or remain unresolved on the active canary deployment?",
    requires: "Select the project and active stage. Comparing error rates still needs traffic counters.",
    expected: { comparison: "inconclusive", reasons: ["partial_traffic"], canary: null, stable: null,
      canaryChecks: { passed: 1, failed: 1, unresolved: 1, complete: true } },
    async mock(call) {
      const response = await examples[canary].mock(call);
      const rows = response.body.runs;
      if (rows) {
        rows.push(checkRun("dpl_second", "check_failure", "run_failure", "failed", 8000),
          checkRun("dpl_second", "check_pending", "run_pending", null, 0));
      }
      return response;
    },
  },
  [drain]: {
    ...examples[drain],
    options: { ...base, drain: "sink", drainId: "drn_demo", mode: "probe_only" },
    query: { project, drain: "sink", start: 1700000000, end: 1700000000, graceSeconds: 0 },
    question: "Does the log drain report failing delivery health over the last 24 hours?",
    requires: "Select a single-project drain. Event-level delivery needs independent emissions and receipts.",
    expected: { probe: "negative", decision: "inconclusive", originComplete: false, destinationComplete: false,
      firstGapAt: null, events: [] },
  },
  [sandbox]: {
    ...examples[sandbox],
    excluded: { limitSeconds: 120 },
    query: { sandbox: "box" },
    options: { teamId, sandbox: "box", sessionId: "sbx_demo", mode: "starts_only" },
    question: "Which session commands have a recorded exit and which only have a start?",
    requires: "Select one session. Queue time and current running state need supervisor records.",
    expected: { selection: "partial", aboveLimit: [], "attempts.0.startedAt": 1699999780,
      "attempts.0.status": "unknown_state", "attempts.0.executionSeconds": null,
      "attempts.0.queueSeconds": null, "attempts.1.status": "finished" },
    async mock(call) {
      const response = await examples[sandbox].mock(call);
      const { command } = response.body;
      response.body = { commands: [command, { ...command, id: "cmd_other", startedAt: 1699999720000, exitCode: 1 }] };
      return response;
    },
  },
  [sso]: {
    ...examples[sso],
    options: { teamId, team: "teamA", userId: "uid_example", user: "memberA", at: 1699999700, mode: "events_only" },
    question: "Was a unique SSO event recorded for this member at the reported second?",
    requires: "Select one team member and exact second. Membership requires a separate change journal.",
    expected: { attempt: "recorded", outcome: "unknown", membershipAtAttempt: "unknown",
      basis: "partial_history", effectiveAt: null, timeline: [] },
  },
};
