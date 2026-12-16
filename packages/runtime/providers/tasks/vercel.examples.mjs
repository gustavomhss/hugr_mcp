import { checkRun, ownerDeployment, rollingRelease } from "../vercel.examples.mjs";

const now = 1700000000;
const createdAt = "2023-11-01T00:00:00Z";
const teamId = "team_demo", projectId = "prj_demo", project = "store";
const scope = { teamId, projectId }, revision = "a".repeat(40);
const pair = { projectId, environment: "production", baselineId: "dpl_a", revisedId: "dpl_b" };
const response = body => ({ body, headers: {} });
function detail(path) {
  return response({ ...ownerDeployment(path.split("/").at(-1), (now - 899) * 1000),
    gitSource: { type: "github", repoId: 123, sha: revision } });
}
function example(question, requires, options, expected, mock) {
  return { question, requires, options, expected, query: {}, now, ...(mock ? { mock } : {}) };
}
const manifest = (release, rows) => ({ project, release, complete: true, rows });
function build(n, seconds) {
  return { project, revision: "rev" + n, build: "job" + n, at: now - 10 + n, command: "compile",
    environment: "production", profile: "standard", cache: "unknown",
    stages: [{ stage: "install", seconds: 20 }, { stage: "compile", seconds }] };
}
const switches = (a, b, c, owner = project) => [
  { control: "A", value: a, project }, { control: "B", value: b, project }, { control: "C", value: c, project: owner },
];
const route = { route: "orders", methods: ["GET", "POST"], type: "rewrite", destination: "backend" };
const report = (at, methods, destination) => ({ project, manifest: "policyA", at, rows: [{ ...route, methods, destination }] });
export const tasks = {
  "vercel/access_group_restructure_audit": example(
    "Which project assignments changed beyond the approved group migration?",
    "Give both access-group IDs and optionally the exact planned role changes. Team roles describe membership context.",
    { teamId, sourceId: "ag_source", destinationId: "ag_target", plan: [
      { type: "projects", id: "prj_a", from: "PROJECT_VIEWER", to: "ADMIN" }] },
    { "rows.0.state": "planned", "rows.1.state": "unexpected", "rows.2.state": "unverified",
      "assignmentImpact.complete": false, "assignmentImpact.differencesIfMembersMatched": null },
    async ({ path }) => {
      const [, , , group, kind] = path.split("/");
      if (!kind) return response({ teamId, accessGroupId: group, name: group, createdAt, updatedAt: createdAt,
        isDsyncManaged: false, projectsCount: 3, membersCount: 0 });
      const target = group === "ag_target";
      const rows = kind === "members" ? [] : (target ? ["a", "b"] : ["a", "b", "c"]).map(letter =>
        ({ projectId: "prj_" + letter, project: { name: letter }, createdAt, updatedAt: createdAt,
          role: target ? "ADMIN" : "PROJECT_VIEWER" }));
      return response({ [kind]: rows, pagination: { count: rows.length, next: null } });
    }),
  "vercel/artifact_storage_audit": example(
    "Which artifacts grew even though total size was flat?",
    "Export two same-scope build manifests with stable logical keys and labels. Physical deduplication is unknown.",
    { project, baseline: manifest("v1", [{ key: "A", label: "app", bytes: 100 }, { key: "B", label: "vendor", bytes: 30 }]),
      revised: manifest("v2", [{ key: "A", label: "app", bytes: 130 }]) },
    { netBytes: 0, knownGrowth: 30, knownShrinkage: 30, "rows.1.state": "removed",
      "sizeScenarios.restoreLabels": [], "sizeScenarios.afterLargestLabelBytes": -30 }),
  "vercel/build_cache_health": example(
    "Which stage slowed versus the median of comparable builds?",
    "Export stage timings, command and profile aliases for earlier builds. Cache evidence is optional via unknown.",
    { project, build: "job4", records: [build(1, 40), build(2, 40), build(3, 40), build(4, 90)] },
    { "rows.0.stage": "compile", "rows.0.deltaSeconds": 50, "rows.1.deltaSeconds": 0, cache: "unknown",
      "sensitivity.0.samples": 3, "sensitivity.0.leaveOneOut": null }),
  "vercel/canary_rollback_context": example(
    "Does either release reference disagree with the last approved stable deployment?",
    "Select the active canary and alias ID. Provide the approved stable record, including its revision and environment.",
    { ...scope, canaryId: "dpl_canary", aliasId: "alias_live",
      approved: { projectId, deploymentId: "dpl_a", revision, environment: "production" } },
    { configuredPercent: 0, conflicts: ["alias"], "rows.0.state": "matches",
      "scenarios.ifAliasMatched": true, "scenarios.differentBuildSameRevision": ["alias"] },
    async ({ path }) => {
      if (path.endsWith("/rolling-release")) return response({ rollingRelease: rollingRelease("dpl_canary", "dpl_a", 0) });
      if (path.includes("/aliases/")) return response({ uid: "alias_live", projectId, deploymentId: "dpl_b",
        alias: "store.example.com", created: createdAt });
      return detail(path);
    }),
  "vercel/check_gated_promotion": example(
    "Which latest required checks failed or ran over budget on this revision?",
    "Bind the deployment and Git revision to a policy mapping native check IDs to aliases and budgets.",
    { ...scope, deploymentId: "dpl_a", revision, policy: { projectId, revision, required: [
      { check: "A", checkId: "check_a", budgetSeconds: 60 }, { check: "B", checkId: "check_b", budgetSeconds: 60 }] } },
    { unresolved: ["B"], late: ["A"], "rows.0.elapsedMs": 80000, "rows.1.result": "failed",
      unresolvedIfActiveSucceeded: ["B"] },
    async ({ path }) => {
      if (!path.endsWith("/check-runs")) return detail(path);
      return response({ runs: [
        checkRun("dpl_a", "check_a", "run_a", "succeeded", 80000),
        checkRun("dpl_a", "check_b", "run_b", "failed", 5000),
      ] });
    }),
  "vercel/edge_config_investigation": example(
    "Which configuration keys changed while the key count stayed flat?",
    "Export two anonymous manifests with the same fingerprinting and key alias convention. Values remain local.",
    { project, baseline: { ...manifest("v1", [{ key: "A", fingerprint: "1".repeat(64) }, { key: "B", fingerprint: "2".repeat(64) }]),
      convention: "teamV1" }, revised: { ...manifest("v2", [{ key: "A", fingerprint: "1".repeat(64) },
        { key: "C", fingerprint: "3".repeat(64) }]), convention: "teamV1" } },
    { netKeys: 0, "rows.1.state": "removed", "rows.2.state": "added",
      "contentBalance.sameMultiset": false, "contentBalance.unmatchedAfter": 1 }),
  "vercel/feature_flag_deployment_state": example(
    "Which discovered boolean default changes fell outside our production release plan?",
    "Supply the two deployment IDs and environment-specific plan. Discovery metadata cannot verify per-user behavior.",
    { ...scope, ...pair, plan: { ...pair, changes: [{ slug: "old_ui", from: "on", to: "off" }] } },
    { "rows.0.state": "unexpected", "rows.0.before": "absent", "rows.1.state": "planned",
      "defaultScenarios.revised.matches": false, "defaultScenarios.ifUnexpectedReverted.matches": true },
    async ({ path }) => {
      if (!path.endsWith("/feature-flags")) return detail(path);
      const deploymentId = path.split("/")[3], first = deploymentId === "dpl_a";
      const flags = [{ slug: "old_ui", defaultValue: first }];
      if (!first) flags.push({ slug: "extra_ui", defaultValue: true });
      return response({ flags, status: { deploymentId, projectId, createdAt: (now - 100) * 1000, flagCount: flags.length, responseStatus: 200 } });
    }),
  "vercel/firewall_bypass_audit": example(
    "Which documented exceptions need approval review today?",
    "Provide a scoped register and effective approval history. Reference presence says nothing about enforcement.",
    { project, capture: { project, at: now, complete: true, exceptions: [{ exception: "E", reference: "known" }] },
      approvalsComplete: true, approvals: [
        { project, exception: "E", owner: "ops", approvedAt: now - 172800, expiresAt: now - 86400 },
        { project: "other", exception: "E", owner: "ops", approvedAt: now - 100, expiresAt: now + 86400 }] },
    { review: ["E"], "rows.0.approval": "expired", "rows.0.reference": "known",
      "approvalHistory.0.reviewIfTieResolved": true }),
  "vercel/firewall_incident_state": example(
    "Which control differences persisted through a policy revision?",
    "Supply two authorized captures and policies effective at both times. Control comparisons describe configuration only.",
    { project, baseline: { project, at: now - 100, controls: switches(false, false, true) },
      revised: { project, at: now, controls: switches(true, false, true, "other") },
      policies: [
        { project, revision: "v1", start: now - 200, end: now, controls: switches(false, true, true) },
        { project, revision: "v2", start: now, end: now + 100, controls: switches(true, true, true) }] },
    { "rows.0.state": "planned_change", "rows.1.state": "persistent_deviation", "rows.2.state": "identity_mismatch",
      "policyTimeline.minimumChanges": 1, "policyTimeline.gapSeconds": 0 }),
  "vercel/route_exposure_audit": example(
    "Which approved route fields diverged since the previous report?",
    "Supply two reports against one manifest. Missing destinations remain unknown. No traffic or reachability testing.",
    { project, manifest: "policyA", approved: [route], baseline: report(now - 60, ["POST", "GET"], "backend"),
      revised: report(now, ["GET"], null) },
    { "rows.0.methods": "new", "rows.0.missing": ["POST"], "rows.0.destination": "unknown",
      "reportFit.oneReport": true, "reportFit.records.0.revised": "differs" }),
  "vercel/ssl_cert_health": example(
    "Which services had a certificate due before the next shift despite a registered replacement?",
    "Supply the service binding at observation time and certificate validity starts. The API supplies expiration only.",
    { teamId, by: now + 86400, inventory: { teamId, at: now, services: [{ service: "checkout", boundId: "cert_a",
      certificates: [{ id: "cert_a", validFrom: now - 10000 }, { id: "cert_b", validFrom: now - 100 }] }] } },
    { review: ["checkout"], "rows.0.state": "expired", "rows.0.expiresAtMs": 1700000000000,
      "rows.0.registeredCoverage.covers": true },
    async ({ path }) => response({ id: path.split("/").at(-1), autoRenew: true, cns: ["store.example.com"],
      createdAt: (now - 10000) * 1000, expiresAt: (path.endsWith("cert_a") ? now : now + 604800) * 1000 })),
  "vercel/webhook_registration_check": example(
    "Which expected webhook events are explicitly missing, extra or still pending?",
    "Select project webhook IDs and event expectations. Confirm absence separately for omissions. Delivery is untested.",
    { ...scope, destinations: [{ webhookId: "hook_a", destination: "chat", expected: ["deployment.ready", "deployment.error"],
      confirmedAbsent: { validSeconds: 3600, checks: [{ event: "deployment.error", checkedAt: now - 60 }] } }] },
    { "rows.0.missing": ["deployment.error"], "rows.0.extra": ["deployment.created"], "rows.0.pending": [],
      "routingCoverage.confirmedGaps": 1, "routingCoverage.singleDestination.0.wouldLose": 1 },
    async () => response([{ id: "hook_a", ownerId: teamId, projectIds: [projectId], url: "https://hooks.invalid",
      createdAt: (now - 200) * 1000, updatedAt: (now - 100) * 1000, events: ["deployment.ready", "deployment.created"] }])),
};
