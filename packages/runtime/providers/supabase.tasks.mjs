// Synthetic host selections. Queries include the arguments supplied by bindScope.
import { examples } from "./supabase.examples.mjs";

const migration = "supabase/schema_deploy_gate", recovery = "supabase/pitr_restore_readiness";
const pool = "supabase/connection_pool_diagnostics", fleet = "supabase/fleet_cost_audit";
const incident = "supabase/incident_triage";
const { ref, project } = examples[recovery].options;
const { at } = examples[incident].options;
const { organization, after } = examples[fleet].options;

export const tasks = {
  [recovery]: {
    ...examples[recovery],
    options: { ref },
    query: { project: "p_dd65eea0329dcb94b17187af", incidentAt: at, toleranceSeconds: 60 },
    question: "How close is the latest reported recovery point at or before the incident?",
    requires: "Project ref, incident time and tolerance. Restore success needs separate testing.",
    expected: { decision: "within", candidateAt: 1699999780, distanceSeconds: 20, issues: [] },
  },
  [migration]: {
    ...examples[migration],
    options: { ref, environment: project, manifest: { revision: "r2", versions: ["20260101000000"] } },
    question: "Does this project's applied history include the selected migration version?",
    requires: "Revision and target version. Content verification needs independent file hashes.",
    expected: { result: "inconclusive", coverage: "partial", applied: 1, "plan.0.application": "applied",
      "plan.0.content": "missing_both_hashes", verifiedPrefix: null, extras: [], unresolvedExtras: ["20260102000000"] },
  },
  [pool]: {
    ...examples[pool],
    options: { ref, project, pool: "principal", mode: "transaction", side: "client", identifier: { uniqueByMode: true },
      capacityUnchangedSince: at, readings: { start: at, samples: [[91, 1], [95, 3]] } },
    question: "Did client usage reach 90% with a queue for two consecutive minutes?",
    requires: "Minute connection and queue counts plus confirmation that the current limit applied throughout.",
    expected: { decision: "persistent_observed", "series.0.highWithQueue.0.start": 1699999800,
      "series.0.highWithQueue.0.minutes": 2, "series.0.gaps": [] },
  },
  [fleet]: {
    ...examples[fleet],
    options: { organization, account: "team", projects: [{ ref, project }], before: "unavailable", after },
    question: "How much did this organization's selected project incur on the current statement?",
    requires: "One gross charge statement. Deltas need a prior period and overages need budgets.",
    expected: { decision: "partial", issue: "coverage", currency: "USD", "projects.0.project": "app",
      "projects.0.afterMinor": 25, "projects.0.deltaMinor": null, "projects.0.overMinor": null },
  },
  [incident]: {
    ...examples[incident],
    options: { ref, project, release: "r2", at, minutesPerSide: 2, functions: { slug: "my-worker" } },
    question: "What logged HTTP 5xx rates did this function show before and after release?",
    requires: "Function slug, release time and window. An increase verdict needs independent log coverage.",
    expected: { decision: "unknown", issue: "incomplete", "rows.0.fn": "fn_71f145479816ff1cac9fc504",
      "rows.0.before.ratePercent": 2, "rows.0.after.ratePercent": 8, "rows.0.excessErrors": null },
  },
};
